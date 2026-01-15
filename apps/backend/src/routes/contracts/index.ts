import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { ContractType, ContractStatus, BillingFrequency, AssignmentRole } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const createContractSchema = z.object({
  contractNumber: z.string().min(1, 'Contract number is required'),
  contractName: z.string().min(1, 'Contract name is required'),
  clientId: z.coerce.number().int(),
  startDate: z.string(),
  endDate: z.string(),
  contractType: z.nativeEnum(ContractType),
  contractValue: z.coerce.number().min(0).optional().nullable(),
  depositAmount: z.coerce.number().min(0).optional().nullable(),
  depositReceivedDate: z.string().optional().nullable(),
  billingFrequency: z.nativeEnum(BillingFrequency).optional().default(BillingFrequency.Monthly),
  status: z.nativeEnum(ContractStatus).optional().default(ContractStatus.Draft),
  documentFile: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  busAssignments: z.array(z.coerce.number().int()).optional(),
  employeeAssignments: z
    .array(
      z.object({
        employeeId: z.coerce.number().int(),
        role: z.nativeEnum(AssignmentRole),
      })
    )
    .optional(),
});

const updateContractSchema = createContractSchema.partial().omit({ contractNumber: true });

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  clientId: z.coerce.number().int().optional(),
  contractType: z.nativeEnum(ContractType).optional(),
  status: z.nativeEnum(ContractStatus).optional(),
  search: z.string().optional(),
  startDateFrom: z.string().optional(),
  startDateTo: z.string().optional(),
  sort: z.string().optional().default('-createdAt'),
});

