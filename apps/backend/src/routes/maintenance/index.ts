import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { MaintenanceType, MaintenanceStatus, FuelSource } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const createMaintenanceSchema = z.object({
  busId: z.coerce.number().int(),
  maintenanceType: z.nativeEnum(MaintenanceType),
  scheduledDate: z.string().optional().nullable(),
  completedDate: z.string().optional().nullable(),
  mileageAtService: z.coerce.number().int().min(0).optional().nullable(),
  description: z.string().optional().nullable(),
  partsReplaced: z.array(z.string()).optional().nullable(),
  laborHours: z.coerce.number().min(0).optional().nullable(),
  vendorId: z.coerce.number().int().optional().nullable(),
  estimatedCost: z.coerce.number().min(0).optional().nullable(),
  actualCost: z.coerce.number().min(0).optional().nullable(),
  status: z.nativeEnum(MaintenanceStatus).optional().default(MaintenanceStatus.Scheduled),
  nextServiceMileage: z.coerce.number().int().min(0).optional().nullable(),
  nextServiceDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateMaintenanceSchema = createMaintenanceSchema.partial();

const maintenanceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  busId: z.coerce.number().int().optional(),
  vendorId: z.coerce.number().int().optional(),
  maintenanceType: z.nativeEnum(MaintenanceType).optional(),
  status: z.nativeEnum(MaintenanceStatus).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sort: z.string().optional().default('-createdAt'),
});

const createFuelRecordSchema = z.object({
  busId: z.coerce.number().int(),
  date: z.string(),
  fuelQuantityLiters: z.coerce.number().positive(),
  costPerLiter: z.coerce.number().positive(),
  mileageAtRefuel: z.coerce.number().int().min(0),
  fuelStation: z.string().optional().nullable(),
  driverId: z.coerce.number().int().optional().nullable(),
  vendorBillId: z.coerce.number().int().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateFuelRecordSchema = createFuelRecordSchema.partial();

const fuelQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  busId: z.coerce.number().int().optional(),
  driverId: z.coerce.number().int().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sort: z.string().optional().default('-date'),
});

