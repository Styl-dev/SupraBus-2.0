import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { InvoiceType, PaymentStatus, PaymentMethod } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const lineItemSchema = z.object({
  tripId: z.coerce.number().int().optional().nullable(),
  description: z.string().min(1),
  serviceDate: z.string().optional().nullable(),
  busId: z.coerce.number().int().optional().nullable(),
  driverId: z.coerce.number().int().optional().nullable(),
  quantity: z.coerce.number().min(0).default(1),
  unitPrice: z.coerce.number().min(0),
  vatRate: z.coerce.number().min(0).max(100).optional(),
});

const createInvoiceSchema = z.object({
  clientId: z.coerce.number().int(),
  contractId: z.coerce.number().int().optional().nullable(),
  invoiceDate: z.string(),
  dueDate: z.string(),
  invoiceType: z.nativeEnum(InvoiceType).optional().default(InvoiceType.Manual),
  billingPeriodStart: z.string().optional().nullable(),
  billingPeriodEnd: z.string().optional().nullable(),
  vatRate: z.coerce.number().min(0).max(100).optional().default(19),
  notes: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable(),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
});

const updateInvoiceSchema = z.object({
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  billingPeriodStart: z.string().optional().nullable(),
  billingPeriodEnd: z.string().optional().nullable(),
  vatRate: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
});

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  clientId: z.coerce.number().int().optional(),
  contractId: z.coerce.number().int().optional(),
  invoiceType: z.nativeEnum(InvoiceType).optional(),
  paymentStatus: z.nativeEnum(PaymentStatus).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  search: z.string().optional(),
  sort: z.string().optional().default('-invoiceDate'),
});