export async function contractRoutes(app: FastifyInstance) {
  // GET /contracts - List all contracts
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const {
      page,
      limit,
      clientId,
      contractType,
      status,
      search,
      startDateFrom,
      startDateTo,
      sort,
    } = query;

    const where: any = {};

    if (clientId) {
      where.clientId = clientId;
    }

    if (contractType) {
      where.contractType = contractType;
    }

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { contractNumber: { contains: search, mode: 'insensitive' } },
        { contractName: { contains: search, mode: 'insensitive' } },
        { client: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    if (startDateFrom) {
      where.startDate = { ...where.startDate, gte: new Date(startDateFrom) };
    }
    if (startDateTo) {
      where.startDate = { ...where.startDate, lte: new Date(startDateTo) };
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [contracts, total] = await Promise.all([
      prisma.contract.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          client: { select: { id: true, name: true } },
          _count: {
            select: {
              trips: true,
              invoices: true,
              busAssignments: true,
              employeeAssignments: true,
            },
          },
        },
      }),
      prisma.contract.count({ where }),
    ]);

    // Calculate invoice stats for each contract
    const contractsWithStats = await Promise.all(
      contracts.map(async (contract) => {
        const invoiceStats = await prisma.invoice.aggregate({
          where: { contractId: contract.id },
          _sum: { totalAmount: true, amountPaid: true },
        });

        return {
          id: contract.id,
          contractNumber: contract.contractNumber,
          contractName: contract.contractName,
          client: contract.client,
          startDate: contract.startDate,
          endDate: contract.endDate,
          contractType: contract.contractType,
          contractValue: contract.contractValue,
          billingFrequency: contract.billingFrequency,
          status: contract.status,
          tripsCount: contract._count.trips,
          invoicesCount: contract._count.invoices,
          totalInvoiced: invoiceStats._sum.totalAmount || 0,
          totalPaid: invoiceStats._sum.amountPaid || 0,
        };
      })
    );

    return {
      success: true,
      data: contractsWithStats,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /contracts/:id - Get single contract
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const contract = await prisma.contract.findUnique({
      where: { id: parseInt(id) },
      include: {
        client: true,
        busAssignments: {
          include: {
            bus: {
              select: {
                id: true,
                licensePlate: true,
                manufacturer: true,
                model: true,
                capacity: true,
                status: true,
              },
            },
          },
        },
        employeeAssignments: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                status: true,
              },
            },
          },
        },
        _count: {
          select: {
            trips: true,
            invoices: true,
            recurringTripTemplates: true,
          },
        },
      },
    });

    if (!contract) {
      throw AppError.notFound('Contract');
    }

    // Get invoice stats
    const invoiceStats = await prisma.invoice.groupBy({
      by: ['paymentStatus'],
      where: { contractId: contract.id },
      _sum: { totalAmount: true, amountPaid: true },
      _count: true,
    });

    // Get trip stats
    const tripStats = await prisma.trip.groupBy({
      by: ['status'],
      where: { contractId: contract.id },
      _count: true,
    });

    // Get recent trips
    const recentTrips = await prisma.trip.findMany({
      where: { contractId: contract.id },
      orderBy: { departureDatetime: 'desc' },
      take: 5,
      select: {
        id: true,
        departureDatetime: true,
        startLocation: true,
        endLocation: true,
        status: true,
        tripPrice: true,
      },
    });

    // Calculate totals
    const totalInvoiced = await prisma.invoice.aggregate({
      where: { contractId: contract.id },
      _sum: { totalAmount: true, amountPaid: true },
    });

    return {
      success: true,
      data: {
        ...contract,
        stats: {
          totalTrips: contract._count.trips,
          totalInvoices: contract._count.invoices,
          recurringTemplates: contract._count.recurringTripTemplates,
          totalInvoiced: totalInvoiced._sum.totalAmount || 0,
          totalPaid: totalInvoiced._sum.amountPaid || 0,
          outstanding:
            Number(totalInvoiced._sum.totalAmount || 0) -
            Number(totalInvoiced._sum.amountPaid || 0),
          invoicesByStatus: invoiceStats.reduce(
            (acc, stat) => {
              acc[stat.paymentStatus] = {
                count: stat._count,
                amount: Number(stat._sum.totalAmount || 0),
              };
              return acc;
            },
            {} as Record<string, { count: number; amount: number }>
          ),
          tripsByStatus: tripStats.reduce(
            (acc, stat) => {
              acc[stat.status] = stat._count;
              return acc;
            },
            {} as Record<string, number>
          ),
        },
        recentTrips,
      },
    };
  });

  // POST /contracts - Create new contract
  app.post('/', async (request) => {
    const data = createContractSchema.parse(request.body);

    // Check for duplicate contract number
    const existingNumber = await prisma.contract.findUnique({
      where: { contractNumber: data.contractNumber },
    });

    if (existingNumber) {
      throw AppError.conflict(
        'DUPLICATE_CONTRACT_NUMBER',
        'A contract with this number already exists'
      );
    }

    // Verify client exists
    const client = await prisma.client.findUnique({
      where: { id: data.clientId },
    });

    if (!client || client.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Validate date range
    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);

    if (endDate <= startDate) {
      throw AppError.validation('End date must be after start date');
    }

    // Verify buses if provided
    if (data.busAssignments && data.busAssignments.length > 0) {
      const buses = await prisma.bus.findMany({
        where: {
          id: { in: data.busAssignments },
          deletedAt: null,
        },
      });

      if (buses.length !== data.busAssignments.length) {
        throw AppError.validation('One or more buses not found');
      }
    }

    // Verify employees if provided
    if (data.employeeAssignments && data.employeeAssignments.length > 0) {
      const employeeIds = data.employeeAssignments.map((ea) => ea.employeeId);
      const employees = await prisma.employee.findMany({
        where: {
          id: { in: employeeIds },
          deletedAt: null,
        },
      });

      if (employees.length !== employeeIds.length) {
        throw AppError.validation('One or more employees not found');
      }
    }

    const contract = await prisma.contract.create({
      data: {
        contractNumber: data.contractNumber,
        contractName: data.contractName,
        clientId: data.clientId,
        startDate,
        endDate,
        contractType: data.contractType,
        contractValue: data.contractValue ? new Decimal(data.contractValue) : null,
        depositAmount: data.depositAmount ? new Decimal(data.depositAmount) : null,
        depositReceivedDate: data.depositReceivedDate
          ? new Date(data.depositReceivedDate)
          : null,
        billingFrequency: data.billingFrequency,
        status: data.status,
        documentFile: data.documentFile,
        notes: data.notes,
        busAssignments: data.busAssignments
          ? {
              create: data.busAssignments.map((busId) => ({ busId })),
            }
          : undefined,
        employeeAssignments: data.employeeAssignments
          ? {
              create: data.employeeAssignments.map((ea) => ({
                employeeId: ea.employeeId,
                role: ea.role,
              })),
            }
          : undefined,
      },
      include: {
        client: { select: { id: true, name: true } },
        busAssignments: {
          include: { bus: { select: { id: true, licensePlate: true } } },
        },
        employeeAssignments: {
          include: {
            employee: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    return {
      success: true,
      data: contract,
    };
  });

  // PUT /contracts/:id - Update contract
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const contractId = parseInt(id);
    const data = updateContractSchema.parse(request.body);

    const existing = await prisma.contract.findUnique({
      where: { id: contractId },
    });

    if (!existing) {
      throw AppError.notFound('Contract');
    }

    // Don't allow updates to completed/cancelled contracts
    if (existing.status === 'Completed' || existing.status === 'Cancelled') {
      throw AppError.conflict(
        'CONTRACT_CLOSED',
        `Cannot modify a ${existing.status.toLowerCase()} contract`
      );
    }

    // Validate date range if updating dates
    if (data.startDate || data.endDate) {
      const startDate = data.startDate ? new Date(data.startDate) : existing.startDate;
      const endDate = data.endDate ? new Date(data.endDate) : existing.endDate;

      if (endDate <= startDate) {
        throw AppError.validation('End date must be after start date');
      }
    }

    // Handle bus assignments update
    if (data.busAssignments !== undefined) {
      await prisma.contractBusAssignment.deleteMany({
        where: { contractId },
      });

      if (data.busAssignments.length > 0) {
        await prisma.contractBusAssignment.createMany({
          data: data.busAssignments.map((busId) => ({
            contractId,
            busId,
          })),
        });
      }
    }

    // Handle employee assignments update
    if (data.employeeAssignments !== undefined) {
      await prisma.contractEmployeeAssignment.deleteMany({
        where: { contractId },
      });

      if (data.employeeAssignments.length > 0) {
        await prisma.contractEmployeeAssignment.createMany({
          data: data.employeeAssignments.map((ea) => ({
            contractId,
            employeeId: ea.employeeId,
            role: ea.role,
          })),
        });
      }
    }

    const contract = await prisma.contract.update({
      where: { id: contractId },
      data: {
        contractName: data.contractName,
        clientId: data.clientId,
        startDate: data.startDate ? new Date(data.startDate) : undefined,
        endDate: data.endDate ? new Date(data.endDate) : undefined,
        contractType: data.contractType,
        contractValue: data.contractValue !== undefined
          ? data.contractValue
            ? new Decimal(data.contractValue)
            : null
          : undefined,
        depositAmount: data.depositAmount !== undefined
          ? data.depositAmount
            ? new Decimal(data.depositAmount)
            : null
          : undefined,
        depositReceivedDate: data.depositReceivedDate !== undefined
          ? data.depositReceivedDate
            ? new Date(data.depositReceivedDate)
            : null
          : undefined,
        billingFrequency: data.billingFrequency,
        status: data.status,
        documentFile: data.documentFile,
        notes: data.notes,
      },
      include: {
        client: { select: { id: true, name: true } },
        busAssignments: {
          include: { bus: { select: { id: true, licensePlate: true } } },
        },
        employeeAssignments: {
          include: {
            employee: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    return {
      success: true,
      data: contract,
    };
  });

  // DELETE /contracts/:id - Delete contract
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const contractId = parseInt(id);

    const existing = await prisma.contract.findUnique({
      where: { id: contractId },
      include: {
        _count: {
          select: {
            trips: true,
            invoices: true,
          },
        },
      },
    });

    if (!existing) {
      throw AppError.notFound('Contract');
    }

    // Check for associated trips
    if (existing._count.trips > 0) {
      throw AppError.conflict(
        'HAS_TRIPS',
        `Cannot delete contract with ${existing._count.trips} associated trip(s)`
      );
    }

    // Check for associated invoices
    if (existing._count.invoices > 0) {
      throw AppError.conflict(
        'HAS_INVOICES',
        `Cannot delete contract with ${existing._count.invoices} associated invoice(s)`
      );
    }

    // Delete assignments first
    await prisma.contractBusAssignment.deleteMany({
      where: { contractId },
    });

    await prisma.contractEmployeeAssignment.deleteMany({
      where: { contractId },
    });

    await prisma.contract.delete({
      where: { id: contractId },
    });

    return {
      success: true,
      data: { message: 'Contract deleted successfully' },
    };
  });

  // POST /contracts/:id/activate - Activate a draft contract
  app.post('/:id/activate', async (request) => {
    const { id } = request.params as { id: string };
    const contractId = parseInt(id);

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
    });

    if (!contract) {
      throw AppError.notFound('Contract');
    }

    if (contract.status !== 'Draft') {
      throw AppError.conflict(
        'INVALID_STATUS',
        `Can only activate draft contracts. Current status: ${contract.status}`
      );
    }

    const updated = await prisma.contract.update({
      where: { id: contractId },
      data: { status: 'Active' },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // POST /contracts/:id/complete - Mark contract as completed
  app.post('/:id/complete', async (request) => {
    const { id } = request.params as { id: string };
    const contractId = parseInt(id);

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
    });

    if (!contract) {
      throw AppError.notFound('Contract');
    }

    if (contract.status !== 'Active') {
      throw AppError.conflict(
        'INVALID_STATUS',
        `Can only complete active contracts. Current status: ${contract.status}`
      );
    }

    // Check for pending trips
    const pendingTrips = await prisma.trip.count({
      where: {
        contractId,
        status: { in: ['Scheduled', 'In_Progress'] },
      },
    });

    if (pendingTrips > 0) {
      throw AppError.conflict(
        'PENDING_TRIPS',
        `Cannot complete contract with ${pendingTrips} pending trip(s)`
      );
    }

    const updated = await prisma.contract.update({
      where: { id: contractId },
      data: { status: 'Completed' },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // POST /contracts/:id/cancel - Cancel contract
  app.post('/:id/cancel', async (request) => {
    const { id } = request.params as { id: string };
    const contractId = parseInt(id);

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
    });

    if (!contract) {
      throw AppError.notFound('Contract');
    }

    if (contract.status === 'Completed' || contract.status === 'Cancelled') {
      throw AppError.conflict(
        'INVALID_STATUS',
        `Contract is already ${contract.status.toLowerCase()}`
      );
    }

    // Cancel all scheduled trips
    await prisma.trip.updateMany({
      where: {
        contractId,
        status: 'Scheduled',
      },
      data: { status: 'Cancelled' },
    });

    const updated = await prisma.contract.update({
      where: { id: contractId },
      data: { status: 'Cancelled' },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // GET /contracts/:id/trips - Get contract trips
  app.get('/:id/trips', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(20),
        status: z.enum(['Scheduled', 'In_Progress', 'Completed', 'Cancelled']).optional(),
      })
      .parse(request.query);

    const where: any = { contractId: parseInt(id) };
    if (query.status) {
      where.status = query.status;
    }

    const [trips, total] = await Promise.all([
      prisma.trip.findMany({
        where,
        orderBy: { departureDatetime: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          bus: { select: { id: true, licensePlate: true } },
          driver: { select: { id: true, firstName: true, lastName: true } },
          escort: { select: { id: true, firstName: true, lastName: true } },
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

  // GET /contracts/:id/invoices - Get contract invoices
  app.get('/:id/invoices', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(20),
      })
      .parse(request.query);

    const where = { contractId: parseInt(id) };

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
}
