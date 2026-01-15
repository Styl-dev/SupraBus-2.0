import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const companySettingsSchema = z.object({
  companyName: z.string().min(1, 'Company name is required'),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  country: z.string().optional().default('Cyprus'),
  vatNumber: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  logoUrl: z.string().url().optional().nullable(),
  defaultVatRate: z.coerce.number().min(0).max(100).optional().default(19),
  defaultPaymentTermsDays: z.coerce.number().int().min(0).optional().default(30),
  invoicePrefix: z.string().optional().default('INV-'),
  invoiceFooterText: z.string().optional().nullable(),
});

const updateCompanySettingsSchema = companySettingsSchema.partial();

// Helper to convert Decimal to number
function toNumber(value: Decimal | null | undefined): number {
  return value ? Number(value) : 0;
}

export async function settingsRoutes(app: FastifyInstance) {
  // GET /settings/company - Get company settings
  app.get('/company', async () => {
    // Get or create default settings
    let settings = await prisma.companySettings.findFirst();

    if (!settings) {
      settings = await prisma.companySettings.create({
        data: {
          companyName: 'My Bus Company',
          country: 'Cyprus',
          defaultVatRate: new Decimal(19),
          defaultPaymentTermsDays: 30,
          invoicePrefix: 'INV-',
        },
      });
    }

    return {
      success: true,
      data: {
        id: settings.id,
        companyName: settings.companyName,
        address: settings.address,
        city: settings.city,
        postalCode: settings.postalCode,
        country: settings.country,
        vatNumber: settings.vatNumber,
        phone: settings.phone,
        email: settings.email,
        logoUrl: settings.logoUrl,
        nextInvoiceNumber: settings.nextInvoiceNumber,
        defaultVatRate: toNumber(settings.defaultVatRate),
        defaultPaymentTermsDays: settings.defaultPaymentTermsDays,
        invoicePrefix: settings.invoicePrefix,
        invoiceFooterText: settings.invoiceFooterText,
        createdAt: settings.createdAt,
        updatedAt: settings.updatedAt,
      },
    };
  });

  // PUT /settings/company - Update company settings
  app.put('/company', async (request) => {
    const data = updateCompanySettingsSchema.parse(request.body);

    let settings = await prisma.companySettings.findFirst();

    if (!settings) {
      // Create new settings if none exist
      settings = await prisma.companySettings.create({
        data: {
          companyName: data.companyName || 'My Bus Company',
          address: data.address,
          city: data.city,
          postalCode: data.postalCode,
          country: data.country || 'Cyprus',
          vatNumber: data.vatNumber,
          phone: data.phone,
          email: data.email,
          logoUrl: data.logoUrl,
          defaultVatRate: data.defaultVatRate !== undefined ? new Decimal(data.defaultVatRate) : new Decimal(19),
          defaultPaymentTermsDays: data.defaultPaymentTermsDays ?? 30,
          invoicePrefix: data.invoicePrefix || 'INV-',
          invoiceFooterText: data.invoiceFooterText,
        },
      });
    } else {
      settings = await prisma.companySettings.update({
        where: { id: settings.id },
        data: {
          companyName: data.companyName,
          address: data.address,
          city: data.city,
          postalCode: data.postalCode,
          country: data.country,
          vatNumber: data.vatNumber,
          phone: data.phone,
          email: data.email,
          logoUrl: data.logoUrl,
          defaultVatRate: data.defaultVatRate !== undefined ? new Decimal(data.defaultVatRate) : undefined,
          defaultPaymentTermsDays: data.defaultPaymentTermsDays,
          invoicePrefix: data.invoicePrefix,
          invoiceFooterText: data.invoiceFooterText,
        },
      });
    }

    return {
      success: true,
      data: {
        id: settings.id,
        companyName: settings.companyName,
        address: settings.address,
        city: settings.city,
        postalCode: settings.postalCode,
        country: settings.country,
        vatNumber: settings.vatNumber,
        phone: settings.phone,
        email: settings.email,
        logoUrl: settings.logoUrl,
        nextInvoiceNumber: settings.nextInvoiceNumber,
        defaultVatRate: toNumber(settings.defaultVatRate),
        defaultPaymentTermsDays: settings.defaultPaymentTermsDays,
        invoicePrefix: settings.invoicePrefix,
        invoiceFooterText: settings.invoiceFooterText,
        createdAt: settings.createdAt,
        updatedAt: settings.updatedAt,
      },
    };
  });

  // GET /settings/system - Get system statistics and info
  app.get('/system', async () => {
    // Get counts for all major entities
    const [
      busCount,
      employeeCount,
      driverCount,
      clientCount,
      vendorCount,
      routeCount,
      tripCount,
      invoiceCount,
      maintenanceCount,
    ] = await Promise.all([
      prisma.bus.count({ where: { deletedAt: null } }),
      prisma.employee.count({ where: { deletedAt: null } }),
      prisma.employee.count({ where: { deletedAt: null, isDriver: true } }),
      prisma.client.count({ where: { deletedAt: null } }),
      prisma.vendor.count({ where: { deletedAt: null } }),
      prisma.route.count(),
      prisma.trip.count(),
      prisma.invoice.count(),
      prisma.maintenanceRecord.count(),
    ]);

    return {
      success: true,
      data: {
        counts: {
          buses: busCount,
          employees: employeeCount,
          drivers: driverCount,
          clients: clientCount,
          vendors: vendorCount,
          routes: routeCount,
          trips: tripCount,
          invoices: invoiceCount,
          maintenanceRecords: maintenanceCount,
        },
        version: '1.0.0',
      },
    };
  });

  // GET /settings/lookups - Get all lookup values for dropdowns
  app.get('/lookups', async () => {
    return {
      success: true,
      data: {
        busStatuses: ['Active', 'Inactive', 'In_Maintenance'],
        busTypes: ['Standard', 'Mini', 'Double_Decker', 'Luxury', 'School'],
        fuelTypes: ['Diesel', 'Petrol', 'Electric', 'Hybrid', 'CNG', 'LPG'],
        employeeStatuses: ['Active', 'Inactive', 'On_Leave', 'Terminated'],
        employmentTypes: ['Full_Time', 'Part_Time', 'Contract', 'Temporary'],
        clientStatuses: ['Active', 'Inactive', 'Suspended'],
        clientTypes: ['Corporate', 'School', 'Government', 'Individual', 'Travel_Agency', 'Other'],
        vendorStatuses: ['Active', 'Inactive', 'Suspended'],
        vendorTypes: ['Fuel', 'Parts', 'Maintenance', 'Insurance', 'Other'],
        contractStatuses: ['Draft', 'Active', 'Completed', 'Cancelled'],
        routeStatuses: ['Active', 'Inactive'],
        tripStatuses: ['Scheduled', 'In_Progress', 'Completed', 'Cancelled'],
        invoiceStatuses: ['Draft', 'Unpaid', 'Partially_Paid', 'Paid', 'Overdue', 'Cancelled'],
        paymentMethods: ['Cash', 'Bank_Transfer', 'Cheque', 'Credit_Card', 'Other'],
        maintenanceTypes: [
          'Oil_Change',
          'Tire_Rotation',
          'Brake_Service',
          'Engine_Service',
          'Transmission_Service',
          'AC_Service',
          'Electrical',
          'Body_Work',
          'Safety_Inspection',
          'General_Service',
          'Other',
        ],
        maintenanceStatuses: ['Scheduled', 'In_Progress', 'Completed', 'Cancelled'],
        billStatuses: ['Unpaid', 'Partially_Paid', 'Paid', 'Overdue', 'Cancelled'],
        currencies: ['EUR', 'USD', 'GBP'],
        countries: [
          'Cyprus',
          'Greece',
          'United Kingdom',
          'Germany',
          'France',
          'Italy',
          'Spain',
          'Portugal',
          'Netherlands',
          'Belgium',
          'Austria',
          'Switzerland',
        ],
        daysOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      },
    };
  });

  // GET /settings/export - Export data for backup
  app.get('/export', async (request) => {
    const { entities } = z
      .object({
        entities: z.string().optional().default('all'),
      })
      .parse(request.query);

    const entitiesToExport = entities === 'all' ? ['buses', 'employees', 'clients', 'vendors', 'routes'] : entities.split(',');

    const exportData: Record<string, any[]> = {};

    if (entitiesToExport.includes('buses')) {
      exportData.buses = await prisma.bus.findMany({
        where: { deletedAt: null },
        include: {
          documents: true,
        },
      });
    }

    if (entitiesToExport.includes('employees')) {
      exportData.employees = await prisma.employee.findMany({
        where: { deletedAt: null },
        include: {
          certifications: true,
          documents: true,
        },
      });
    }

    if (entitiesToExport.includes('clients')) {
      exportData.clients = await prisma.client.findMany({
        where: { deletedAt: null },
        include: {
          contacts: true,
        },
      });
    }

    if (entitiesToExport.includes('vendors')) {
      exportData.vendors = await prisma.vendor.findMany({
        where: { deletedAt: null },
      });
    }

    if (entitiesToExport.includes('routes')) {
      exportData.routes = await prisma.route.findMany({
        include: {
          stops: true,
        },
      });
    }

    if (entitiesToExport.includes('trips')) {
      exportData.trips = await prisma.trip.findMany({
        take: 1000,
        orderBy: { createdAt: 'desc' },
      });
    }

    if (entitiesToExport.includes('invoices')) {
      exportData.invoices = await prisma.invoice.findMany({
        take: 1000,
        orderBy: { createdAt: 'desc' },
        include: {
          lineItems: true,
          payments: true,
        },
      });
    }

    if (entitiesToExport.includes('maintenance')) {
      exportData.maintenanceRecords = await prisma.maintenanceRecord.findMany({
        take: 1000,
        orderBy: { createdAt: 'desc' },
      });
    }

    if (entitiesToExport.includes('fuel')) {
      exportData.fuelRecords = await prisma.fuelRecord.findMany({
        take: 1000,
        orderBy: { createdAt: 'desc' },
      });
    }

    if (entitiesToExport.includes('settings')) {
      const settings = await prisma.companySettings.findFirst();
      exportData.companySettings = settings ? [settings] : [];
    }

    return {
      success: true,
      data: {
        exportedAt: new Date().toISOString(),
        entities: Object.keys(exportData),
        ...exportData,
      },
    };
  });

  // GET /settings/audit-log - Get recent changes (if audit logging exists)
  app.get('/audit-log', async (request) => {
    const { page, limit, entity } = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(50),
        entity: z.string().optional(),
      })
      .parse(request.query);

    // Since we don't have a dedicated audit log table, we'll provide recent activities
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const activities: Array<{ entity: string; action: string; timestamp: Date; details: any }> = [];

    // Get recently created/updated buses
    const recentBuses = await prisma.bus.findMany({
      where: {
        OR: [{ createdAt: { gte: thirtyDaysAgo } }, { updatedAt: { gte: thirtyDaysAgo } }],
      },
      select: { id: true, plateNumber: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });

    recentBuses.forEach((bus) => {
      if (bus.createdAt.getTime() === bus.updatedAt.getTime()) {
        activities.push({
          entity: 'bus',
          action: 'created',
          timestamp: bus.createdAt,
          details: { id: bus.id, plateNumber: bus.plateNumber },
        });
      } else {
        activities.push({
          entity: 'bus',
          action: 'updated',
          timestamp: bus.updatedAt,
          details: { id: bus.id, plateNumber: bus.plateNumber },
        });
      }
    });

    // Get recently created/updated employees
    const recentEmployees = await prisma.employee.findMany({
      where: {
        OR: [{ createdAt: { gte: thirtyDaysAgo } }, { updatedAt: { gte: thirtyDaysAgo } }],
      },
      select: { id: true, firstName: true, lastName: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });

    recentEmployees.forEach((emp) => {
      if (emp.createdAt.getTime() === emp.updatedAt.getTime()) {
        activities.push({
          entity: 'employee',
          action: 'created',
          timestamp: emp.createdAt,
          details: { id: emp.id, name: `${emp.firstName} ${emp.lastName}` },
        });
      } else {
        activities.push({
          entity: 'employee',
          action: 'updated',
          timestamp: emp.updatedAt,
          details: { id: emp.id, name: `${emp.firstName} ${emp.lastName}` },
        });
      }
    });

    // Get recently created invoices
    const recentInvoices = await prisma.invoice.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { id: true, invoiceNumber: true, createdAt: true, totalAmount: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    recentInvoices.forEach((inv) => {
      activities.push({
        entity: 'invoice',
        action: 'created',
        timestamp: inv.createdAt,
        details: { id: inv.id, invoiceNumber: inv.invoiceNumber, amount: toNumber(inv.totalAmount) },
      });
    });

    // Get recent trips
    const recentTrips = await prisma.trip.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { id: true, createdAt: true, status: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    recentTrips.forEach((trip) => {
      activities.push({
        entity: 'trip',
        action: 'created',
        timestamp: trip.createdAt,
        details: { id: trip.id, status: trip.status },
      });
    });

    // Sort all activities by timestamp
    let sortedActivities = activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // Filter by entity if specified
    if (entity) {
      sortedActivities = sortedActivities.filter((a) => a.entity === entity);
    }

    // Paginate
    const total = sortedActivities.length;
    const paginatedActivities = sortedActivities.slice((page - 1) * limit, page * limit);

    return {
      success: true,
      data: paginatedActivities,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // POST /settings/reset-invoice-counter - Reset invoice numbering (dangerous!)
  app.post('/reset-invoice-counter', async (request) => {
    const { newStartNumber, confirmReset } = z
      .object({
        newStartNumber: z.coerce.number().int().min(1),
        confirmReset: z.boolean(),
      })
      .parse(request.body);

    if (!confirmReset) {
      throw AppError.badRequest('CONFIRMATION_REQUIRED', 'You must confirm the reset operation');
    }

    // Check if there are invoices with numbers >= newStartNumber
    const settings = await prisma.companySettings.findFirst();
    if (!settings) {
      throw AppError.notFound('CompanySettings');
    }

    const existingHigherInvoices = await prisma.invoice.count({
      where: {
        invoiceNumber: {
          gte: `${settings.invoicePrefix}${new Date().getFullYear()}-${String(newStartNumber).padStart(5, '0')}`,
        },
      },
    });

    if (existingHigherInvoices > 0) {
      throw AppError.conflict(
        'INVOICE_CONFLICT',
        `Cannot reset to ${newStartNumber} - there are ${existingHigherInvoices} invoices with higher numbers`
      );
    }

    const updatedSettings = await prisma.companySettings.update({
      where: { id: settings.id },
      data: { nextInvoiceNumber: newStartNumber },
    });

    return {
      success: true,
      data: {
        message: `Invoice counter reset to ${newStartNumber}`,
        nextInvoiceNumber: updatedSettings.nextInvoiceNumber,
      },
    };
  });

  // GET /settings/health - System health check
  app.get('/health', async () => {
    const startTime = Date.now();

    // Check database connectivity
    let dbStatus = 'healthy';
    let dbLatency = 0;
    try {
      const dbStart = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      dbLatency = Date.now() - dbStart;
    } catch {
      dbStatus = 'unhealthy';
    }

    // Get some basic metrics
    const [pendingTrips, overdueInvoices, upcomingMaintenance] = await Promise.all([
      prisma.trip.count({
        where: {
          status: 'Scheduled',
          departureDatetime: { gte: new Date() },
        },
      }),
      prisma.invoice.count({
        where: {
          status: { in: ['Unpaid', 'Partially_Paid'] },
          dueDate: { lt: new Date() },
        },
      }),
      prisma.maintenanceRecord.count({
        where: {
          status: 'Scheduled',
          scheduledDate: {
            gte: new Date(),
            lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);

    const totalLatency = Date.now() - startTime;

    return {
      success: true,
      data: {
        status: dbStatus === 'healthy' ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        database: {
          status: dbStatus,
          latencyMs: dbLatency,
        },
        metrics: {
          pendingTrips,
          overdueInvoices,
          upcomingMaintenance,
        },
        responseTimeMs: totalLatency,
      },
    };
  });

  // GET /settings/notifications - Get notification preferences (placeholder)
  app.get('/notifications', async () => {
    return {
      success: true,
      data: {
        email: {
          enabled: true,
          recipients: [],
          triggers: {
            invoiceOverdue: true,
            licenseExpiring: true,
            maintenanceDue: true,
            tripReminder: false,
          },
        },
        inApp: {
          enabled: true,
          triggers: {
            invoiceOverdue: true,
            licenseExpiring: true,
            maintenanceDue: true,
            tripReminder: true,
          },
        },
      },
    };
  });

  // PUT /settings/notifications - Update notification preferences (placeholder)
  app.put('/notifications', async (request) => {
    const data = z
      .object({
        email: z
          .object({
            enabled: z.boolean().optional(),
            recipients: z.array(z.string().email()).optional(),
            triggers: z
              .object({
                invoiceOverdue: z.boolean().optional(),
                licenseExpiring: z.boolean().optional(),
                maintenanceDue: z.boolean().optional(),
                tripReminder: z.boolean().optional(),
              })
              .optional(),
          })
          .optional(),
        inApp: z
          .object({
            enabled: z.boolean().optional(),
            triggers: z
              .object({
                invoiceOverdue: z.boolean().optional(),
                licenseExpiring: z.boolean().optional(),
                maintenanceDue: z.boolean().optional(),
                tripReminder: z.boolean().optional(),
              })
              .optional(),
          })
          .optional(),
      })
      .parse(request.body);

    // In a real implementation, this would save to database
    // For now, return the settings as if they were saved
    return {
      success: true,
      data: {
        message: 'Notification preferences updated',
        settings: data,
      },
    };
  });
}
