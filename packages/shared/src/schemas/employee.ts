import { z } from 'zod';

export const EmployeeRole = z.enum(['Driver', 'Escort', 'Maintenance_Employee']);
export type EmployeeRole = z.infer<typeof EmployeeRole>;

export const EmployeeStatus = z.enum(['Active', 'Inactive']);
export type EmployeeStatus = z.infer<typeof EmployeeStatus>;

export const CertificationType = z.enum([
  'Professional_Driving_Licence',
  'Clean_Criminal_Record',
  'Clean_Sexual_Abuse_Record',
]);
export type CertificationType = z.infer<typeof CertificationType>;

export const createEmployeeSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  role: EmployeeRole,
  hireDate: z.string().datetime().optional().nullable(),
  status: EmployeeStatus.optional().default('Active'),
  notes: z.string().optional().nullable(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial();

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