export async function maintenanceRoutes(app: FastifyInstance) {
  // ============================================================================
  // MAINTENANCE RECORDS
  // ============================================================================

  // GET /maintenance - List all maintenance records
  app.get('/', async (request) => {
    const query = maintenanceQuerySchema.parse(request.query);
    const { page, limit, busId, vendorId, maintenanceType, status, startDate, endDate, sort } =
      query;

    const where: any = {};

    if (busId) where.busId = busId;
    if (vendorId) where.vendorId = vendorId;
    if (maintenanceType) where.maintenanceType = maintenanceType;
    if (status) where.status = status;

    if (startDate) {
      where.scheduledDate = { ...where.scheduledDate, gte: new Date(startDate) };
    }
    if (endDate) {
      where.scheduledDate = { ...where.scheduledDate, lte: new Date(endDate) };
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [records, total] = await Promise.all([
      prisma.maintenanceRecord.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          bus: { select: { id: true, licensePlate: true, manufacturer: true, model: true } },
          vendor: { select: { id: true, name: true } },
          _count: { select: { vendorBills: true } },
        },
      }),
      prisma.maintenanceRecord.count({ where }),
    ]);

    return {
      success: true,
      data: records,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /maintenance/upcoming - Get upcoming maintenance
  app.get('/upcoming', async (request) => {
    const query = z
      .object({
        days: z.coerce.number().int().min(1).max(365).optional().default(30),
      })
      .parse(request.query);

    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + query.days);

    const [scheduled, byMileage] = await Promise.all([
      // Get scheduled maintenance
      prisma.maintenanceRecord.findMany({
        where: {
          status: 'Scheduled',
          scheduledDate: {
            gte: new Date(),
            lte: futureDate,
          },
        },
        orderBy: { scheduledDate: 'asc' },
        include: {
          bus: { select: { id: true, licensePlate: true, currentMileage: true } },
        },
      }),
      // Get buses approaching next service mileage
      prisma.maintenanceRecord.findMany({
        where: {
          status: 'Completed',
          nextServiceMileage: { not: null },
        },
        orderBy: { completedDate: 'desc' },
        distinct: ['busId'],
        include: {
          bus: { select: { id: true, licensePlate: true, currentMileage: true } },
        },
      }),
    ]);

    // Filter buses approaching service mileage
    const approachingService = byMileage.filter((record) => {
      if (!record.nextServiceMileage || !record.bus.currentMileage) return false;
      const remainingMileage = record.nextServiceMileage - record.bus.currentMileage;
      return remainingMileage > 0 && remainingMileage <= 1000;
    });

    return {
      success: true,
      data: {
        scheduledMaintenance: scheduled,
        approachingServiceMileage: approachingService.map((r) => ({
          busId: r.busId,
          bus: r.bus,
          lastServiceType: r.maintenanceType,
          lastServiceDate: r.completedDate,
          nextServiceMileage: r.nextServiceMileage,
          currentMileage: r.bus.currentMileage,
          remainingMileage: (r.nextServiceMileage || 0) - (r.bus.currentMileage || 0),
        })),
      },
    };
  });

  // GET /maintenance/:id - Get single maintenance record
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const record = await prisma.maintenanceRecord.findUnique({
      where: { id: parseInt(id) },
      include: {
        bus: {
          select: {
            id: true,
            licensePlate: true,
            manufacturer: true,
            model: true,
            currentMileage: true,
          },
        },
        vendor: true,
        vendorBills: {
          select: {
            id: true,
            billNumber: true,
            totalAmount: true,
            paymentStatus: true,
          },
        },
      },
    });

    if (!record) {
      throw AppError.notFound('Maintenance Record');
    }

    return {
      success: true,
      data: record,
    };
  });

  // POST /maintenance - Create maintenance record
  app.post('/', async (request) => {
    const data = createMaintenanceSchema.parse(request.body);

    // Verify bus exists
    const bus = await prisma.bus.findUnique({
      where: { id: data.busId },
    });

    if (!bus || bus.deletedAt) {
      throw AppError.notFound('Bus');
    }

    // Verify vendor if provided
    if (data.vendorId) {
      const vendor = await prisma.vendor.findUnique({
        where: { id: data.vendorId },
      });
      if (!vendor || vendor.deletedAt) {
        throw AppError.notFound('Vendor');
      }
    }

    const record = await prisma.maintenanceRecord.create({
      data: {
        busId: data.busId,
        maintenanceType: data.maintenanceType,
        scheduledDate: data.scheduledDate ? new Date(data.scheduledDate) : null,
        completedDate: data.completedDate ? new Date(data.completedDate) : null,
        mileageAtService: data.mileageAtService,
        description: data.description,
        partsReplaced: data.partsReplaced,
        laborHours: data.laborHours ? new Decimal(data.laborHours) : null,
        vendorId: data.vendorId,
        estimatedCost: data.estimatedCost ? new Decimal(data.estimatedCost) : null,
        actualCost: data.actualCost ? new Decimal(data.actualCost) : null,
        status: data.status,
        nextServiceMileage: data.nextServiceMileage,
        nextServiceDate: data.nextServiceDate ? new Date(data.nextServiceDate) : null,
        notes: data.notes,
      },
      include: {
        bus: { select: { id: true, licensePlate: true } },
        vendor: { select: { id: true, name: true } },
      },
    });

    // If completed, update bus mileage if provided
    if (data.status === 'Completed' && data.mileageAtService) {
      if (data.mileageAtService > (bus.currentMileage || 0)) {
        await prisma.bus.update({
          where: { id: data.busId },
          data: { currentMileage: data.mileageAtService },
        });
      }
    }

    return {
      success: true,
      data: record,
    };
  });

  // PUT /maintenance/:id - Update maintenance record
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const recordId = parseInt(id);
    const data = updateMaintenanceSchema.parse(request.body);

    const existing = await prisma.maintenanceRecord.findUnique({
      where: { id: recordId },
    });

    if (!existing) {
      throw AppError.notFound('Maintenance Record');
    }

    const record = await prisma.maintenanceRecord.update({
      where: { id: recordId },
      data: {
        maintenanceType: data.maintenanceType,
        scheduledDate: data.scheduledDate !== undefined
          ? data.scheduledDate
            ? new Date(data.scheduledDate)
            : null
          : undefined,
        completedDate: data.completedDate !== undefined
          ? data.completedDate
            ? new Date(data.completedDate)
            : null
          : undefined,
        mileageAtService: data.mileageAtService,
        description: data.description,
        partsReplaced: data.partsReplaced,
        laborHours: data.laborHours !== undefined
          ? data.laborHours
            ? new Decimal(data.laborHours)
            : null
          : undefined,
        vendorId: data.vendorId,
        estimatedCost: data.estimatedCost !== undefined
          ? data.estimatedCost
            ? new Decimal(data.estimatedCost)
            : null
          : undefined,
        actualCost: data.actualCost !== undefined
          ? data.actualCost
            ? new Decimal(data.actualCost)
            : null
          : undefined,
        status: data.status,
        nextServiceMileage: data.nextServiceMileage,
        nextServiceDate: data.nextServiceDate !== undefined
          ? data.nextServiceDate
            ? new Date(data.nextServiceDate)
            : null
          : undefined,
        notes: data.notes,
      },
      include: {
        bus: { select: { id: true, licensePlate: true } },
        vendor: { select: { id: true, name: true } },
      },
    });

    return {
      success: true,
      data: record,
    };
  });

  // DELETE /maintenance/:id - Delete maintenance record
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const recordId = parseInt(id);

    const existing = await prisma.maintenanceRecord.findUnique({
      where: { id: recordId },
      include: { _count: { select: { vendorBills: true } } },
    });

    if (!existing) {
      throw AppError.notFound('Maintenance Record');
    }

    // Check for associated vendor bills
    if (existing._count.vendorBills > 0) {
      throw AppError.conflict(
        'HAS_VENDOR_BILLS',
        `Cannot delete maintenance record with ${existing._count.vendorBills} associated bill(s)`
      );
    }

    await prisma.maintenanceRecord.delete({
      where: { id: recordId },
    });

    return {
      success: true,
      data: { message: 'Maintenance record deleted successfully' },
    };
  });

  // POST /maintenance/:id/complete - Mark maintenance as completed
  app.post('/:id/complete', async (request) => {
    const { id } = request.params as { id: string };
    const recordId = parseInt(id);
    const body = z
      .object({
        completedDate: z.string().optional(),
        mileageAtService: z.coerce.number().int().min(0).optional(),
        actualCost: z.coerce.number().min(0).optional(),
        nextServiceMileage: z.coerce.number().int().min(0).optional(),
        nextServiceDate: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(request.body);

    const record = await prisma.maintenanceRecord.findUnique({
      where: { id: recordId },
      include: { bus: true },
    });

    if (!record) {
      throw AppError.notFound('Maintenance Record');
    }

    if (record.status === 'Completed') {
      throw AppError.conflict('ALREADY_COMPLETED', 'Maintenance record is already completed');
    }

    const updated = await prisma.maintenanceRecord.update({
      where: { id: recordId },
      data: {
        status: 'Completed',
        completedDate: body.completedDate ? new Date(body.completedDate) : new Date(),
        mileageAtService: body.mileageAtService ?? record.mileageAtService,
        actualCost: body.actualCost ? new Decimal(body.actualCost) : record.actualCost,
        nextServiceMileage: body.nextServiceMileage ?? record.nextServiceMileage,
        nextServiceDate: body.nextServiceDate ? new Date(body.nextServiceDate) : null,
        notes: body.notes
          ? record.notes
            ? `${record.notes}\n${body.notes}`
            : body.notes
          : record.notes,
      },
    });

    // Update bus mileage if provided and higher
    const mileage = body.mileageAtService ?? record.mileageAtService;
    if (mileage && mileage > (record.bus.currentMileage || 0)) {
      await prisma.bus.update({
        where: { id: record.busId },
        data: { currentMileage: mileage },
      });
    }

    return {
      success: true,
      data: updated,
    };
  });

  // ============================================================================
  // FUEL RECORDS
  // ============================================================================

  // GET /maintenance/fuel - List fuel records
  app.get('/fuel/all', async (request) => {
    const query = fuelQuerySchema.parse(request.query);
    const { page, limit, busId, driverId, startDate, endDate, sort } = query;

    const where: any = {};

    if (busId) where.busId = busId;
    if (driverId) where.driverId = driverId;

    if (startDate) {
      where.date = { ...where.date, gte: new Date(startDate) };
    }
    if (endDate) {
      where.date = { ...where.date, lte: new Date(endDate) };
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [records, total] = await Promise.all([
      prisma.fuelRecord.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          bus: { select: { id: true, licensePlate: true } },
          driver: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      prisma.fuelRecord.count({ where }),
    ]);

    return {
      success: true,
      data: records,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /maintenance/fuel/summary - Fuel consumption summary
  app.get('/fuel/summary', async (request) => {
    const query = z
      .object({
        busId: z.coerce.number().int().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
      .parse(request.query);

    const where: any = {};
    if (query.busId) where.busId = query.busId;
    if (query.startDate) {
      where.date = { ...where.date, gte: new Date(query.startDate) };
    }
    if (query.endDate) {
      where.date = { ...where.date, lte: new Date(query.endDate) };
    }

    const [totals, byBus] = await Promise.all([
      prisma.fuelRecord.aggregate({
        where,
        _sum: {
          fuelQuantityLiters: true,
          totalCost: true,
        },
        _count: true,
        _avg: {
          costPerLiter: true,
        },
      }),
      prisma.fuelRecord.groupBy({
        by: ['busId'],
        where,
        _sum: {
          fuelQuantityLiters: true,
          totalCost: true,
        },
        _count: true,
        _min: { mileageAtRefuel: true },
        _max: { mileageAtRefuel: true },
      }),
    ]);

    // Get bus details for the grouped data
    const busIds = byBus.map((b) => b.busId);
    const buses = await prisma.bus.findMany({
      where: { id: { in: busIds } },
      select: { id: true, licensePlate: true },
    });
    const busMap = new Map(buses.map((b) => [b.id, b]));

    return {
      success: true,
      data: {
        totals: {
          totalFuelLiters: totals._sum.fuelQuantityLiters || 0,
          totalCost: totals._sum.totalCost || 0,
          recordsCount: totals._count,
          avgCostPerLiter: totals._avg.costPerLiter || 0,
        },
        byBus: byBus.map((b) => {
          const totalDistance =
            (b._max.mileageAtRefuel || 0) - (b._min.mileageAtRefuel || 0);
          const totalLiters = Number(b._sum.fuelQuantityLiters || 0);
          return {
            busId: b.busId,
            bus: busMap.get(b.busId),
            totalFuelLiters: totalLiters,
            totalCost: b._sum.totalCost || 0,
            recordsCount: b._count,
            totalDistance,
            avgConsumption: totalDistance > 0 ? (totalLiters / totalDistance) * 100 : null,
          };
        }),
      },
    };
  });

  // GET /maintenance/fuel/:id - Get single fuel record
  app.get('/fuel/:id', async (request) => {
    const { id } = request.params as { id: string };

    const record = await prisma.fuelRecord.findUnique({
      where: { id: parseInt(id) },
      include: {
        bus: { select: { id: true, licensePlate: true, manufacturer: true, model: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
        vendorBill: {
          select: { id: true, billNumber: true, totalAmount: true, paymentStatus: true },
        },
      },
    });

    if (!record) {
      throw AppError.notFound('Fuel Record');
    }

    return {
      success: true,
      data: record,
    };
  });

  // POST /maintenance/fuel - Create fuel record
  app.post('/fuel', async (request) => {
    const data = createFuelRecordSchema.parse(request.body);

    // Verify bus exists
    const bus = await prisma.bus.findUnique({
      where: { id: data.busId },
    });

    if (!bus || bus.deletedAt) {
      throw AppError.notFound('Bus');
    }

    // Verify driver if provided
    if (data.driverId) {
      const driver = await prisma.employee.findUnique({
        where: { id: data.driverId },
      });
      if (!driver || driver.deletedAt || driver.role !== 'Driver') {
        throw AppError.notFound('Driver');
      }
    }

    // Calculate total cost
    const totalCost = data.fuelQuantityLiters * data.costPerLiter;

    const record = await prisma.fuelRecord.create({
      data: {
        busId: data.busId,
        date: new Date(data.date),
        fuelQuantityLiters: new Decimal(data.fuelQuantityLiters),
        costPerLiter: new Decimal(data.costPerLiter),
        totalCost: new Decimal(totalCost),
        mileageAtRefuel: data.mileageAtRefuel,
        fuelStation: data.fuelStation,
        driverId: data.driverId,
        vendorBillId: data.vendorBillId,
        source: FuelSource.Manual_Entry,
        notes: data.notes,
      },
      include: {
        bus: { select: { id: true, licensePlate: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    // Update bus mileage if higher
    if (data.mileageAtRefuel > (bus.currentMileage || 0)) {
      await prisma.bus.update({
        where: { id: data.busId },
        data: { currentMileage: data.mileageAtRefuel },
      });
    }

    return {
      success: true,
      data: record,
    };
  });

  // PUT /maintenance/fuel/:id - Update fuel record
  app.put('/fuel/:id', async (request) => {
    const { id } = request.params as { id: string };
    const recordId = parseInt(id);
    const data = updateFuelRecordSchema.parse(request.body);

    const existing = await prisma.fuelRecord.findUnique({
      where: { id: recordId },
    });

    if (!existing) {
      throw AppError.notFound('Fuel Record');
    }

    // Recalculate total cost if quantity or price changed
    let totalCost: Decimal | undefined;
    if (data.fuelQuantityLiters !== undefined || data.costPerLiter !== undefined) {
      const quantity = data.fuelQuantityLiters ?? Number(existing.fuelQuantityLiters);
      const price = data.costPerLiter ?? Number(existing.costPerLiter);
      totalCost = new Decimal(quantity * price);
    }

    const record = await prisma.fuelRecord.update({
      where: { id: recordId },
      data: {
        date: data.date ? new Date(data.date) : undefined,
        fuelQuantityLiters: data.fuelQuantityLiters
          ? new Decimal(data.fuelQuantityLiters)
          : undefined,
        costPerLiter: data.costPerLiter ? new Decimal(data.costPerLiter) : undefined,
        totalCost,
        mileageAtRefuel: data.mileageAtRefuel,
        fuelStation: data.fuelStation,
        driverId: data.driverId,
        vendorBillId: data.vendorBillId,
        notes: data.notes,
      },
      include: {
        bus: { select: { id: true, licensePlate: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    return {
      success: true,
      data: record,
    };
  });

  // DELETE /maintenance/fuel/:id - Delete fuel record
  app.delete('/fuel/:id', async (request) => {
    const { id } = request.params as { id: string };
    const recordId = parseInt(id);

    const existing = await prisma.fuelRecord.findUnique({
      where: { id: recordId },
    });

    if (!existing) {
      throw AppError.notFound('Fuel Record');
    }

    // Don't allow deletion of Excel-uploaded records
    if (existing.source === 'Excel_Upload') {
      throw AppError.conflict(
        'EXCEL_UPLOAD',
        'Cannot delete fuel records imported from Excel'
      );
    }

    await prisma.fuelRecord.delete({
      where: { id: recordId },
    });

    return {
      success: true,
      data: { message: 'Fuel record deleted successfully' },
    };
  });
}
