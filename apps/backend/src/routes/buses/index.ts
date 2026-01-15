import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { BusStatus } from '@prisma/client';

// Validation schemas
const createBusSchema = z.object({
  licensePlate: z.string().min(1).max(20),
  vinNumber: z.string().length(17),
  manufacturer: z.string().min(1).max(100),
  model: z.string().min(1).max(100),
  dateProduced: z.string().datetime().optional().nullable(),
  capacity: z.number().int().min(1).max(100),
  currentMileage: z.number().int().min(0).optional().default(0),
  status: z.nativeEnum(BusStatus).optional().default(BusStatus.Active),
  purchaseDate: z.string().datetime().optional().nullable(),
  purchaseCost: z.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateBusSchema = createBusSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.nativeEnum(BusStatus).optional(),
  manufacturer: z.string().optional(),
  search: z.string().optional(),
  includeDeleted: z.coerce.boolean().optional().default(false),
  sort: z.string().optional().default('-createdAt'),
});

export async function busRoutes(app: FastifyInstance) {
  // GET /buses - List all buses
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, limit, status, manufacturer, search, includeDeleted, sort } = query;

    const where: any = {};

    if (!includeDeleted) {
      where.deletedAt = null;
    }

    if (status) {
      where.status = status;
    }

    if (manufacturer) {
      where.manufacturer = { contains: manufacturer, mode: 'insensitive' };
    }

    if (search) {
      where.OR = [
        { licensePlate: { contains: search, mode: 'insensitive' } },
        { vinNumber: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Parse sort parameter
    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [buses, total] = await Promise.all([
      prisma.bus.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          licenses: {
            select: {
              licenseType: true,
              expirationDate: true,
              status: true,
            },
          },
        },
      }),
      prisma.bus.count({ where }),
    ]);

    // Calculate license status for each bus
    const busesWithStatus = buses.map((bus) => {
      const now = new Date();
      const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      let worstStatus = 'Valid';
      let nextExpiry: Date | null = null;

      for (const license of bus.licenses) {
        if (license.expirationDate < now) {
          worstStatus = 'Expired';
        } else if (license.expirationDate < thirtyDaysFromNow && worstStatus !== 'Expired') {
          worstStatus = 'Expiring_Soon';
        }

        if (!nextExpiry || license.expirationDate < nextExpiry) {
          nextExpiry = license.expirationDate;
        }
      }

      return {
        id: bus.id,
        licensePlate: bus.licensePlate,
        vinNumber: bus.vinNumber,
        manufacturer: bus.manufacturer,
        model: bus.model,
        capacity: bus.capacity,
        currentMileage: bus.currentMileage,
        status: bus.status,
        licenseStatus: worstStatus,
        nextLicenseExpiry: nextExpiry?.toISOString().split('T')[0] || null,
      };
    });

    return {
      success: true,
      data: busesWithStatus,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /buses/:id - Get single bus
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const bus = await prisma.bus.findUnique({
      where: { id: parseInt(id) },
      include: {
        licenses: true,
        _count: {
          select: {
            trips: true,
            maintenanceRecords: true,
            fuelRecords: true,
          },
        },
      },
    });

    if (!bus || bus.deletedAt) {
      throw AppError.notFound('Bus');
    }

    // Calculate stats
    const [tripStats, maintenanceCosts, fuelCosts] = await Promise.all([
      prisma.trip.aggregate({
        where: { busId: bus.id, status: 'Completed' },
        _count: true,
        _sum: { tripPrice: true },
      }),
      prisma.vendorBill.aggregate({
        where: { busId: bus.id, billType: 'Maintenance' },
        _sum: { totalAmount: true },
      }),
      prisma.fuelRecord.aggregate({
        where: { busId: bus.id },
        _sum: { totalCost: true },
      }),
    ]);

    const totalRevenue = Number(tripStats._sum.tripPrice || 0);
    const totalMaintenanceCost = Number(maintenanceCosts._sum.totalAmount || 0);
    const totalFuelCost = Number(fuelCosts._sum.totalCost || 0);

    return {
      success: true,
      data: {
        ...bus,
        stats: {
          totalTrips: tripStats._count,
          totalRevenue,
          totalMaintenanceCost,
          totalFuelCost,
          profitability: totalRevenue - totalMaintenanceCost - totalFuelCost,
        },
      },
    };
  });

  // POST /buses - Create new bus
  app.post('/', async (request) => {
    const data = createBusSchema.parse(request.body);

    const bus = await prisma.bus.create({
      data: {
        licensePlate: data.licensePlate,
        vinNumber: data.vinNumber,
        manufacturer: data.manufacturer,
        model: data.model,
        dateProduced: data.dateProduced ? new Date(data.dateProduced) : null,
        capacity: data.capacity,
        currentMileage: data.currentMileage,
        status: data.status,
        purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : null,
        purchaseCost: data.purchaseCost,
        notes: data.notes,
      },
    });

    return {
      success: true,
      data: bus,
    };
  });

  // PUT /buses/:id - Update bus
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const data = updateBusSchema.parse(request.body);

    const existing = await prisma.bus.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Bus');
    }

    const bus = await prisma.bus.update({
      where: { id: parseInt(id) },
      data: {
        ...data,
        dateProduced: data.dateProduced ? new Date(data.dateProduced) : undefined,
        purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : undefined,
      },
    });

    return {
      success: true,
      data: bus,
    };
  });

  // DELETE /buses/:id - Soft delete bus
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const busId = parseInt(id);

    const existing = await prisma.bus.findUnique({
      where: { id: busId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Bus');
    }

    // Check for future trips
    const futureTrips = await prisma.trip.count({
      where: {
        busId,
        departureDatetime: { gte: new Date() },
        status: { in: ['Scheduled', 'In_Progress'] },
      },
    });

    if (futureTrips > 0) {
      throw AppError.conflict(
        'CONFLICT',
        `Cannot delete bus with ${futureTrips} scheduled trips`
      );
    }

    await prisma.bus.update({
      where: { id: busId },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: {
        message: 'Bus deleted successfully',
      },
    };
  });

  // GET /buses/:id/financials - Get financial summary for bus
  app.get('/:id/financials', async (request) => {
    const { id } = request.params as { id: string };
    const query = z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }).parse(request.query);

    const busId = parseInt(id);
    const startDate = query.startDate ? new Date(query.startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const endDate = query.endDate ? new Date(query.endDate) : new Date();

    const [revenue, maintenanceCosts, fuelCosts, partsCosts, otherCosts, tripCount] = await Promise.all([
      // Revenue from trips
      prisma.invoiceLineItem.aggregate({
        where: {
          busId,
          serviceDate: { gte: startDate, lte: endDate },
        },
        _sum: { totalPrice: true },
      }),
      // Maintenance costs
      prisma.vendorBill.aggregate({
        where: {
          busId,
          billType: 'Maintenance',
          billDate: { gte: startDate, lte: endDate },
        },
        _sum: { totalAmount: true },
      }),
      // Fuel costs
      prisma.fuelRecord.aggregate({
        where: {
          busId,
          date: { gte: startDate, lte: endDate },
        },
        _sum: { totalCost: true },
      }),
      // Parts costs
      prisma.vendorBill.aggregate({
        where: {
          busId,
          billType: 'Parts',
          billDate: { gte: startDate, lte: endDate },
        },
        _sum: { totalAmount: true },
      }),
      // Other costs
      prisma.vendorBill.aggregate({
        where: {
          busId,
          billType: { notIn: ['Maintenance', 'Parts', 'Fuel'] },
          billDate: { gte: startDate, lte: endDate },
        },
        _sum: { totalAmount: true },
      }),
      // Trip count
      prisma.trip.count({
        where: {
          busId,
          departureDatetime: { gte: startDate, lte: endDate },
          status: 'Completed',
        },
      }),
    ]);

    const totalRevenue = Number(revenue._sum.totalPrice || 0);
    const expenses = {
      maintenance: Number(maintenanceCosts._sum.totalAmount || 0),
      fuel: Number(fuelCosts._sum.totalCost || 0),
      parts: Number(partsCosts._sum.totalAmount || 0),
      other: Number(otherCosts._sum.totalAmount || 0),
      total: 0,
    };
    expenses.total = expenses.maintenance + expenses.fuel + expenses.parts + expenses.other;

    return {
      success: true,
      data: {
        period: {
          start: startDate.toISOString().split('T')[0],
          end: endDate.toISOString().split('T')[0],
        },
        revenue: totalRevenue,
        expenses,
        profit: totalRevenue - expenses.total,
        tripsCount: tripCount,
        avgRevenuePerTrip: tripCount > 0 ? totalRevenue / tripCount : 0,
      },
    };
  });

  // GET /buses/:id/licenses - Get all licenses for a bus
  app.get('/:id/licenses', async (request) => {
    const { id } = request.params as { id: string };

    const licenses = await prisma.busLicense.findMany({
      where: { busId: parseInt(id) },
      orderBy: { expirationDate: 'asc' },
    });

    const now = new Date();
    const licensesWithDays = licenses.map((license) => ({
      ...license,
      daysUntilExpiry: Math.ceil(
        (license.expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      ),
    }));

    return {
      success: true,
      data: licensesWithDays,
    };
  });

  // POST /buses/:id/licenses - Create/update license
  app.post('/:id/licenses', async (request) => {
    const { id } = request.params as { id: string };
    const busId = parseInt(id);

    const schema = z.object({
      licenseType: z.string(),
      issueDate: z.string(),
      expirationDate: z.string(),
      documentNumber: z.string().optional().nullable(),
      issuingAuthority: z.string().optional().nullable(),
      cost: z.number().optional().nullable(),
      notes: z.string().optional().nullable(),
    });

    const data = schema.parse(request.body);

    // Check if license of this type exists
    const existing = await prisma.busLicense.findFirst({
      where: {
        busId,
        licenseType: data.licenseType as any,
      },
    });

    // Calculate status
    const expirationDate = new Date(data.expirationDate);
    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    let status: 'Valid' | 'Expired' | 'Expiring_Soon' = 'Valid';
    if (expirationDate < now) {
      status = 'Expired';
    } else if (expirationDate < thirtyDaysFromNow) {
      status = 'Expiring_Soon';
    }

    if (existing) {
      // Update existing license
      const license = await prisma.busLicense.update({
        where: { id: existing.id },
        data: {
          issueDate: new Date(data.issueDate),
          expirationDate,
          documentNumber: data.documentNumber,
          issuingAuthority: data.issuingAuthority,
          cost: data.cost,
          status,
          notes: data.notes,
        },
      });

      return { success: true, data: license };
    }

    // Create new license
    const license = await prisma.busLicense.create({
      data: {
        busId,
        licenseType: data.licenseType as any,
        issueDate: new Date(data.issueDate),
        expirationDate,
        documentNumber: data.documentNumber,
        issuingAuthority: data.issuingAuthority,
        cost: data.cost,
        status,
        notes: data.notes,
      },
    });

    return { success: true, data: license };
  });
}
