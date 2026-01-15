import { z } from 'zod';

export const TripType = z.enum(['Predefined_Route', 'Ad_Hoc']);
export type TripType = z.infer<typeof TripType>;

export const TripStatus = z.enum(['Scheduled', 'In_Progress', 'Completed', 'Cancelled']);
export type TripStatus = z.infer<typeof TripStatus>;

export const createTripSchema = z.object({
  tripType: TripType,
  routeId: z.number().int().optional().nullable(),
  contractId: z.number().int().optional().nullable(),
  busId: z.number().int(),
  driverId: z.number().int(),
  escortId: z.number().int().optional().nullable(),
  clientId: z.number().int(),
  departureDatetime: z.string().datetime(),
  arrivalDatetime: z.string().datetime(),
  startLocation: z.string().min(1),
  endLocation: z.string().min(1),
  passengersCount: z.number().int().min(1),
  isRoundTrip: z.boolean().optional().default(false),
  returnDepartureDatetime: z.string().datetime().optional().nullable(),
  returnArrivalDatetime: z.string().datetime().optional().nullable(),
  tripPrice: z.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const updateTripSchema = createTripSchema.partial();

export type CreateTripInput = z.infer<typeof createTripSchema>;
export type UpdateTripInput = z.infer<typeof updateTripSchema>;