const paymentSchema = z.object({
  amount: z.coerce.number().positive('Amount must be positive'),
  paymentDate: z.string(),
  paymentMethod: z.nativeEnum(PaymentMethod),
  reference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

// Generate invoice number (format: INV-YYYY-NNNNN)
async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;

  const lastInvoice = await prisma.invoice.findFirst({
    where: {
      invoiceNumber: { startsWith: prefix },
    },
    orderBy: { invoiceNumber: 'desc' },
  });

  let nextNumber = 1;
  if (lastInvoice) {
    const lastNumber = parseInt(lastInvoice.invoiceNumber.split('-').pop() || '0');
    nextNumber = lastNumber + 1;
  }

  return `${prefix}${nextNumber.toString().padStart(5, '0')}`;
}

export async function invoiceRoutes(app: FastifyInstance) {
  // GET /invoices - List all invoices
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const {
      page,
      limit,
      clientId,
      contractId,
      invoiceType,
      paymentStatus,
      startDate,
      endDate,
      search,
      sort,
    } = query;

    const where: any = { deletedAt: null };

    if (clientId) where.clientId = clientId;
    if (contractId) where.contractId = contractId;
    if (invoiceType) where.invoiceType = invoiceType;
    if (paymentStatus) where.paymentStatus = paymentStatus;

    if (startDate) {
      where.invoiceDate = { ...where.invoiceDate, gte: new Date(startDate) };
    }
    if (endDate) {
      where.invoiceDate = { ...where.invoiceDate, lte: new Date(endDate) };
    }

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { client: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          client: { select: { id: true, name: true } },
          contract: { select: { id: true, contractNumber: true, contractName: true } },
          _count: {
            select: {
              lineItems: true,
              payments: true,
              creditNotes: true,
            },
          },
        },
      }),
      prisma.invoice.count({ where }),
    ]);

    return {
      success: true,
      data: invoices.map((inv) => ({
        ...inv,
        amountDue: Number(inv.totalAmount) - Number(inv.amountPaid),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /invoices/summary - Get invoice summary/stats
  app.get('/summary', async (request) => {
    const query = z
      .object({
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
      .parse(request.query);

    const where: any = { deletedAt: null };

    if (query.startDate) {
      where.invoiceDate = { ...where.invoiceDate, gte: new Date(query.startDate) };
    }
    if (query.endDate) {
      where.invoiceDate = { ...where.invoiceDate, lte: new Date(query.endDate) };
    }

    const [byStatus, totals, overdue] = await Promise.all([
      prisma.invoice.groupBy({
        by: ['paymentStatus'],
        where,
        _sum: { totalAmount: true, amountPaid: true },
        _count: true,
      }),
      prisma.invoice.aggregate({
        where,
        _sum: { totalAmount: true, amountPaid: true, vatAmount: true },
        _count: true,
      }),
      prisma.invoice.aggregate({
        where: {
          ...where,
          dueDate: { lt: new Date() },
          paymentStatus: { in: ['Unpaid', 'Partially_Paid'] },
        },
        _sum: { totalAmount: true, amountPaid: true },
        _count: true,
      }),
    ]);

    return {
      success: true,
      data: {
        totalInvoices: totals._count,
        totalInvoiced: totals._sum.totalAmount || 0,
        totalPaid: totals._sum.amountPaid || 0,
        totalVat: totals._sum.vatAmount || 0,
        outstanding:
          Number(totals._sum.totalAmount || 0) - Number(totals._sum.amountPaid || 0),
        overdue: {
          count: overdue._count,
          amount:
            Number(overdue._sum.totalAmount || 0) - Number(overdue._sum.amountPaid || 0),
        },
        byStatus: byStatus.reduce(
          (acc, stat) => {
            acc[stat.paymentStatus] = {
              count: stat._count,
              total: Number(stat._sum.totalAmount || 0),
              paid: Number(stat._sum.amountPaid || 0),
            };
            return acc;
          },
          {} as Record<string, { count: number; total: number; paid: number }>
        ),
      },
    };
  });

  // GET /invoices/:id - Get single invoice
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const invoice = await prisma.invoice.findUnique({
      where: { id: parseInt(id) },
      include: {
        client: true,
        contract: {
          select: {
            id: true,
            contractNumber: true,
            contractName: true,
            status: true,
          },
        },
        relatedInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
          },
        },
        creditNotes: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            invoiceDate: true,
          },
        },
        lineItems: {
          include: {
            trip: {
              select: {
                id: true,
                departureDatetime: true,
                startLocation: true,
                endLocation: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
        },
      },
    });

    if (!invoice || invoice.deletedAt) {
      throw AppError.notFound('Invoice');
    }

    return {
      success: true,
      data: {
        ...invoice,
        paymentSummary: {
          totalAmount: Number(invoice.totalAmount),
          totalPaid: Number(invoice.amountPaid),
          amountDue: Number(invoice.totalAmount) - Number(invoice.amountPaid),
          paymentsCount: invoice.payments.length,
        },
      },
    };
  });

  // POST /invoices - Create new invoice
  app.post('/', async (request) => {
    const data = createInvoiceSchema.parse(request.body);

    // Verify client exists
    const client = await prisma.client.findUnique({
      where: { id: data.clientId },
    });

    if (!client || client.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Validate dates
    const invoiceDate = new Date(data.invoiceDate);
    const dueDate = new Date(data.dueDate);

    if (dueDate < invoiceDate) {
      throw AppError.validation('Due date cannot be before invoice date');
    }

    // Generate invoice number
    const invoiceNumber = await generateInvoiceNumber();

    // Calculate line item totals
    const defaultVatRate = data.vatRate || 19;
    const lineItems = data.lineItems.map((item) => {
      const itemVatRate = item.vatRate ?? defaultVatRate;
      const totalPrice = item.quantity * item.unitPrice;
      return {
        tripId: item.tripId,
        description: item.description,
        serviceDate: item.serviceDate ? new Date(item.serviceDate) : null,
        busId: item.busId,
        driverId: item.driverId,
        quantity: new Decimal(item.quantity),
        unitPrice: new Decimal(item.unitPrice),
        vatRate: new Decimal(itemVatRate),
        totalPrice: new Decimal(totalPrice),
      };
    });

    // Calculate invoice totals
    const subtotal = lineItems.reduce((sum, item) => sum + Number(item.totalPrice), 0);
    const vatAmount = subtotal * (defaultVatRate / 100);
    const totalAmount = subtotal + vatAmount;

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        clientId: data.clientId,
        contractId: data.contractId,
        invoiceDate,
        dueDate,
        invoiceType: data.invoiceType,
        billingPeriodStart: data.billingPeriodStart
          ? new Date(data.billingPeriodStart)
          : null,
        billingPeriodEnd: data.billingPeriodEnd ? new Date(data.billingPeriodEnd) : null,
        subtotal: new Decimal(subtotal),
        vatRate: new Decimal(defaultVatRate),
        vatAmount: new Decimal(vatAmount),
        totalAmount: new Decimal(totalAmount),
        notes: data.notes,
        internalNotes: data.internalNotes,
        lineItems: {
          create: lineItems,
        },
      },
      include: {
        client: { select: { id: true, name: true } },
        lineItems: true,
      },
    });

    return {
      success: true,
      data: invoice,
    };
  });

  // PUT /invoices/:id - Update invoice
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const invoiceId = parseInt(id);
    const data = updateInvoiceSchema.parse(request.body);

    const existing = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Invoice');
    }

    // Don't allow updates to paid invoices
    if (existing.paymentStatus === 'Paid') {
      throw AppError.conflict('INVOICE_PAID', 'Cannot modify a fully paid invoice');
    }

    // Don't allow updates to credit notes
    if (existing.invoiceType === 'Credit_Note') {
      throw AppError.conflict('CREDIT_NOTE', 'Cannot modify a credit note');
    }

    let updateData: any = {
      invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : undefined,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      billingPeriodStart: data.billingPeriodStart !== undefined
        ? data.billingPeriodStart
          ? new Date(data.billingPeriodStart)
          : null
        : undefined,
      billingPeriodEnd: data.billingPeriodEnd !== undefined
        ? data.billingPeriodEnd
          ? new Date(data.billingPeriodEnd)
          : null
        : undefined,
      notes: data.notes,
      internalNotes: data.internalNotes,
    };

    // If line items provided, recalculate totals
    if (data.lineItems) {
      // Delete existing line items
      await prisma.invoiceLineItem.deleteMany({
        where: { invoiceId },
      });

      const vatRate = data.vatRate ?? Number(existing.vatRate);
      const lineItems = data.lineItems.map((item) => ({
        invoiceId,
        tripId: item.tripId,
        description: item.description,
        serviceDate: item.serviceDate ? new Date(item.serviceDate) : null,
        busId: item.busId,
        driverId: item.driverId,
        quantity: new Decimal(item.quantity),
        unitPrice: new Decimal(item.unitPrice),
        vatRate: new Decimal(item.vatRate ?? vatRate),
        totalPrice: new Decimal(item.quantity * item.unitPrice),
      }));

      // Create new line items
      await prisma.invoiceLineItem.createMany({
        data: lineItems,
      });

      const subtotal = lineItems.reduce((sum, item) => sum + Number(item.totalPrice), 0);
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
        updateData.amountPaid = new Decimal(totalAmount);
      } else if (totalPaid > 0) {
        updateData.paymentStatus = 'Partially_Paid';
      }
    }

    const invoice = await prisma.invoice.update({
      where: { id: invoiceId },
      data: updateData,
      include: {
        client: { select: { id: true, name: true } },
        lineItems: true,
      },
    });

    return {
      success: true,
      data: invoice,
    };
  });

  // DELETE /invoices/:id - Soft delete invoice
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const invoiceId = parseInt(id);

    const existing = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true, creditNotes: true },
    });

    if (!existing || existing.deletedAt) {
      throw AppError.notFound('Invoice');
    }

    // Don't allow deletion if there are payments
    if (existing.payments.length > 0) {
      throw AppError.conflict(
        'HAS_PAYMENTS',
        'Cannot delete an invoice that has recorded payments'
      );
    }

    // Don't allow deletion if there are credit notes
    if (existing.creditNotes.length > 0) {
      throw AppError.conflict(
        'HAS_CREDIT_NOTES',
        'Cannot delete an invoice that has associated credit notes'
      );
    }

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { deletedAt: new Date() },
    });

    return {
      success: true,
      data: { message: 'Invoice deleted successfully' },
    };
  });

  // POST /invoices/:id/payments - Record payment
  app.post('/:id/payments', async (request) => {
    const { id } = request.params as { id: string };
    const invoiceId = parseInt(id);
    const data = paymentSchema.parse(request.body);

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });

    if (!invoice || invoice.deletedAt) {
      throw AppError.notFound('Invoice');
    }

    // Calculate current paid amount
    const currentPaid = Number(invoice.amountPaid);
    const remaining = Number(invoice.totalAmount) - currentPaid;

    if (data.amount > remaining + 0.01) {
      // Allow small rounding difference
      throw AppError.validation('Payment amount exceeds remaining balance', {
        remaining,
        attemptedPayment: data.amount,
      });
    }

    // Create payment
    const payment = await prisma.invoicePayment.create({
      data: {
        invoiceId,
        amount: new Decimal(data.amount),
        paymentDate: new Date(data.paymentDate),
        paymentMethod: data.paymentMethod,
        reference: data.reference,
        notes: data.notes,
      },
    });

    // Update invoice payment status
    const newTotalPaid = currentPaid + data.amount;
    let newStatus: PaymentStatus;

    if (newTotalPaid >= Number(invoice.totalAmount)) {
      newStatus = PaymentStatus.Paid;
    } else if (newTotalPaid > 0) {
      newStatus = PaymentStatus.Partially_Paid;
    } else {
      newStatus = PaymentStatus.Unpaid;
    }

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        paymentStatus: newStatus,
        amountPaid: new Decimal(Math.min(newTotalPaid, Number(invoice.totalAmount))),
      },
    });

    return {
      success: true,
      data: {
        payment,
        invoiceStatus: {
          paymentStatus: newStatus,
          totalAmount: Number(invoice.totalAmount),
          totalPaid: newTotalPaid,
          remaining: Math.max(0, Number(invoice.totalAmount) - newTotalPaid),
        },
      },
    };
  });

  // GET /invoices/:id/payments - Get invoice payments
  app.get('/:id/payments', async (request) => {
    const { id } = request.params as { id: string };

    const payments = await prisma.invoicePayment.findMany({
      where: { invoiceId: parseInt(id) },
      orderBy: { paymentDate: 'desc' },
    });

    return {
      success: true,
      data: payments,
    };
  });

  // DELETE /invoices/:id/payments/:paymentId - Delete payment
  app.delete('/:id/payments/:paymentId', async (request) => {
    const { id, paymentId } = request.params as { id: string; paymentId: string };
    const invoiceId = parseInt(id);
    const paymentIdNum = parseInt(paymentId);

    const payment = await prisma.invoicePayment.findUnique({
      where: { id: paymentIdNum },
    });

    if (!payment || payment.invoiceId !== invoiceId) {
      throw AppError.notFound('Payment');
    }

    // Delete payment
    await prisma.invoicePayment.delete({
      where: { id: paymentIdNum },
    });

    // Recalculate invoice payment status
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });

    if (invoice) {
      const totalPaid = invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      let newStatus: PaymentStatus;

      if (totalPaid >= Number(invoice.totalAmount)) {
        newStatus = PaymentStatus.Paid;
      } else if (totalPaid > 0) {
        newStatus = PaymentStatus.Partially_Paid;
      } else {
        newStatus = PaymentStatus.Unpaid;
      }

      // Check if overdue
      if (newStatus !== 'Paid' && invoice.dueDate < new Date()) {
        newStatus = PaymentStatus.Overdue;
      }

      await prisma.invoice.update({
        where: { id: invoiceId },
        data: {
          paymentStatus: newStatus,
          amountPaid: new Decimal(totalPaid),
        },
      });
    }

    return {
      success: true,
      data: { message: 'Payment deleted successfully' },
    };
  });

  // POST /invoices/:id/credit-note - Create credit note for invoice
  app.post('/:id/credit-note', async (request) => {
    const { id } = request.params as { id: string };
    const invoiceId = parseInt(id);
    const body = z
      .object({
        amount: z.coerce.number().positive(),
        reason: z.string().min(1, 'Reason is required'),
      })
      .parse(request.body);

    const originalInvoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { creditNotes: true },
    });

    if (!originalInvoice || originalInvoice.deletedAt) {
      throw AppError.notFound('Invoice');
    }

    // Calculate existing credit notes total
    const existingCredits = originalInvoice.creditNotes.reduce(
      (sum, cn) => sum + Number(cn.totalAmount),
      0
    );

    // Check amount doesn't exceed remaining
    const maxCreditAmount = Number(originalInvoice.totalAmount) - existingCredits;
    if (body.amount > maxCreditAmount) {
      throw AppError.validation('Credit note amount exceeds remaining invoice amount', {
        maxAmount: maxCreditAmount,
      });
    }

    // Generate credit note number
    const year = new Date().getFullYear();
    const prefix = `CN-${year}-`;
    const lastCreditNote = await prisma.invoice.findFirst({
      where: {
        invoiceNumber: { startsWith: prefix },
        invoiceType: 'Credit_Note',
      },
      orderBy: { invoiceNumber: 'desc' },
    });

    let nextNumber = 1;
    if (lastCreditNote) {
      const lastNumber = parseInt(lastCreditNote.invoiceNumber.split('-').pop() || '0');
      nextNumber = lastNumber + 1;
    }
    const creditNoteNumber = `${prefix}${nextNumber.toString().padStart(5, '0')}`;

    // Calculate amounts
    const vatRate = Number(originalInvoice.vatRate);
    const subtotal = body.amount / (1 + vatRate / 100);
    const vatAmount = body.amount - subtotal;

    const creditNote = await prisma.invoice.create({
      data: {
        invoiceNumber: creditNoteNumber,
        clientId: originalInvoice.clientId,
        contractId: originalInvoice.contractId,
        invoiceDate: new Date(),
        dueDate: new Date(),
        invoiceType: 'Credit_Note',
        relatedInvoiceId: invoiceId,
        subtotal: new Decimal(-subtotal),
        vatRate: new Decimal(vatRate),
        vatAmount: new Decimal(-vatAmount),
        totalAmount: new Decimal(-body.amount),
        amountPaid: new Decimal(-body.amount),
        paymentStatus: 'Paid',
        notes: `Credit note for invoice ${originalInvoice.invoiceNumber}: ${body.reason}`,
        lineItems: {
          create: {
            description: `Credit: ${body.reason}`,
            quantity: new Decimal(1),
            unitPrice: new Decimal(-subtotal),
            vatRate: new Decimal(vatRate),
            totalPrice: new Decimal(-subtotal),
          },
        },
      },
      include: {
        client: { select: { id: true, name: true } },
      },
    });

    return {
      success: true,
      data: creditNote,
    };
  });

  // POST /invoices/generate-from-trips - Generate invoice from unbilled trips
  app.post('/generate-from-trips', async (request) => {
    const body = z
      .object({
        clientId: z.coerce.number().int(),
        contractId: z.coerce.number().int().optional(),
        tripIds: z.array(z.coerce.number().int()).min(1),
        dueDate: z.string(),
        notes: z.string().optional(),
      })
      .parse(request.body);

    // Verify client
    const client = await prisma.client.findUnique({
      where: { id: body.clientId },
    });

    if (!client || client.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Get trips
    const trips = await prisma.trip.findMany({
      where: {
        id: { in: body.tripIds },
        clientId: body.clientId,
        status: 'Completed',
      },
      include: {
        invoiceLineItems: true,
        bus: { select: { licensePlate: true } },
        driver: { select: { firstName: true, lastName: true } },
      },
    });

    // Check all trips exist and belong to client
    if (trips.length !== body.tripIds.length) {
      throw AppError.validation('Some trips not found or do not belong to this client');
    }

    // Check no trips are already invoiced
    const alreadyInvoiced = trips.filter((t) => t.invoiceLineItems.length > 0);
    if (alreadyInvoiced.length > 0) {
      throw AppError.conflict(
        'TRIPS_ALREADY_INVOICED',
        `${alreadyInvoiced.length} trip(s) have already been invoiced`
      );
    }

    // Generate invoice number
    const invoiceNumber = await generateInvoiceNumber();

    // Create line items from trips
    const lineItems = trips.map((trip) => ({
      tripId: trip.id,
      description: `Trip: ${trip.startLocation} → ${trip.endLocation} (${trip.bus.licensePlate})`,
      serviceDate: trip.departureDatetime,
      quantity: new Decimal(1),
      unitPrice: trip.tripPrice || new Decimal(0),
      vatRate: new Decimal(19),
      totalPrice: trip.tripPrice || new Decimal(0),
    }));

    const subtotal = lineItems.reduce((sum, item) => sum + Number(item.totalPrice), 0);
    const vatAmount = subtotal * 0.19;
    const totalAmount = subtotal + vatAmount;

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        clientId: body.clientId,
        contractId: body.contractId,
        invoiceDate: new Date(),
        dueDate: new Date(body.dueDate),
        invoiceType: 'Auto_Generated',
        subtotal: new Decimal(subtotal),
        vatRate: new Decimal(19),
        vatAmount: new Decimal(vatAmount),
        totalAmount: new Decimal(totalAmount),
        notes: body.notes,
        lineItems: {
          create: lineItems,
        },
      },
      include: {
        client: { select: { id: true, name: true } },
        lineItems: true,
      },
    });

    return {
      success: true,
      data: invoice,
    };
  });
}
