import { z } from 'zod';

export const ContractType = z.enum(['School_Season', 'Army', 'Recurring_Monthly', 'One_Time', 'Other']);
export type ContractType = z.infer<typeof ContractType>;

export const ContractStatus = z.enum(['Draft', 'Active', 'Completed', 'Cancelled']);
export type ContractStatus = z.infer<typeof ContractStatus>;

export const BillingFrequency = z.enum(['Per_Trip', 'Weekly', 'Monthly', 'On_Completion']);
export type BillingFrequency = z.infer<typeof BillingFrequency>;

export const createContractSchema = z.object({
  contractNumber: z.string().min(1),
  contractName: z.string().min(1),
  clientId: z.number().int(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  contractType: ContractType,
  contractValue: z.number().min(0).optional().nullable(),
  depositAmount: z.number().min(0).optional().nullable(),
  depositReceivedDate: z.string().datetime().optional().nullable(),
  billingFrequency: BillingFrequency.optional().default('Monthly'),
  status: ContractStatus.optional().default('Draft'),
  notes: z.string().optional().nullable(),
});

export const updateContractSchema = createContractSchema.partial();

export type CreateContractInput = z.infer<typeof createContractSchema>;
export type UpdateContractInput = z.infer<typeof updateContractSchema>;
