import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { BillingType } from '@prisma/client';

// Validation schemas
const createClientSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  vatNumber: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  country: z.string().optional().default('Cyprus'),
  contactPerson: z.string().optional().nullable(),
  billingType: z.nativeEnum(BillingType).optional().default(BillingType.Per_Trip),
  defaultPaymentTermsDays: z.coerce.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateClientSchema = createClientSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  billingType: z.nativeEnum(BillingType).optional(),
  search: z.string().optional(),
  includeDeleted: z.coerce.boolean().optional().default(false),
  sort: z.string().optional().default('-createdAt'),
});

export async function clientRoutes(app: FastifyInstance) {
  // GET /clients - List all clients
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, limit, billingType, search, includeDeleted, sort } = query;

    const where: any = {};

    if (!includeDeleted) {
      where.deletedAt = null;
    }

    if (billingType) {
      where.billingType = billingType;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { vatNumber: { contains: search, mode: 'insensitive' } },
        { contactPerson: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [clients, total] = await Promise.all([
      prisma.client.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              contracts: true,
              trips: true,
              invoices: true,
            },
          },
        },
      }),
      prisma.client.count({ where }),
    ]);

    // Get outstanding invoice amounts for each client
    const clientsWithStats = await Promise.all(
      clients.map(async (client) => {
        const outstandingInvoices = await prisma.invoice.aggregate({
          where: {
            clientId: client.id,
            paymentStatus: { in: ['Unpaid', 'Partially_Paid', 'Overdue'] },
          },
          _sum: {
            totalAmount: true,
            amountPaid: true,
          },
          _count: true,
        });

        const outstandingAmount =
          (outstandingInvoices._sum.totalAmount || 0) -
          (outstandingInvoices._sum.amountPaid || 0);

        return {
          id: client.id,
          name: client.name,
          vatNumber: client.vatNumber,
          email: client.email,
          phone: client.phone,
          city: client.city,
          country: client.country,
          contactPerson: client.contactPerson,
          billingType: client.billingType,
          activeContracts: client._count.contracts,
          totalTrips: client._count.trips,
          outstandingInvoices: outstandingInvoices._count,
          outstandingAmount,
        };
      })
    );

    return {
      success: true,
      data: clientsWithStats,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /clients/:id - Get single client
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const client = await prisma.client.findUnique({
      where: { id: parseInt(id) },
      include: {
        contracts: {
          select: {
            id: true,
            contractNumber: true,
            contractName: true,
            startDate: true,
            endDate: true,
            status: true,
            contractValue: true,
          },
          orderBy: { startDate: 'desc' },
        },
        _count: {
          select: {
            trips: true,
            invoices: true,
          },
        },
      },
    });

    if (!client || client.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Get invoice stats
    const invoiceStats = await prisma.invoice.groupBy({
      by: ['paymentStatus'],
      where: { clientId: client.id },
      _sum: { totalAmount: true, amountPaid: true },
      _count: true,
    });

    // Get recent trips
    const recentTrips = await prisma.trip.findMany({
      where: { clientId: client.id },
      orderBy: { departureDatetime: 'desc' },
      take: 5,
      select: {
        id: true,
        tripType: true,
        departureDatetime: true,
        startLocation: true,
        endLocation: true,
        status: true,
        tripPrice: true,
      },
    });

    // Calculate total revenue
    const totalRevenue = await prisma.invoice.aggregate({
      where: {
        clientId: client.id,
        paymentStatus: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true },
    });

    // Calculate total received
    const totalReceived = await prisma.invoice.aggregate({
      where: { clientId: client.id },
      _sum: { amountPaid: true },
    });

    return {
      success: true,
      data: {
        ...client,
        stats: {
          totalTrips: client._count.trips,
          totalInvoices: client._count.invoices,
          totalRevenue: totalRevenue._sum.totalAmount || 0,
          totalReceived: totalReceived._sum.amountPaid || 0,
          outstandingBalance:
            (totalRevenue._sum.totalAmount || 0) - (totalReceived._sum.amountPaid || 0),
          invoicesByStatus: invoiceStats.reduce(
            (acc, stat) => {
              acc[stat.paymentStatus] = {
                count: stat._count,
                amount: stat._sum.totalAmount || 0,
              };
              return acc;
            },
            {} as Record<string, { count: number; amount: number }>
          ),
        },
        recentTrips,
      },
    };
  });

  // POST /clients - Create new client
  app.post('/', async (request) => {
    const data = createClientSchema.parse(request.body);

    // Check for duplicate VAT number if provided
    if (data.vatNumber) {
      const existingVat = await prisma.client.findFirst({
        where: {
          vatNumber: data.vatNumber,
          deletedAt: null,
        },
      });

      if (existingVat) {
        throw AppError.conflict('DUPLICATE_VAT', 'A client with this VAT number already exists');
      }
    }

    const client = await prisma.client.create({
      data: {
        name: data.name,
        vatNumber: data.vatNumber,
        email: data.email,
        phone: data.phone,
        address: data.address,
        city: data.city,
        postalCode: data.postalCode,
        country: data.country || 'Cyprus',
        contactPerson: data.contactPerson,
        billingType: data.billingType,
        defaultPaymentTermsDays: data.defaultPaymentTermsDays,
        notes: data.notes,
      },
    });

    return {
      success: true,
      data: client,
    };
  });

  // PUT /clients/:id - Update client
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const clientId = parseInt(id);
    const data = updateClientSchema.parse(request.body);

    const existing = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Check for duplicate VAT number if updating
    if (data.vatNumber && data.vatNumber !== existing.vatNumber) {
      const existingVat = await prisma.client.findFirst({
        where: {
          vatNumber: data.vatNumber,
          deletedAt: null,
          id: { not: clientId },
        },
      });

      if (existingVat) {
        throw AppError.conflict('DUPLICATE_VAT', 'A client with this VAT number already exists');
      }
    }

    const client = await prisma.client.update({
      where: { id: clientId },
      data,
    });

    return {
      success: true,
      data: client,
    };
  });

  // DELETE /clients/:id - Soft delete client
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const clientId = parseInt(id);

    const existing = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Check for active contracts
    const activeContracts = await prisma.contract.count({
      where: {
        clientId,
        status: 'Active',
      },
    });

    if (activeContracts > 0) {
      throw AppError.conflict(
        'ACTIVE_CONTRACTS',
        `Cannot delete client with ${activeContracts} active contract(s)`
      );
    }

    // Check for unpaid invoices
    const unpaidInvoices = await prisma.invoice.count({
      where: {
        clientId,
        paymentStatus: { in: ['Unpaid', 'Partially_Paid', 'Overdue'] },
      },
    });

    if (unpaidInvoices > 0) {
      throw AppError.conflict(
        'UNPAID_INVOICES',
        `Cannot delete client with ${unpaidInvoices} unpaid invoice(s)`
      );
    }

    // Check for future trips
    const futureTrips = await prisma.trip.count({
      where: {
        clientId,
        departureDatetime: { gte: new Date() },
        status: { in: ['Scheduled', 'In_Progress'] },
      },
    });

    if (futureTrips > 0) {
      throw AppError.conflict(
        'FUTURE_TRIPS',
        `Cannot delete client with ${futureTrips} scheduled trip(s)`
      );
    }

    await prisma.client.update({
      where: { id: clientId },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: { message: 'Client deleted successfully' },
    };
  });

  // GET /clients/:id/contracts - Get client contracts
  app.get('/:id/contracts', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        status: z.enum(['Draft', 'Active', 'Completed', 'Cancelled']).optional(),
      })
      .parse(request.query);

    const where: any = { clientId: parseInt(id) };
    if (query.status) {
      where.status = query.status;
    }

    const contracts = await prisma.contract.findMany({
      where,
      orderBy: { startDate: 'desc' },
      include: {
        _count: {
          select: {
            trips: true,
            invoices: true,
          },
        },
      },
    });

    return {
      success: true,
      data: contracts,
    };
  });

  // GET /clients/:id/invoices - Get client invoices
  app.get('/:id/invoices', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(20),
        paymentStatus: z
          .enum(['Unpaid', 'Partially_Paid', 'Paid', 'Overdue', 'Cancelled'])
          .optional(),
      })
      .parse(request.query);

    const where: any = { clientId: parseInt(id) };
    if (query.paymentStatus) {
      where.paymentStatus = query.paymentStatus;
    }

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        orderBy: { invoiceDate: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          dueDate: true,
          totalAmount: true,
          amountPaid: true,
          paymentStatus: true,
        },
      }),
      prisma.invoice.count({ where }),
    ]);

    return {
      success: true,
      data: invoices,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });

  // GET /clients/:id/trips - Get client trips
  app.get('/:id/trips', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(20),
        status: z.enum(['Scheduled', 'In_Progress', 'Completed', 'Cancelled']).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
      .parse(request.query);

    const where: any = { clientId: parseInt(id) };
    if (query.status) {
      where.status = query.status;
    }
    if (query.startDate) {
      where.departureDatetime = { ...where.departureDatetime, gte: new Date(query.startDate) };
    }
    if (query.endDate) {
      where.departureDatetime = { ...where.departureDatetime, lte: new Date(query.endDate) };
    }

    const [trips, total] = await Promise.all([
      prisma.trip.findMany({
        where,
        orderBy: { departureDatetime: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          bus: { select: { licensePlate: true } },
          driver: { select: { firstName: true, lastName: true } },
          route: { select: { routeName: true } },
        },
      }),
      prisma.trip.count({ where }),
    ]);

    return {
      success: true,
      data: trips,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });
}
