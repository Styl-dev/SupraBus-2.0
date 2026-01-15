import { z } from 'zod';

export const ServiceType = z.enum([
  'Mechanic',
  'Fuel_Supplier',
  'Tyre_Shop',
  'Auto_Parts',
  'Cleaning_Supplies',
  'Insurance',
  'Other',
]);
export type ServiceType = z.infer<typeof ServiceType>;

export const createVendorSchema = z.object({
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
  serviceTypes: z.array(ServiceType).optional(),
  paymentTerms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const updateVendorSchema = createVendorSchema.partial();

export type CreateVendorInput = z.infer<typeof createVendorSchema>;
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;
