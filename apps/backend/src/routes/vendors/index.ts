import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { VendorBillType, PaymentStatus, PaymentMethod } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const createVendorSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  vatNumber: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  fax: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  country: z.string().optional().default('Cyprus'),
  contactPerson: z.string().optional().nullable(),
  serviceTypes: z.array(z.string()).optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateVendorSchema = createVendorSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  search: z.string().optional(),
  includeDeleted: z.coerce.boolean().optional().default(false),
  sort: z.string().optional().default('-createdAt'),
});

const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.coerce.number().min(0),
  unitPrice: z.coerce.number().min(0),
});

const createBillSchema = z.object({
  billNumber: z.string().min(1, 'Bill number is required'),
  vendorId: z.coerce.number().int(),
  busId: z.coerce.number().int().optional().nullable(),
  maintenanceRecordId: z.coerce.number().int().optional().nullable(),
  billDate: z.string(),
  dueDate: z.string(),
  billType: z.nativeEnum(VendorBillType),
  description: z.string().optional().nullable(),
  vatRate: z.coerce.number().min(0).max(100).optional().default(19),
  documentFile: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
});

const updateBillSchema = z.object({
  billDate: z.string().optional(),
  dueDate: z.string().optional(),
  billType: z.nativeEnum(VendorBillType).optional(),
  description: z.string().optional().nullable(),
  vatRate: z.coerce.number().min(0).max(100).optional(),
  documentFile: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
});

const billQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  vendorId: z.coerce.number().int().optional(),
  billType: z.nativeEnum(VendorBillType).optional(),
  paymentStatus: z.nativeEnum(PaymentStatus).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sort: z.string().optional().default('-billDate'),
});

