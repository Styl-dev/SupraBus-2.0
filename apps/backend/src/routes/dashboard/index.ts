import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { Decimal } from '@prisma/client/runtime/library';

// Query schemas
const periodQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  period: z.enum(['today', 'week', 'month', 'quarter', 'year', 'custom']).optional().default('month'),
});

const reportQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  period: z.enum(['week', 'month', 'quarter', 'year']).optional().default('month'),
  groupBy: z.enum(['day', 'week', 'month']).optional().default('day'),
});

// Helper to get date range based on period
function getDateRange(period: string, startDate?: string, endDate?: string) {
  const now = new Date();
  let start: Date;
  let end: Date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  switch (period) {
    case 'today':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      break;
    case 'week':
      start = new Date(now);
      start.setDate(now.getDate() - now.getDay()); // Start of week (Sunday)
      start.setHours(0, 0, 0, 0);
      break;
    case 'month':
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'quarter':
      const quarterMonth = Math.floor(now.getMonth() / 3) * 3;
      start = new Date(now.getFullYear(), quarterMonth, 1);
      break;
    case 'year':
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case 'custom':
      start = startDate ? new Date(startDate) : new Date(now.getFullYear(), now.getMonth(), 1);
      end = endDate ? new Date(endDate) : end;
      break;
    default:
      start = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  return { start, end };
}

// Helper to get previous period dates for comparison
function getPreviousPeriodRange(period: string, currentStart: Date, currentEnd: Date) {
  const duration = currentEnd.getTime() - currentStart.getTime();
  const previousEnd = new Date(currentStart.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - duration);
  return { start: previousStart, end: previousEnd };
}

// Helper to convert Decimal to number
function toNumber(value: Decimal | null | undefined): number {
  return value ? Number(value) : 0;
}

export async function dashboardRoutes(app: FastifyInstance) {
  // GET /dashboard/stats - Comprehensive dashboard statistics
  app.get('/stats', async (request) => {
    const query = periodQuerySchema.parse(request.query);
    const { start, end } = getDateRange(query.period, query.startDate, query.endDate);
    const { start: prevStart, end: prevEnd } = getPreviousPeriodRange(query.period, start, end);

    // Fleet statistics
    const [totalBuses, activeBuses, inMaintenanceBuses, inactiveBuses] = await Promise.all([
      prisma.bus.count({ where: { deletedAt: null } }),
      prisma.bus.count({ where: { deletedAt: null, status: 'Active' } }),
      prisma.bus.count({ where: { deletedAt: null, status: 'In_Maintenance' } }),
      prisma.bus.count({ where: { deletedAt: null, status: 'Inactive' } }),
    ]);

    // Employee statistics
    const [totalDrivers, activeDrivers, totalEmployees] = await Promise.all([
      prisma.employee.count({ where: { deletedAt: null, isDriver: true } }),
      prisma.employee.count({ where: { deletedAt: null, isDriver: true, status: 'Active' } }),
      prisma.employee.count({ where: { deletedAt: null } }),
    ]);

    // Trip statistics for current period
    const tripStats = await prisma.trip.groupBy({
      by: ['status'],
      where: {
        departureDatetime: { gte: start, lte: end },
      },
      _count: true,
    });

    const tripStatsMap = tripStats.reduce(
      (acc, stat) => {
        acc[stat.status] = stat._count;
        return acc;
      },
      {} as Record<string, number>
    );

    // Trip count for previous period (for comparison)
    const prevTripCount = await prisma.trip.count({
      where: {
        departureDatetime: { gte: prevStart, lte: prevEnd },
        status: 'Completed',
      },
    });

    // Revenue from invoices (current period)
    const invoiceRevenue = await prisma.invoice.aggregate({
      where: {
        invoiceDate: { gte: start, lte: end },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true, paidAmount: true },
    });

    // Revenue from previous period
    const prevInvoiceRevenue = await prisma.invoice.aggregate({
      where: {
        invoiceDate: { gte: prevStart, lte: prevEnd },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true },
    });

    // Expenses from vendor bills (current period)
    const billExpenses = await prisma.vendorBill.aggregate({
      where: {
        billDate: { gte: start, lte: end },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true, paidAmount: true },
    });

    // Maintenance costs (current period)
    const maintenanceCosts = await prisma.maintenanceRecord.aggregate({
      where: {
        maintenanceDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true },
    });

    // Fuel costs (current period)
    const fuelCosts = await prisma.fuelRecord.aggregate({
      where: {
        fuelDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true },
    });

    // Previous period expenses
    const prevBillExpenses = await prisma.vendorBill.aggregate({
      where: {
        billDate: { gte: prevStart, lte: prevEnd },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true },
    });

    const prevMaintenanceCosts = await prisma.maintenanceRecord.aggregate({
      where: {
        maintenanceDate: { gte: prevStart, lte: prevEnd },
      },
      _sum: { totalCost: true },
    });

    const prevFuelCosts = await prisma.fuelRecord.aggregate({
      where: {
        fuelDate: { gte: prevStart, lte: prevEnd },
      },
      _sum: { totalCost: true },
    });

    // Outstanding amounts
    const outstandingReceivables = await prisma.invoice.aggregate({
      where: {
        status: { in: ['Unpaid', 'Partially_Paid'] },
      },
      _sum: { totalAmount: true, paidAmount: true },
    });

    const outstandingPayables = await prisma.vendorBill.aggregate({
      where: {
        status: { in: ['Unpaid', 'Partially_Paid'] },
      },
      _sum: { totalAmount: true, paidAmount: true },
    });

    // Overdue counts
    const now = new Date();
    const [overdueInvoices, overdueBills] = await Promise.all([
      prisma.invoice.count({
        where: {
          status: { in: ['Unpaid', 'Partially_Paid'] },
          dueDate: { lt: now },
        },
      }),
      prisma.vendorBill.count({
        where: {
          status: { in: ['Unpaid', 'Partially_Paid'] },
          dueDate: { lt: now },
        },
      }),
    ]);

    // Active clients and contracts
    const [activeClients, activeContracts] = await Promise.all([
      prisma.client.count({ where: { deletedAt: null, status: 'Active' } }),
      prisma.contract.count({ where: { status: 'Active' } }),
    ]);

    // Calculate totals
    const currentRevenue = toNumber(invoiceRevenue._sum.totalAmount);
    const previousRevenue = toNumber(prevInvoiceRevenue._sum.totalAmount);
    const currentExpenses =
      toNumber(billExpenses._sum.totalAmount) +
      toNumber(maintenanceCosts._sum.totalCost) +
      toNumber(fuelCosts._sum.totalCost);
    const previousExpenses =
      toNumber(prevBillExpenses._sum.totalAmount) +
      toNumber(prevMaintenanceCosts._sum.totalCost) +
      toNumber(prevFuelCosts._sum.totalCost);

    const revenueChange = previousRevenue > 0
      ? ((currentRevenue - previousRevenue) / previousRevenue) * 100
      : 0;
    const expenseChange = previousExpenses > 0
      ? ((currentExpenses - previousExpenses) / previousExpenses) * 100
      : 0;
    const tripChange = prevTripCount > 0
      ? (((tripStatsMap.Completed || 0) - prevTripCount) / prevTripCount) * 100
      : 0;

    return {
      success: true,
      data: {
        period: {
          start: start.toISOString(),
          end: end.toISOString(),
          type: query.period,
        },
        fleet: {
          total: totalBuses,
          active: activeBuses,
          inMaintenance: inMaintenanceBuses,
          inactive: inactiveBuses,
        },
        employees: {
          total: totalEmployees,
          drivers: {
            total: totalDrivers,
            active: activeDrivers,
          },
        },
        trips: {
          total: Object.values(tripStatsMap).reduce((a, b) => a + b, 0),
          scheduled: tripStatsMap.Scheduled || 0,
          inProgress: tripStatsMap.In_Progress || 0,
          completed: tripStatsMap.Completed || 0,
          cancelled: tripStatsMap.Cancelled || 0,
          changePercent: Math.round(tripChange * 100) / 100,
        },
        financial: {
          revenue: {
            current: currentRevenue,
            previous: previousRevenue,
            changePercent: Math.round(revenueChange * 100) / 100,
          },
          expenses: {
            current: currentExpenses,
            previous: previousExpenses,
            breakdown: {
              bills: toNumber(billExpenses._sum.totalAmount),
              maintenance: toNumber(maintenanceCosts._sum.totalCost),
              fuel: toNumber(fuelCosts._sum.totalCost),
            },
            changePercent: Math.round(expenseChange * 100) / 100,
          },
          profit: {
            current: currentRevenue - currentExpenses,
            previous: previousRevenue - previousExpenses,
          },
          outstanding: {
            receivables: toNumber(outstandingReceivables._sum.totalAmount) - toNumber(outstandingReceivables._sum.paidAmount),
            payables: toNumber(outstandingPayables._sum.totalAmount) - toNumber(outstandingPayables._sum.paidAmount),
          },
          overdue: {
            invoices: overdueInvoices,
            bills: overdueBills,
          },
        },
        clients: {
          active: activeClients,
        },
        contracts: {
          active: activeContracts,
        },
      },
    };
  });

  // GET /dashboard/alerts - Critical alerts and warnings
  app.get('/alerts', async () => {
    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const critical: Array<{ type: string; message: string; entityId: number; entityType: string }> = [];
    const warnings: Array<{ type: string; message: string; entityId: number; entityType: string }> = [];
    const info: Array<{ type: string; message: string; entityId: number; entityType: string }> = [];

    // Expired driver licenses (critical)
    const expiredLicenses = await prisma.employee.findMany({
      where: {
        deletedAt: null,
        isDriver: true,
        status: 'Active',
        licenseExpiry: { lt: now },
      },
      select: { id: true, firstName: true, lastName: true, licenseExpiry: true },
    });

    expiredLicenses.forEach((emp) => {
      critical.push({
        type: 'EXPIRED_LICENSE',
        message: `${emp.firstName} ${emp.lastName}'s driver license has expired`,
        entityId: emp.id,
        entityType: 'employee',
      });
    });

    // Expiring driver licenses within 30 days (warning)
    const expiringLicenses = await prisma.employee.findMany({
      where: {
        deletedAt: null,
        isDriver: true,
        status: 'Active',
        licenseExpiry: { gte: now, lte: thirtyDaysFromNow },
      },
      select: { id: true, firstName: true, lastName: true, licenseExpiry: true },
    });

    expiringLicenses.forEach((emp) => {
      const daysLeft = Math.ceil((emp.licenseExpiry!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'EXPIRING_LICENSE',
        message: `${emp.firstName} ${emp.lastName}'s driver license expires in ${daysLeft} days`,
        entityId: emp.id,
        entityType: 'employee',
      });
    });

    // Expired certifications (critical)
    const expiredCerts = await prisma.employeeCertification.findMany({
      where: {
        expiryDate: { lt: now },
        employee: { deletedAt: null, status: 'Active' },
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    expiredCerts.forEach((cert) => {
      critical.push({
        type: 'EXPIRED_CERTIFICATION',
        message: `${cert.employee.firstName} ${cert.employee.lastName}'s ${cert.certificationName} has expired`,
        entityId: cert.employee.id,
        entityType: 'employee',
      });
    });

    // Expiring certifications within 30 days (warning)
    const expiringCerts = await prisma.employeeCertification.findMany({
      where: {
        expiryDate: { gte: now, lte: thirtyDaysFromNow },
        employee: { deletedAt: null, status: 'Active' },
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    expiringCerts.forEach((cert) => {
      const daysLeft = Math.ceil((cert.expiryDate!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'EXPIRING_CERTIFICATION',
        message: `${cert.employee.firstName} ${cert.employee.lastName}'s ${cert.certificationName} expires in ${daysLeft} days`,
        entityId: cert.employee.id,
        entityType: 'employee',
      });
    });

    // Expired bus insurance (critical)
    const expiredInsurance = await prisma.bus.findMany({
      where: {
        deletedAt: null,
        status: { not: 'Inactive' },
        insuranceExpiry: { lt: now },
      },
      select: { id: true, plateNumber: true, insuranceExpiry: true },
    });

    expiredInsurance.forEach((bus) => {
      critical.push({
        type: 'EXPIRED_INSURANCE',
        message: `Bus ${bus.plateNumber} insurance has expired`,
        entityId: bus.id,
        entityType: 'bus',
      });
    });

    // Expiring bus insurance within 30 days (warning)
    const expiringInsurance = await prisma.bus.findMany({
      where: {
        deletedAt: null,
        status: { not: 'Inactive' },
        insuranceExpiry: { gte: now, lte: thirtyDaysFromNow },
      },
      select: { id: true, plateNumber: true, insuranceExpiry: true },
    });

    expiringInsurance.forEach((bus) => {
      const daysLeft = Math.ceil((bus.insuranceExpiry!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'EXPIRING_INSURANCE',
        message: `Bus ${bus.plateNumber} insurance expires in ${daysLeft} days`,
        entityId: bus.id,
        entityType: 'bus',
      });
    });

    // Expired road tax (critical)
    const expiredRoadTax = await prisma.bus.findMany({
      where: {
        deletedAt: null,
        status: { not: 'Inactive' },
        roadTaxExpiry: { lt: now },
      },
      select: { id: true, plateNumber: true, roadTaxExpiry: true },
    });

    expiredRoadTax.forEach((bus) => {
      critical.push({
        type: 'EXPIRED_ROAD_TAX',
        message: `Bus ${bus.plateNumber} road tax has expired`,
        entityId: bus.id,
        entityType: 'bus',
      });
    });

    // Expiring road tax within 30 days (warning)
    const expiringRoadTax = await prisma.bus.findMany({
      where: {
        deletedAt: null,
        status: { not: 'Inactive' },
        roadTaxExpiry: { gte: now, lte: thirtyDaysFromNow },
      },
      select: { id: true, plateNumber: true, roadTaxExpiry: true },
    });

    expiringRoadTax.forEach((bus) => {
      const daysLeft = Math.ceil((bus.roadTaxExpiry!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'EXPIRING_ROAD_TAX',
        message: `Bus ${bus.plateNumber} road tax expires in ${daysLeft} days`,
        entityId: bus.id,
        entityType: 'bus',
      });
    });

    // Overdue invoices (warning)
    const overdueInvoices = await prisma.invoice.findMany({
      where: {
        status: { in: ['Unpaid', 'Partially_Paid'] },
        dueDate: { lt: now },
      },
      include: {
        client: { select: { name: true } },
      },
      take: 10,
      orderBy: { dueDate: 'asc' },
    });

    overdueInvoices.forEach((inv) => {
      const daysOverdue = Math.ceil((now.getTime() - inv.dueDate.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'OVERDUE_INVOICE',
        message: `Invoice ${inv.invoiceNumber} for ${inv.client.name} is ${daysOverdue} days overdue (€${toNumber(inv.totalAmount) - toNumber(inv.paidAmount)})`,
        entityId: inv.id,
        entityType: 'invoice',
      });
    });

    // Overdue vendor bills (warning)
    const overdueBills = await prisma.vendorBill.findMany({
      where: {
        status: { in: ['Unpaid', 'Partially_Paid'] },
        dueDate: { lt: now },
      },
      include: {
        vendor: { select: { name: true } },
      },
      take: 10,
      orderBy: { dueDate: 'asc' },
    });

    overdueBills.forEach((bill) => {
      const daysOverdue = Math.ceil((now.getTime() - bill.dueDate.getTime()) / (24 * 60 * 60 * 1000));
      warnings.push({
        type: 'OVERDUE_BILL',
        message: `Bill ${bill.billNumber} from ${bill.vendor.name} is ${daysOverdue} days overdue (€${toNumber(bill.totalAmount) - toNumber(bill.paidAmount)})`,
        entityId: bill.id,
        entityType: 'vendorBill',
      });
    });

    // Upcoming maintenance within 7 days (info)
    const upcomingMaintenance = await prisma.maintenanceRecord.findMany({
      where: {
        status: 'Scheduled',
        scheduledDate: { gte: now, lte: sevenDaysFromNow },
      },
      include: {
        bus: { select: { id: true, plateNumber: true } },
      },
      take: 10,
      orderBy: { scheduledDate: 'asc' },
    });

    upcomingMaintenance.forEach((maint) => {
      const daysUntil = Math.ceil((maint.scheduledDate!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      info.push({
        type: 'UPCOMING_MAINTENANCE',
        message: `Bus ${maint.bus.plateNumber} has ${maint.maintenanceType} scheduled in ${daysUntil} days`,
        entityId: maint.id,
        entityType: 'maintenance',
      });
    });

    // Buses needing maintenance by mileage (warning)
    const busesNeedingMaintenance = await prisma.bus.findMany({
      where: {
        deletedAt: null,
        status: 'Active',
        nextMaintenanceMileage: { not: null },
      },
      select: {
        id: true,
        plateNumber: true,
        currentMileage: true,
        nextMaintenanceMileage: true,
      },
    });

    busesNeedingMaintenance.forEach((bus) => {
      if (bus.nextMaintenanceMileage && bus.currentMileage) {
        const mileageUntil = bus.nextMaintenanceMileage - bus.currentMileage;
        if (mileageUntil <= 0) {
          warnings.push({
            type: 'MAINTENANCE_OVERDUE_MILEAGE',
            message: `Bus ${bus.plateNumber} is ${Math.abs(mileageUntil)} km overdue for maintenance`,
            entityId: bus.id,
            entityType: 'bus',
          });
        } else if (mileageUntil <= 500) {
          info.push({
            type: 'MAINTENANCE_DUE_SOON',
            message: `Bus ${bus.plateNumber} needs maintenance in ${mileageUntil} km`,
            entityId: bus.id,
            entityType: 'bus',
          });
        }
      }
    });

    // Expiring contracts within 30 days (info)
    const expiringContracts = await prisma.contract.findMany({
      where: {
        status: 'Active',
        endDate: { gte: now, lte: thirtyDaysFromNow },
      },
      include: {
        client: { select: { name: true } },
      },
      take: 10,
      orderBy: { endDate: 'asc' },
    });

    expiringContracts.forEach((contract) => {
      const daysLeft = Math.ceil((contract.endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      info.push({
        type: 'EXPIRING_CONTRACT',
        message: `Contract ${contract.contractNumber} with ${contract.client.name} expires in ${daysLeft} days`,
        entityId: contract.id,
        entityType: 'contract',
      });
    });

    return {
      success: true,
      data: {
        critical,
        warnings,
        info,
        summary: {
          criticalCount: critical.length,
          warningCount: warnings.length,
          infoCount: info.length,
        },
      },
    };
  });

  // GET /dashboard/upcoming-trips - Trips in the next 7 days
  app.get('/upcoming-trips', async (request) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(50).optional().default(10) }).parse(request.query);

    const now = new Date();
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const trips = await prisma.trip.findMany({
      where: {
        departureDatetime: { gte: now, lte: sevenDaysFromNow },
        status: 'Scheduled',
      },
      include: {
        bus: { select: { id: true, plateNumber: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
        client: { select: { id: true, name: true } },
        route: { select: { id: true, routeName: true, startLocation: true, endLocation: true } },
      },
      orderBy: { departureDatetime: 'asc' },
      take: limit,
    });

    return {
      success: true,
      data: trips.map((trip) => ({
        id: trip.id,
        departureDatetime: trip.departureDatetime,
        arrivalDatetime: trip.arrivalDatetime,
        bus: trip.bus,
        driver: trip.driver ? { ...trip.driver, fullName: `${trip.driver.firstName} ${trip.driver.lastName}` } : null,
        client: trip.client,
        route: trip.route,
        passengerCount: trip.passengerCount,
        tripPrice: trip.tripPrice,
        isRoundTrip: trip.isRoundTrip,
      })),
    };
  });

  // GET /dashboard/recent-activity - Recent system activity
  app.get('/recent-activity', async (request) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(50).optional().default(20) }).parse(request.query);

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Get recent trips
    const recentTrips = await prisma.trip.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      select: {
        id: true,
        createdAt: true,
        status: true,
        client: { select: { name: true } },
        route: { select: { routeName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    // Get recent invoices
    const recentInvoices = await prisma.invoice.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      select: {
        id: true,
        invoiceNumber: true,
        createdAt: true,
        totalAmount: true,
        client: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    // Get recent payments received
    const recentPayments = await prisma.invoicePayment.findMany({
      where: { paymentDate: { gte: sevenDaysAgo } },
      select: {
        id: true,
        paymentDate: true,
        amount: true,
        invoice: {
          select: {
            invoiceNumber: true,
            client: { select: { name: true } },
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
      take: limit,
    });

    // Get recent maintenance
    const recentMaintenance = await prisma.maintenanceRecord.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      select: {
        id: true,
        createdAt: true,
        maintenanceType: true,
        status: true,
        bus: { select: { plateNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    // Combine and sort all activities
    const activities = [
      ...recentTrips.map((t) => ({
        type: 'trip' as const,
        id: t.id,
        timestamp: t.createdAt,
        description: `New trip for ${t.client.name} on ${t.route?.routeName || 'custom route'}`,
        status: t.status,
      })),
      ...recentInvoices.map((i) => ({
        type: 'invoice' as const,
        id: i.id,
        timestamp: i.createdAt,
        description: `Invoice ${i.invoiceNumber} created for ${i.client.name} (€${toNumber(i.totalAmount)})`,
        status: null,
      })),
      ...recentPayments.map((p) => ({
        type: 'payment' as const,
        id: p.id,
        timestamp: p.paymentDate,
        description: `Payment of €${toNumber(p.amount)} received for ${p.invoice.invoiceNumber} from ${p.invoice.client.name}`,
        status: null,
      })),
      ...recentMaintenance.map((m) => ({
        type: 'maintenance' as const,
        id: m.id,
        timestamp: m.createdAt,
        description: `${m.maintenanceType} ${m.status.toLowerCase()} for bus ${m.bus.plateNumber}`,
        status: m.status,
      })),
    ]
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, limit);

    return {
      success: true,
      data: activities,
    };
  });

  // GET /dashboard/reports/revenue - Revenue report
  app.get('/reports/revenue', async (request) => {
    const query = reportQuerySchema.parse(request.query);
    const { start, end } = getDateRange(query.period, query.startDate, query.endDate);

    // Revenue by client
    const revenueByClient = await prisma.invoice.groupBy({
      by: ['clientId'],
      where: {
        invoiceDate: { gte: start, lte: end },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true, paidAmount: true },
      _count: true,
    });

    // Get client names
    const clientIds = revenueByClient.map((r) => r.clientId);
    const clients = await prisma.client.findMany({
      where: { id: { in: clientIds } },
      select: { id: true, name: true },
    });
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));

    // Revenue over time
    const invoices = await prisma.invoice.findMany({
      where: {
        invoiceDate: { gte: start, lte: end },
        status: { not: 'Cancelled' },
      },
      select: {
        invoiceDate: true,
        totalAmount: true,
        paidAmount: true,
      },
      orderBy: { invoiceDate: 'asc' },
    });

    // Group by date based on groupBy parameter
    const revenueOverTime: Record<string, { total: number; paid: number; count: number }> = {};
    invoices.forEach((inv) => {
      let key: string;
      const date = inv.invoiceDate;
      switch (query.groupBy) {
        case 'week':
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          key = weekStart.toISOString().split('T')[0];
          break;
        case 'month':
          key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          break;
        default:
          key = date.toISOString().split('T')[0];
      }
      if (!revenueOverTime[key]) {
        revenueOverTime[key] = { total: 0, paid: 0, count: 0 };
      }
      revenueOverTime[key].total += toNumber(inv.totalAmount);
      revenueOverTime[key].paid += toNumber(inv.paidAmount);
      revenueOverTime[key].count++;
    });

    // Calculate totals
    const totalRevenue = invoices.reduce((sum, inv) => sum + toNumber(inv.totalAmount), 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + toNumber(inv.paidAmount), 0);

    return {
      success: true,
      data: {
        period: { start: start.toISOString(), end: end.toISOString() },
        summary: {
          totalRevenue,
          totalPaid,
          outstanding: totalRevenue - totalPaid,
          invoiceCount: invoices.length,
        },
        byClient: revenueByClient
          .map((r) => ({
            clientId: r.clientId,
            clientName: clientMap.get(r.clientId) || 'Unknown',
            totalRevenue: toNumber(r._sum.totalAmount),
            totalPaid: toNumber(r._sum.paidAmount),
            invoiceCount: r._count,
          }))
          .sort((a, b) => b.totalRevenue - a.totalRevenue),
        overTime: Object.entries(revenueOverTime)
          .map(([date, data]) => ({ date, ...data }))
          .sort((a, b) => a.date.localeCompare(b.date)),
      },
    };
  });

  // GET /dashboard/reports/expenses - Expense report
  app.get('/reports/expenses', async (request) => {
    const query = reportQuerySchema.parse(request.query);
    const { start, end } = getDateRange(query.period, query.startDate, query.endDate);

    // Vendor bills
    const billsByVendor = await prisma.vendorBill.groupBy({
      by: ['vendorId'],
      where: {
        billDate: { gte: start, lte: end },
        status: { not: 'Cancelled' },
      },
      _sum: { totalAmount: true, paidAmount: true },
      _count: true,
    });

    const vendorIds = billsByVendor.map((b) => b.vendorId);
    const vendors = await prisma.vendor.findMany({
      where: { id: { in: vendorIds } },
      select: { id: true, name: true },
    });
    const vendorMap = new Map(vendors.map((v) => [v.id, v.name]));

    // Maintenance costs by type
    const maintenanceByType = await prisma.maintenanceRecord.groupBy({
      by: ['maintenanceType'],
      where: {
        maintenanceDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true },
      _count: true,
    });

    // Fuel costs by bus
    const fuelByBus = await prisma.fuelRecord.groupBy({
      by: ['busId'],
      where: {
        fuelDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true, quantity: true },
      _count: true,
    });

    const busIds = fuelByBus.map((f) => f.busId);
    const buses = await prisma.bus.findMany({
      where: { id: { in: busIds } },
      select: { id: true, plateNumber: true },
    });
    const busMap = new Map(buses.map((b) => [b.id, b.plateNumber]));

    // Calculate totals
    const totalBills = billsByVendor.reduce((sum, b) => sum + toNumber(b._sum.totalAmount), 0);
    const totalMaintenance = maintenanceByType.reduce((sum, m) => sum + toNumber(m._sum.totalCost), 0);
    const totalFuel = fuelByBus.reduce((sum, f) => sum + toNumber(f._sum.totalCost), 0);

    return {
      success: true,
      data: {
        period: { start: start.toISOString(), end: end.toISOString() },
        summary: {
          totalExpenses: totalBills + totalMaintenance + totalFuel,
          breakdown: {
            vendorBills: totalBills,
            maintenance: totalMaintenance,
            fuel: totalFuel,
          },
        },
        vendorBills: billsByVendor
          .map((b) => ({
            vendorId: b.vendorId,
            vendorName: vendorMap.get(b.vendorId) || 'Unknown',
            totalAmount: toNumber(b._sum.totalAmount),
            totalPaid: toNumber(b._sum.paidAmount),
            billCount: b._count,
          }))
          .sort((a, b) => b.totalAmount - a.totalAmount),
        maintenance: maintenanceByType
          .map((m) => ({
            type: m.maintenanceType,
            totalCost: toNumber(m._sum.totalCost),
            count: m._count,
          }))
          .sort((a, b) => b.totalCost - a.totalCost),
        fuel: fuelByBus
          .map((f) => ({
            busId: f.busId,
            plateNumber: busMap.get(f.busId) || 'Unknown',
            totalCost: toNumber(f._sum.totalCost),
            totalLiters: toNumber(f._sum.quantity),
            fillCount: f._count,
          }))
          .sort((a, b) => b.totalCost - a.totalCost),
      },
    };
  });

  // GET /dashboard/reports/fleet-utilization - Fleet utilization report
  app.get('/reports/fleet-utilization', async (request) => {
    const query = reportQuerySchema.parse(request.query);
    const { start, end } = getDateRange(query.period, query.startDate, query.endDate);

    // Get all active buses
    const buses = await prisma.bus.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        plateNumber: true,
        capacity: true,
        status: true,
      },
    });

    // Get trip counts per bus
    const tripsByBus = await prisma.trip.groupBy({
      by: ['busId'],
      where: {
        departureDatetime: { gte: start, lte: end },
        status: 'Completed',
      },
      _count: true,
      _sum: { passengerCount: true },
    });

    const tripMap = new Map(tripsByBus.map((t) => [t.busId, { trips: t._count, passengers: t._sum.passengerCount || 0 }]));

    // Get revenue per bus (from trips)
    const tripRevenue = await prisma.trip.groupBy({
      by: ['busId'],
      where: {
        departureDatetime: { gte: start, lte: end },
        status: 'Completed',
      },
      _sum: { tripPrice: true },
    });

    const revenueMap = new Map(tripRevenue.map((t) => [t.busId, toNumber(t._sum.tripPrice)]));

    // Get maintenance costs per bus
    const maintenanceCosts = await prisma.maintenanceRecord.groupBy({
      by: ['busId'],
      where: {
        maintenanceDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true },
    });

    const maintenanceMap = new Map(maintenanceCosts.map((m) => [m.busId, toNumber(m._sum.totalCost)]));

    // Get fuel costs per bus
    const fuelCosts = await prisma.fuelRecord.groupBy({
      by: ['busId'],
      where: {
        fuelDate: { gte: start, lte: end },
      },
      _sum: { totalCost: true },
    });

    const fuelMap = new Map(fuelCosts.map((f) => [f.busId, toNumber(f._sum.totalCost)]));

    // Calculate days in period
    const daysInPeriod = Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));

    const fleetUtilization = buses.map((bus) => {
      const tripData = tripMap.get(bus.id) || { trips: 0, passengers: 0 };
      const revenue = revenueMap.get(bus.id) || 0;
      const maintenance = maintenanceMap.get(bus.id) || 0;
      const fuel = fuelMap.get(bus.id) || 0;
      const profit = revenue - maintenance - fuel;
      const utilizationRate = (tripData.trips / daysInPeriod) * 100;

      return {
        busId: bus.id,
        plateNumber: bus.plateNumber,
        capacity: bus.capacity,
        status: bus.status,
        trips: tripData.trips,
        passengers: tripData.passengers,
        averageOccupancy: tripData.trips > 0 && bus.capacity
          ? Math.round((tripData.passengers / (tripData.trips * bus.capacity)) * 100)
          : 0,
        revenue,
        costs: {
          maintenance,
          fuel,
          total: maintenance + fuel,
        },
        profit,
        utilizationRate: Math.round(utilizationRate * 100) / 100,
      };
    });

    // Calculate fleet totals
    const totals = fleetUtilization.reduce(
      (acc, bus) => ({
        trips: acc.trips + bus.trips,
        passengers: acc.passengers + bus.passengers,
        revenue: acc.revenue + bus.revenue,
        maintenance: acc.maintenance + bus.costs.maintenance,
        fuel: acc.fuel + bus.costs.fuel,
        profit: acc.profit + bus.profit,
      }),
      { trips: 0, passengers: 0, revenue: 0, maintenance: 0, fuel: 0, profit: 0 }
    );

    return {
      success: true,
      data: {
        period: { start: start.toISOString(), end: end.toISOString(), days: daysInPeriod },
        summary: {
          totalBuses: buses.length,
          activeBuses: buses.filter((b) => b.status === 'Active').length,
          ...totals,
          averageUtilization: Math.round((totals.trips / (buses.length * daysInPeriod)) * 100 * 100) / 100,
        },
        buses: fleetUtilization.sort((a, b) => b.profit - a.profit),
      },
    };
  });

  // GET /dashboard/reports/driver-performance - Driver performance report
  app.get('/reports/driver-performance', async (request) => {
    const query = reportQuerySchema.parse(request.query);
    const { start, end } = getDateRange(query.period, query.startDate, query.endDate);

    // Get all active drivers
    const drivers = await prisma.employee.findMany({
      where: { deletedAt: null, isDriver: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        status: true,
      },
    });

    // Get trip counts per driver
    const tripsByDriver = await prisma.trip.groupBy({
      by: ['driverId'],
      where: {
        departureDatetime: { gte: start, lte: end },
        status: 'Completed',
        driverId: { not: null },
      },
      _count: true,
      _sum: { passengerCount: true },
    });

    const tripMap = new Map(
      tripsByDriver.map((t) => [t.driverId!, { trips: t._count, passengers: t._sum.passengerCount || 0 }])
    );

    // Get cancelled trips per driver
    const cancelledByDriver = await prisma.trip.groupBy({
      by: ['driverId'],
      where: {
        departureDatetime: { gte: start, lte: end },
        status: 'Cancelled',
        driverId: { not: null },
      },
      _count: true,
    });

    const cancelledMap = new Map(cancelledByDriver.map((c) => [c.driverId!, c._count]));

    // Get revenue per driver
    const revenueByDriver = await prisma.trip.groupBy({
      by: ['driverId'],
      where: {
        departureDatetime: { gte: start, lte: end },
        status: 'Completed',
        driverId: { not: null },
      },
      _sum: { tripPrice: true },
    });

    const revenueMap = new Map(revenueByDriver.map((r) => [r.driverId!, toNumber(r._sum.tripPrice)]));

    const driverPerformance = drivers.map((driver) => {
      const tripData = tripMap.get(driver.id) || { trips: 0, passengers: 0 };
      const cancelled = cancelledMap.get(driver.id) || 0;
      const revenue = revenueMap.get(driver.id) || 0;
      const totalAssigned = tripData.trips + cancelled;
      const completionRate = totalAssigned > 0 ? (tripData.trips / totalAssigned) * 100 : 0;

      return {
        driverId: driver.id,
        name: `${driver.firstName} ${driver.lastName}`,
        status: driver.status,
        completedTrips: tripData.trips,
        cancelledTrips: cancelled,
        totalPassengers: tripData.passengers,
        revenue,
        completionRate: Math.round(completionRate * 100) / 100,
        averagePassengers: tripData.trips > 0 ? Math.round(tripData.passengers / tripData.trips) : 0,
      };
    });

    // Calculate totals
    const totals = driverPerformance.reduce(
      (acc, d) => ({
        completedTrips: acc.completedTrips + d.completedTrips,
        cancelledTrips: acc.cancelledTrips + d.cancelledTrips,
        totalPassengers: acc.totalPassengers + d.totalPassengers,
        revenue: acc.revenue + d.revenue,
      }),
      { completedTrips: 0, cancelledTrips: 0, totalPassengers: 0, revenue: 0 }
    );

    return {
      success: true,
      data: {
        period: { start: start.toISOString(), end: end.toISOString() },
        summary: {
          totalDrivers: drivers.length,
          activeDrivers: drivers.filter((d) => d.status === 'Active').length,
          ...totals,
          overallCompletionRate:
            totals.completedTrips + totals.cancelledTrips > 0
              ? Math.round((totals.completedTrips / (totals.completedTrips + totals.cancelledTrips)) * 100 * 100) / 100
              : 0,
        },
        drivers: driverPerformance.sort((a, b) => b.revenue - a.revenue),
      },
    };
  });
}
