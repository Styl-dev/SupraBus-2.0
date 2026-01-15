import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { EmployeeRole, EmployeeStatus, CertificationType, LicenseStatus } from '@prisma/client';

// Validation schemas
const createEmployeeSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  role: z.nativeEnum(EmployeeRole),
  hireDate: z.string().optional().nullable(),
  status: z.nativeEnum(EmployeeStatus).optional().default(EmployeeStatus.Active),
  notes: z.string().optional().nullable(),
});

const updateEmployeeSchema = createEmployeeSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  role: z.nativeEnum(EmployeeRole).optional(),
  status: z.nativeEnum(EmployeeStatus).optional(),
  search: z.string().optional(),
  includeDeleted: z.coerce.boolean().optional().default(false),
  sort: z.string().optional().default('-createdAt'),
});

const createCertificationSchema = z.object({
  certificationType: z.nativeEnum(CertificationType),
  issueDate: z.string(),
  expirationDate: z.string(),
  documentNumber: z.string().optional().nullable(),
  issuingAuthority: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const availabilitySchema = z.object({
  dates: z.array(z.string()),
  status: z.enum(['Available', 'Holiday', 'Sick', 'Rest_Day', 'Training']),
  notes: z.string().optional().nullable(),
});

export async function employeeRoutes(app: FastifyInstance) {
  // GET /employees - List all employees
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, limit, role, status, search, includeDeleted, sort } = query;

    const where: any = {};

    if (!includeDeleted) {
      where.deletedAt = null;
    }

    if (role) {
      where.role = role;
    }

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [employees, total] = await Promise.all([
      prisma.employee.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          certifications: {
            select: {
              certificationType: true,
              expirationDate: true,
              status: true,
            },
          },
          _count: {
            select: {
              tripsAsDriver: true,
              tripsAsEscort: true,
            },
          },
        },
      }),
      prisma.employee.count({ where }),
    ]);

    // Calculate certification status for each employee
    const now = new Date();
    const employeesWithStatus = employees.map((emp) => {
      let worstStatus = 'Valid';
      let nextExpiry: Date | null = null;

      for (const cert of emp.certifications) {
        if (cert.expirationDate < now) {
          worstStatus = 'Expired';
        } else if (
          cert.expirationDate < new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) &&
          worstStatus !== 'Expired'
        ) {
          worstStatus = 'Expiring_Soon';
        }

        if (!nextExpiry || cert.expirationDate < nextExpiry) {
          nextExpiry = cert.expirationDate;
        }
      }

      return {
        id: emp.id,
        firstName: emp.firstName,
        lastName: emp.lastName,
        email: emp.email,
        phone: emp.phone,
        role: emp.role,
        hireDate: emp.hireDate,
        status: emp.status,
        certificationStatus: worstStatus,
        nextCertificationExpiry: nextExpiry?.toISOString().split('T')[0] || null,
        totalTrips: emp._count.tripsAsDriver + emp._count.tripsAsEscort,
      };
    });

    return {
      success: true,
      data: employeesWithStatus,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /employees/:id - Get single employee
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const employee = await prisma.employee.findUnique({
      where: { id: parseInt(id) },
      include: {
        certifications: true,
        contractAssignments: {
          include: {
            contract: {
              select: {
                id: true,
                contractName: true,
                status: true,
              },
            },
          },
        },
        _count: {
          select: {
            tripsAsDriver: true,
            tripsAsEscort: true,
          },
        },
      },
    });

    if (!employee || employee.deletedAt) {
      throw AppError.notFound('Employee');
    }

    // Get trip stats
    const tripStats = await prisma.trip.aggregate({
      where: {
        OR: [
          { driverId: employee.id },
          { escortId: employee.id },
        ],
        status: 'Completed',
      },
      _count: true,
    });

    // Get trips this month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const tripsThisMonth = await prisma.trip.count({
      where: {
        OR: [
          { driverId: employee.id },
          { escortId: employee.id },
        ],
        departureDatetime: { gte: startOfMonth },
        status: 'Completed',
      },
    });

    return {
      success: true,
      data: {
        ...employee,
        stats: {
          totalTrips: tripStats._count,
          tripsThisMonth,
          activeContracts: employee.contractAssignments.filter(
            (ca) => ca.contract.status === 'Active'
          ).length,
        },
      },
    };
  });

  // POST /employees - Create new employee
  app.post('/', async (request) => {
    const data = createEmployeeSchema.parse(request.body);

    const employee = await prisma.employee.create({
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        role: data.role,
        hireDate: data.hireDate ? new Date(data.hireDate) : null,
        status: data.status,
        notes: data.notes,
      },
    });

    return {
      success: true,
      data: employee,
    };
  });

  // PUT /employees/:id - Update employee
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const data = updateEmployeeSchema.parse(request.body);

    const existing = await prisma.employee.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Employee');
    }

    const employee = await prisma.employee.update({
      where: { id: parseInt(id) },
      data: {
        ...data,
        hireDate: data.hireDate ? new Date(data.hireDate) : undefined,
      },
    });

    return {
      success: true,
      data: employee,
    };
  });

  // DELETE /employees/:id - Soft delete employee
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const employeeId = parseInt(id);

    const existing = await prisma.employee.findUnique({
      where: { id: employeeId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Employee');
    }

    // Check for future trips
    const futureTrips = await prisma.trip.count({
      where: {
        OR: [
          { driverId: employeeId },
          { escortId: employeeId },
        ],
        departureDatetime: { gte: new Date() },
        status: { in: ['Scheduled', 'In_Progress'] },
      },
    });

    if (futureTrips > 0) {
      throw AppError.conflict(
        'CONFLICT',
        `Cannot delete employee with ${futureTrips} scheduled trips`
      );
    }

    await prisma.employee.update({
      where: { id: employeeId },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: { message: 'Employee deleted successfully' },
    };
  });

  // GET /employees/:id/certifications - Get certifications
  app.get('/:id/certifications', async (request) => {
    const { id } = request.params as { id: string };

    const certifications = await prisma.employeeCertification.findMany({
      where: { employeeId: parseInt(id) },
      orderBy: { expirationDate: 'asc' },
    });

    const now = new Date();
    const certsWithDays = certifications.map((cert) => ({
      ...cert,
      daysUntilExpiry: Math.ceil(
        (cert.expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      ),
    }));

    return {
      success: true,
      data: certsWithDays,
    };
  });

  // POST /employees/:id/certifications - Create/update certification
  app.post('/:id/certifications', async (request) => {
    const { id } = request.params as { id: string };
    const employeeId = parseInt(id);
    const data = createCertificationSchema.parse(request.body);

    // Check employee exists
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
    });

    if (!employee || employee.deletedAt) {
      throw AppError.notFound('Employee');
    }

    // Check if certification of this type exists
    const existing = await prisma.employeeCertification.findFirst({
      where: {
        employeeId,
        certificationType: data.certificationType,
      },
    });

    // Calculate status
    const expirationDate = new Date(data.expirationDate);
    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    let status: LicenseStatus = LicenseStatus.Valid;
    if (expirationDate < now) {
      status = LicenseStatus.Expired;
    } else if (expirationDate < thirtyDaysFromNow) {
      status = LicenseStatus.Expiring_Soon;
    }

    if (existing) {
      const certification = await prisma.employeeCertification.update({
        where: { id: existing.id },
        data: {
          issueDate: new Date(data.issueDate),
          expirationDate,
          documentNumber: data.documentNumber,
          issuingAuthority: data.issuingAuthority,
          status,
          notes: data.notes,
        },
      });

      return { success: true, data: certification };
    }

    const certification = await prisma.employeeCertification.create({
      data: {
        employeeId,
        certificationType: data.certificationType,
        issueDate: new Date(data.issueDate),
        expirationDate,
        documentNumber: data.documentNumber,
        issuingAuthority: data.issuingAuthority,
        status,
        notes: data.notes,
      },
    });

    return { success: true, data: certification };
  });

  // GET /employees/:id/availability - Get availability
  app.get('/:id/availability', async (request) => {
    const { id } = request.params as { id: string };
    const query = z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }).parse(request.query);

    const where: any = { employeeId: parseInt(id) };

    if (query.startDate) {
      where.date = { ...where.date, gte: new Date(query.startDate) };
    }
    if (query.endDate) {
      where.date = { ...where.date, lte: new Date(query.endDate) };
    }

    const availability = await prisma.employeeAvailability.findMany({
      where,
      orderBy: { date: 'asc' },
    });

    return {
      success: true,
      data: availability,
    };
  });

  // POST /employees/:id/availability - Set availability
  app.post('/:id/availability', async (request) => {
    const { id } = request.params as { id: string };
    const employeeId = parseInt(id);
    const data = availabilitySchema.parse(request.body);

    // Upsert availability for each date
    const results = await Promise.all(
      data.dates.map((dateStr) =>
        prisma.employeeAvailability.upsert({
          where: {
            employeeId_date: {
              employeeId,
              date: new Date(dateStr),
            },
          },
          update: {
            status: data.status as any,
            notes: data.notes,
          },
          create: {
            employeeId,
            date: new Date(dateStr),
            status: data.status as any,
            notes: data.notes,
          },
        })
      )
    );

    return {
      success: true,
      data: results,
    };
  });
}
