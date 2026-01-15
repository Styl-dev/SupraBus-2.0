import { z } from 'zod';

export const InvoiceType = z.enum(['Auto_Generated', 'Manual', 'Credit_Note']);
export type InvoiceType = z.infer<typeof InvoiceType>;

export const PaymentStatus = z.enum(['Unpaid', 'Partially_Paid', 'Paid', 'Overdue', 'Cancelled']);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

export const PaymentMethod = z.enum(['Cash', 'Bank_Transfer', 'Check', 'Credit_Card', 'Other']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

export const invoiceLineItemSchema = z.object({
  description: z.string().min(1),
  serviceDate: z.string().datetime().optional().nullable(),
  busId: z.number().int().optional().nullable(),
  driverId: z.number().int().optional().nullable(),
  quantity: z.number().min(0),
  unitPrice: z.number().min(0),
  vatRate: z.number().min(0).max(100).optional().nullable(),
});

export const createInvoiceSchema = z.object({
  clientId: z.number().int(),
  contractId: z.number().int().optional().nullable(),
  invoiceDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  invoiceType: InvoiceType.optional().default('Manual'),
  billingPeriodStart: z.string().datetime().optional().nullable(),
  billingPeriodEnd: z.string().datetime().optional().nullable(),
  lineItems: z.array(invoiceLineItemSchema).min(1, 'At least one line item required'),
  vatRate: z.number().min(0).max(100).optional().default(19),
  notes: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable(),
});

export const createPaymentSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
  paymentDate: z.string().datetime(),
  paymentMethod: PaymentMethod,
  reference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type InvoiceLineItemInput = z.infer<typeof invoiceLineItemSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