const paymentSchema = z.object({
  amount: z.coerce.number().positive('Amount must be positive'),
  paymentDate: z.string(),
  paymentMethod: z.nativeEnum(PaymentMethod),
  reference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function vendorRoutes(app: FastifyInstance) {
  // ==========================================================================
  // VENDOR ENDPOINTS
  // ==========================================================================

  // GET /vendors - List all vendors
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, limit, search, includeDeleted, sort } = query;

    const where: any = {};

    if (!includeDeleted) {
      where.deletedAt = null;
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

    const [vendors, total] = await Promise.all([
      prisma.vendor.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              vendorBills: true,
              maintenanceRecords: true,
            },
          },
        },
      }),
      prisma.vendor.count({ where }),
    ]);

    // Get outstanding bill amounts for each vendor
    const vendorsWithStats = await Promise.all(
      vendors.map(async (vendor) => {
        const outstandingBills = await prisma.vendorBill.aggregate({
          where: {
            vendorId: vendor.id,
            paymentStatus: { in: ['Unpaid', 'Partially_Paid', 'Overdue'] },
            deletedAt: null,
          },
          _sum: {
            totalAmount: true,
          },
          _count: true,
        });

        const totalPaid = await prisma.vendorBillPayment.aggregate({
          where: {
            vendorBill: {
              vendorId: vendor.id,
              paymentStatus: { in: ['Unpaid', 'Partially_Paid', 'Overdue'] },
            },
          },
          _sum: { amount: true },
        });

        const outstandingAmount =
          Number(outstandingBills._sum.totalAmount || 0) - Number(totalPaid._sum.amount || 0);

        return {
          id: vendor.id,
          name: vendor.name,
          vatNumber: vendor.vatNumber,
          email: vendor.email,
          phone: vendor.phone,
          city: vendor.city,
          country: vendor.country,
          contactPerson: vendor.contactPerson,
          serviceTypes: vendor.serviceTypes,
          totalBills: vendor._count.vendorBills,
          totalMaintenanceRecords: vendor._count.maintenanceRecords,
          outstandingBills: outstandingBills._count,
          outstandingAmount,
        };
      })
    );

    return {
      success: true,
      data: vendorsWithStats,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /vendors/:id - Get single vendor
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const vendor = await prisma.vendor.findUnique({
      where: { id: parseInt(id) },
      include: {
        _count: {
          select: {
            vendorBills: true,
            maintenanceRecords: true,
          },
        },
      },
    });

    if (!vendor || vendor.deletedAt) {
      throw AppError.notFound('Vendor');
    }

    // Get bill stats
    const billStats = await prisma.vendorBill.groupBy({
      by: ['paymentStatus'],
      where: { vendorId: vendor.id, deletedAt: null },
      _sum: { totalAmount: true },
      _count: true,
    });

    // Get total paid
    const totalPaid = await prisma.vendorBillPayment.aggregate({
      where: { vendorBill: { vendorId: vendor.id } },
      _sum: { amount: true },
    });

    // Get total billed
    const totalBilled = await prisma.vendorBill.aggregate({
      where: { vendorId: vendor.id, deletedAt: null },
      _sum: { totalAmount: true },
    });

    // Get recent bills
    const recentBills = await prisma.vendorBill.findMany({
      where: { vendorId: vendor.id, deletedAt: null },
      orderBy: { billDate: 'desc' },
      take: 5,
      select: {
        id: true,
        billNumber: true,
        billDate: true,
        dueDate: true,
        billType: true,
        totalAmount: true,
        paymentStatus: true,
      },
    });

    return {
      success: true,
      data: {
        ...vendor,
        stats: {
          totalBills: vendor._count.vendorBills,
          totalMaintenanceRecords: vendor._count.maintenanceRecords,
          totalBilled: totalBilled._sum.totalAmount || 0,
          totalPaid: totalPaid._sum.amount || 0,
          outstandingBalance:
            Number(totalBilled._sum.totalAmount || 0) - Number(totalPaid._sum.amount || 0),
          billsByStatus: billStats.reduce(
            (acc, stat) => {
              acc[stat.paymentStatus] = {
                count: stat._count,
                amount: Number(stat._sum.totalAmount || 0),
              };
              return acc;
            },
            {} as Record<string, { count: number; amount: number }>
          ),
        },
        recentBills,
      },
    };
  });

  // POST /vendors - Create new vendor
  app.post('/', async (request) => {
    const data = createVendorSchema.parse(request.body);

    // Check for duplicate VAT number if provided
    if (data.vatNumber) {
      const existingVat = await prisma.vendor.findFirst({
        where: {
          vatNumber: data.vatNumber,
          deletedAt: null,
        },
      });

      if (existingVat) {
        throw AppError.conflict('DUPLICATE_VAT', 'A vendor with this VAT number already exists');
      }
    }

    const vendor = await prisma.vendor.create({
      data: {
        name: data.name,
        vatNumber: data.vatNumber,
        email: data.email,
        phone: data.phone,
        fax: data.fax,
        address: data.address,
        city: data.city,
        postalCode: data.postalCode,
        country: data.country || 'Cyprus',
        contactPerson: data.contactPerson,
        serviceTypes: data.serviceTypes,
        paymentTerms: data.paymentTerms,
        notes: data.notes,
      },
    });

    return {
      success: true,
      data: vendor,
    };
  });

  // PUT /vendors/:id - Update vendor
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const vendorId = parseInt(id);
    const data = updateVendorSchema.parse(request.body);

    const existing = await prisma.vendor.findUnique({
      where: { id: vendorId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Vendor');
    }

    // Check for duplicate VAT number if updating
    if (data.vatNumber && data.vatNumber !== existing.vatNumber) {
      const existingVat = await prisma.vendor.findFirst({
        where: {
          vatNumber: data.vatNumber,
          deletedAt: null,
          id: { not: vendorId },
        },
      });

      if (existingVat) {
        throw AppError.conflict('DUPLICATE_VAT', 'A vendor with this VAT number already exists');
      }
    }

    const vendor = await prisma.vendor.update({
      where: { id: vendorId },
      data,
    });

    return {
      success: true,
      data: vendor,
    };
  });

  // DELETE /vendors/:id - Soft delete vendor
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const vendorId = parseInt(id);

    const existing = await prisma.vendor.findUnique({
      where: { id: vendorId },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Vendor');
    }

    // Check for unpaid bills
    const unpaidBills = await prisma.vendorBill.count({
      where: {
        vendorId,
        paymentStatus: { in: ['Unpaid', 'Partially_Paid', 'Overdue'] },
        deletedAt: null,
      },
    });

    if (unpaidBills > 0) {
      throw AppError.conflict(
        'UNPAID_BILLS',
        `Cannot delete vendor with ${unpaidBills} unpaid bill(s)`
      );
    }

    await prisma.vendor.update({
      where: { id: vendorId },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: { message: 'Vendor deleted successfully' },
    };
  });

  // GET /vendors/:id/bills - Get vendor bills
  app.get('/:id/bills', async (request) => {
    const { id } = request.params as { id: string };
    const query = z
      .object({
        page: z.coerce.number().int().min(1).optional().default(1),
        limit: z.coerce.number().int().min(1).max(100).optional().default(20),
        paymentStatus: z.nativeEnum(PaymentStatus).optional(),
      })
      .parse(request.query);

    const where: any = { vendorId: parseInt(id), deletedAt: null };
    if (query.paymentStatus) {
      where.paymentStatus = query.paymentStatus;
    }

    const [bills, total] = await Promise.all([
      prisma.vendorBill.findMany({
        where,
        orderBy: { billDate: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          billNumber: true,
          billDate: true,
          dueDate: true,
          billType: true,
          totalAmount: true,
          paymentStatus: true,
        },
      }),
      prisma.vendorBill.count({ where }),
    ]);

    return {
      success: true,
      data: bills,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });

  // ==========================================================================
  // VENDOR BILL ENDPOINTS
  // ==========================================================================

  // GET /vendors/bills - List all bills (nested under vendors for consistency)
  app.get('/bills/all', async (request) => {
    const query = billQuerySchema.parse(request.query);
    const { page, limit, vendorId, billType, paymentStatus, startDate, endDate, sort } = query;

    const where: any = { deletedAt: null };

    if (vendorId) {
      where.vendorId = vendorId;
    }

    if (billType) {
      where.billType = billType;
    }

    if (paymentStatus) {
      where.paymentStatus = paymentStatus;
    }

    if (startDate) {
      where.billDate = { ...where.billDate, gte: new Date(startDate) };
    }
    if (endDate) {
      where.billDate = { ...where.billDate, lte: new Date(endDate) };
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [bills, total] = await Promise.all([
      prisma.vendorBill.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          vendor: { select: { id: true, name: true } },
          bus: { select: { id: true, licensePlate: true } },
          _count: {
            select: {
              lineItems: true,
              payments: true,
            },
          },
        },
      }),
      prisma.vendorBill.count({ where }),
    ]);

    // Calculate amounts paid for each bill
    const billsWithPaid = await Promise.all(
      bills.map(async (bill) => {
        const paidTotal = await prisma.vendorBillPayment.aggregate({
          where: { vendorBillId: bill.id },
          _sum: { amount: true },
        });

        return {
          ...bill,
          amountPaid: paidTotal._sum.amount || 0,
          amountDue: Number(bill.totalAmount) - Number(paidTotal._sum.amount || 0),
        };
      })
    );

    return {
      success: true,
      data: billsWithPaid,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /vendors/bills/:billId - Get single bill
  app.get('/bills/:billId', async (request) => {
    const { billId } = request.params as { billId: string };

    const bill = await prisma.vendorBill.findUnique({
      where: { id: parseInt(billId) },
      include: {
        vendor: true,
        bus: { select: { id: true, licensePlate: true, manufacturer: true, model: true } },
        maintenanceRecord: {
          select: {
            id: true,
            maintenanceType: true,
            description: true,
            maintenanceDate: true,
          },
        },
        lineItems: {
          orderBy: { id: 'asc' },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
        },
      },
    });

    if (!bill || bill.deletedAt) {
      throw AppError.notFound('Vendor Bill');
    }

    // Calculate payment summary
    const totalPaid = bill.payments.reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      success: true,
      data: {
        ...bill,
        paymentSummary: {
          totalAmount: Number(bill.totalAmount),
          totalPaid,
          amountDue: Number(bill.totalAmount) - totalPaid,
          paymentsCount: bill.payments.length,
        },
      },
    };
  });

  // POST /vendors/bills - Create new bill
  app.post('/bills', async (request) => {
    const data = createBillSchema.parse(request.body);

    // Verify vendor exists
    const vendor = await prisma.vendor.findUnique({
      where: { id: data.vendorId },
    });

    if (!vendor || vendor.deletedAt) {
      throw AppError.notFound('Vendor');
    }

    // Check for duplicate bill number for this vendor
    const existingBill = await prisma.vendorBill.findFirst({
      where: {
        vendorId: data.vendorId,
        billNumber: data.billNumber,
        deletedAt: null,
      },
    });

    if (existingBill) {
      throw AppError.conflict(
        'DUPLICATE_BILL_NUMBER',
        'A bill with this number already exists for this vendor'
      );
    }

    // Verify bus if provided
    if (data.busId) {
      const bus = await prisma.bus.findUnique({ where: { id: data.busId } });
      if (!bus || bus.deletedAt) {
        throw AppError.notFound('Bus');
      }
    }

    // Calculate line item totals
    const lineItems = data.lineItems.map((item) => ({
      description: item.description,
      quantity: new Decimal(item.quantity),
      unitPrice: new Decimal(item.unitPrice),
      totalPrice: new Decimal(item.quantity * item.unitPrice),
    }));

    // Calculate bill totals
    const subtotal = lineItems.reduce((sum, item) => sum + Number(item.totalPrice), 0);
    const vatAmount = subtotal * (data.vatRate / 100);
    const totalAmount = subtotal + vatAmount;

    const bill = await prisma.vendorBill.create({
      data: {
        billNumber: data.billNumber,
        vendorId: data.vendorId,
        busId: data.busId,
        maintenanceRecordId: data.maintenanceRecordId,
        billDate: new Date(data.billDate),
        dueDate: new Date(data.dueDate),
        billType: data.billType,
        description: data.description,
        subtotal: new Decimal(subtotal),
        vatRate: new Decimal(data.vatRate),
        vatAmount: new Decimal(vatAmount),
        totalAmount: new Decimal(totalAmount),
        documentFile: data.documentFile,
        notes: data.notes,
        lineItems: {
          create: lineItems,
        },
      },
      include: {
        lineItems: true,
        vendor: { select: { id: true, name: true } },
      },
    });

    return {
      success: true,
      data: bill,
    };
  });

  // PUT /vendors/bills/:billId - Update bill
  app.put('/bills/:billId', async (request) => {
    const { billId } = request.params as { billId: string };
    const billIdNum = parseInt(billId);
    const data = updateBillSchema.parse(request.body);

    const existing = await prisma.vendorBill.findUnique({
      where: { id: billIdNum },
      include: { payments: true },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Vendor Bill');
    }

    // Don't allow updates to paid bills
    if (existing.paymentStatus === 'Paid') {
      throw AppError.conflict('BILL_PAID', 'Cannot modify a fully paid bill');
    }

    let updateData: any = {
      billDate: data.billDate ? new Date(data.billDate) : undefined,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      billType: data.billType,
      description: data.description,
      documentFile: data.documentFile,
      notes: data.notes,
    };

    // If line items provided, recalculate totals
    if (data.lineItems) {
      // Delete existing line items
      await prisma.vendorBillLineItem.deleteMany({
        where: { vendorBillId: billIdNum },
      });

      const lineItems = data.lineItems.map((item) => ({
        vendorBillId: billIdNum,
        description: item.description,
        quantity: new Decimal(item.quantity),
        unitPrice: new Decimal(item.unitPrice),
        totalPrice: new Decimal(item.quantity * item.unitPrice),
      }));

      // Create new line items
      await prisma.vendorBillLineItem.createMany({
        data: lineItems,
      });

      const subtotal = lineItems.reduce((sum, item) => sum + Number(item.totalPrice), 0);
      const vatRate = data.vatRate ?? Number(existing.vatRate);
      const vatAmount = subtotal * (vatRate / 100);
      const totalAmount = subtotal + vatAmount;

      updateData = {
        ...updateData,
        subtotal: new Decimal(subtotal),
        vatRate: new Decimal(vatRate),
        vatAmount: new Decimal(vatAmount),
        totalAmount: new Decimal(totalAmount),
      };

      // Update payment status based on existing payments
      const totalPaid = existing.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      if (totalPaid >= totalAmount) {
        updateData.paymentStatus = 'Paid';
      } else if (totalPaid > 0) {
        updateData.paymentStatus = 'Partially_Paid';
      }
    }

    const bill = await prisma.vendorBill.update({
      where: { id: billIdNum },
      data: updateData,
      include: {
        lineItems: true,
        vendor: { select: { id: true, name: true } },
      },
    });

    return {
      success: true,
      data: bill,
    };
  });

  // DELETE /vendors/bills/:billId - Soft delete bill
  app.delete('/bills/:billId', async (request) => {
    const { billId } = request.params as { billId: string };
    const billIdNum = parseInt(billId);

    const existing = await prisma.vendorBill.findUnique({
      where: { id: billIdNum },
      include: { payments: true },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Vendor Bill');
    }

    // Don't allow deletion if there are payments
    if (existing.payments.length > 0) {
      throw AppError.conflict(
        'HAS_PAYMENTS',
        'Cannot delete a bill that has recorded payments'
      );
    }

    await prisma.vendorBill.update({
      where: { id: billIdNum },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: { message: 'Vendor bill deleted successfully' },
    };
  });

  // POST /vendors/bills/:billId/payments - Record payment
  app.post('/bills/:billId/payments', async (request) => {
    const { billId } = request.params as { billId: string };
    const billIdNum = parseInt(billId);
    const data = paymentSchema.parse(request.body);

    const bill = await prisma.vendorBill.findUnique({
      where: { id: billIdNum },
      include: { payments: true },
    });

    if (!bill || bill.deletedAt) {
      throw AppError.notFound('Vendor Bill');
    }

    // Calculate current paid amount
    const currentPaid = bill.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const remaining = Number(bill.totalAmount) - currentPaid;

    if (data.amount > remaining) {
      throw AppError.validation('Payment amount exceeds remaining balance', {
        remaining,
        attemptedPayment: data.amount,
      });
    }

    // Create payment
    const payment = await prisma.vendorBillPayment.create({
      data: {
        vendorBillId: billIdNum,
        amount: new Decimal(data.amount),
        paymentDate: new Date(data.paymentDate),
        paymentMethod: data.paymentMethod,
        reference: data.reference,
        notes: data.notes,
      },
    });

    // Update bill payment status
    const newTotalPaid = currentPaid + data.amount;
    let newStatus: PaymentStatus;

    if (newTotalPaid >= Number(bill.totalAmount)) {
      newStatus = PaymentStatus.Paid;
    } else if (newTotalPaid > 0) {
      newStatus = PaymentStatus.Partially_Paid;
    } else {
      newStatus = PaymentStatus.Unpaid;
    }

    await prisma.vendorBill.update({
      where: { id: billIdNum },
      data: { paymentStatus: newStatus },
    });

    return {
      success: true,
      data: {
        payment,
        billStatus: {
          paymentStatus: newStatus,
          totalAmount: Number(bill.totalAmount),
          totalPaid: newTotalPaid,
          remaining: Number(bill.totalAmount) - newTotalPaid,
        },
      },
    };
  });

  // GET /vendors/bills/:billId/payments - Get bill payments
  app.get('/bills/:billId/payments', async (request) => {
    const { billId } = request.params as { billId: string };

    const payments = await prisma.vendorBillPayment.findMany({
      where: { vendorBillId: parseInt(billId) },
      orderBy: { paymentDate: 'desc' },
    });

    return {
      success: true,
      data: payments,
    };
  });

  // DELETE /vendors/bills/:billId/payments/:paymentId - Delete payment
  app.delete('/bills/:billId/payments/:paymentId', async (request) => {
    const { billId, paymentId } = request.params as { billId: string; paymentId: string };
    const billIdNum = parseInt(billId);
    const paymentIdNum = parseInt(paymentId);

    const payment = await prisma.vendorBillPayment.findUnique({
      where: { id: paymentIdNum },
    });

    if (!payment || payment.vendorBillId !== billIdNum) {
      throw AppError.notFound('Payment');
    }

    // Delete payment
    await prisma.vendorBillPayment.delete({
      where: { id: paymentIdNum },
    });

    // Recalculate bill payment status
    const bill = await prisma.vendorBill.findUnique({
      where: { id: billIdNum },
      include: { payments: true },
    });

    if (bill) {
      const totalPaid = bill.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      let newStatus: PaymentStatus;

      if (totalPaid >= Number(bill.totalAmount)) {
        newStatus = PaymentStatus.Paid;
      } else if (totalPaid > 0) {
        newStatus = PaymentStatus.Partially_Paid;
      } else {
        newStatus = PaymentStatus.Unpaid;
      }

      await prisma.vendorBill.update({
        where: { id: billIdNum },
        data: { paymentStatus: newStatus },
      });
    }

    return {
      success: true,
      data: { message: 'Payment deleted successfully' },
    };
  });
}
