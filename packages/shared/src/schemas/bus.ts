import { z } from 'zod';

export const BusStatus = z.enum(['Active', 'Inactive', 'Under_Maintenance']);
export type BusStatus = z.infer<typeof BusStatus>;

export const LicenseType = z.enum([
  'Transporter_E',
  'Registration',
  'MOT',
  'Speed_Limitation',
  'Tacograph',
  'Insurance',
]);
export type LicenseType = z.infer<typeof LicenseType>;

export const LicenseStatus = z.enum(['Valid', 'Expired', 'Expiring_Soon']);
export type LicenseStatus = z.infer<typeof LicenseStatus>;

export const createBusSchema = z.object({
  licensePlate: z.string().min(1, 'License plate is required').max(20),
  vinNumber: z.string().length(17, 'VIN must be exactly 17 characters'),
  manufacturer: z.string().min(1, 'Manufacturer is required').max(100),
  model: z.string().min(1, 'Model is required').max(100),
  dateProduced: z.string().datetime().optional().nullable(),
  capacity: z.number().int().min(1, 'Capacity must be at least 1').max(100),
  currentMileage: z.number().int().min(0).optional().default(0),
  status: BusStatus.optional().default('Active'),
  purchaseDate: z.string().datetime().optional().nullable(),
  purchaseCost: z.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const updateBusSchema = createBusSchema.partial();

export const createBusLicenseSchema = z.object({
  licenseType: LicenseType,
  issueDate: z.string().datetime(),
  expirationDate: z.string().datetime(),
  documentNumber: z.string().optional().nullable(),
  issuingAuthority: z.string().optional().nullable(),
  cost: z.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type CreateBusInput = z.infer<typeof createBusSchema>;
export type UpdateBusInput = z.infer<typeof updateBusSchema>;
export type CreateBusLicenseInput = z.infer<typeof createBusLicenseSchema>;
