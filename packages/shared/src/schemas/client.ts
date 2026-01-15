import { z } from 'zod';

export const BillingType = z.enum(['Monthly', 'Per_Trip', 'Mixed']);
export type BillingType = z.infer<typeof BillingType>;

export const createClientSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  vatNumber: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  country: z.string().optional().default('Cyprus'),
  contactPerson: z.string().optional().nullable(),
  billingType: BillingType.optional().default('Per_Trip'),
  defaultPaymentTermsDays: z.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const updateClientSchema = createClientSchema.partial();

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
