import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { TripType, TripStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const createTripSchema = z.object({
  tripType: z.nativeEnum(TripType),
  routeId: z.coerce.number().int().optional().nullable(),
  contractId: z.coerce.number().int().optional().nullable(),
  busId: z.coerce.number().int(),
  driverId: z.coerce.number().int(),
  escortId: z.coerce.number().int().optional().nullable(),
  clientId: z.coerce.number().int(),
  departureDatetime: z.string(),
  arrivalDatetime: z.string(),
  startLocation: z.string().min(1, 'Start location is required'),
  endLocation: z.string().min(1, 'End location is required'),
  passengersCount: z.coerce.number().int().min(0),
  isRoundTrip: z.boolean().optional().default(false),
  returnDepartureDatetime: z.string().optional().nullable(),
  returnArrivalDatetime: z.string().optional().nullable(),
  tripPrice: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateTripSchema = createTripSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  clientId: z.coerce.number().int().optional(),
  contractId: z.coerce.number().int().optional(),
  busId: z.coerce.number().int().optional(),
  driverId: z.coerce.number().int().optional(),
  routeId: z.coerce.number().int().optional(),
  status: z.nativeEnum(TripStatus).optional(),
  tripType: z.nativeEnum(TripType).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  search: z.string().optional(),
  sort: z.string().optional().default('-departureDatetime'),
});

export async function tripRoutes(app: FastifyInstance) {
  // GET /trips - List all trips
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const {
      page,
      limit,
      clientId,
      contractId,
      busId,
      driverId,
      routeId,
      status,
      tripType,
      startDate,
      endDate,
      search,
      sort,
    } = query;

    const where: any = {};

    if (clientId) where.clientId = clientId;
    if (contractId) where.contractId = contractId;
    if (busId) where.busId = busId;
    if (driverId) where.driverId = driverId;
    if (routeId) where.routeId = routeId;
    if (status) where.status = status;
    if (tripType) where.tripType = tripType;

    if (startDate) {
      where.departureDatetime = { ...where.departureDatetime, gte: new Date(startDate) };
    }
    if (endDate) {
      where.departureDatetime = { ...where.departureDatetime, lte: new Date(endDate) };
    }

    if (search) {
      where.OR = [
        { startLocation: { contains: search, mode: 'insensitive' } },
        { endLocation: { contains: search, mode: 'insensitive' } },
        { client: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [trips, total] = await Promise.all([
      prisma.trip.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          client: { select: { id: true, name: true } },
          contract: { select: { id: true, contractNumber: true, contractName: true } },
          bus: { select: { id: true, licensePlate: true } },
          driver: { select: { id: true, firstName: true, lastName: true } },
          escort: { select: { id: true, firstName: true, lastName: true } },
          route: { select: { id: true, routeName: true, routeCode: true } },
        },
      }),
      prisma.trip.count({ where }),
    ]);

    return {
      success: true,
      data: trips,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /trips/calendar - Get trips for calendar view
  app.get('/calendar', async (request) => {
    const query = z
      .object({
        startDate: z.string(),
        endDate: z.string(),
        busId: z.coerce.number().int().optional(),
        driverId: z.coerce.number().int().optional(),
      })
      .parse(request.query);

    const where: any = {
      departureDatetime: {
        gte: new Date(query.startDate),
        lte: new Date(query.endDate),
      },
    };

    if (query.busId) where.busId = query.busId;
    if (query.driverId) where.driverId = query.driverId;

    const trips = await prisma.trip.findMany({
      where,
      orderBy: { departureDatetime: 'asc' },
      select: {
        id: true,
        tripType: true,
        departureDatetime: true,
        arrivalDatetime: true,
        startLocation: true,
        endLocation: true,
        status: true,
        isRoundTrip: true,
        returnDepartureDatetime: true,
        returnArrivalDatetime: true,
        client: { select: { id: true, name: true } },
        bus: { select: { id: true, licensePlate: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    return {
      success: true,
      data: trips,
    };
  });

  // GET /trips/:id - Get single trip
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const trip = await prisma.trip.findUnique({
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
        bus: {
          select: {
            id: true,
            licensePlate: true,
            manufacturer: true,
            model: true,
            capacity: true,
            status: true,
          },
        },
        driver: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
          },
        },
        escort: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
          },
        },
        route: {
          include: {
            stops: { orderBy: { stopOrder: 'asc' } },
          },
        },
        invoiceLineItems: {
          include: {
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                paymentStatus: true,
              },
            },
          },
        },
      },
    });

    if (!trip) {
      throw AppError.notFound('Trip');
    }

    return {
      success: true,
      data: trip,
    };
  });

  // POST /trips - Create new trip
  app.post('/', async (request) => {
    const data = createTripSchema.parse(request.body);

    // Validate departure/arrival times
    const departureDatetime = new Date(data.departureDatetime);
    const arrivalDatetime = new Date(data.arrivalDatetime);

    if (arrivalDatetime <= departureDatetime) {
      throw AppError.validation('Arrival time must be after departure time');
    }

    // Validate round trip times if applicable
    if (data.isRoundTrip) {
      if (!data.returnDepartureDatetime || !data.returnArrivalDatetime) {
        throw AppError.validation(
          'Return departure and arrival times are required for round trips'
        );
      }

      const returnDeparture = new Date(data.returnDepartureDatetime);
      const returnArrival = new Date(data.returnArrivalDatetime);

      if (returnDeparture <= arrivalDatetime) {
        throw AppError.validation(
          'Return departure time must be after initial arrival time'
        );
      }

      if (returnArrival <= returnDeparture) {
        throw AppError.validation(
          'Return arrival time must be after return departure time'
        );
      }
    }

    // Verify client exists
    const client = await prisma.client.findUnique({
      where: { id: data.clientId },
    });
    if (!client || client.deletedAt) {
      throw AppError.notFound('Client');
    }

    // Verify bus exists and is active
    const bus = await prisma.bus.findUnique({
      where: { id: data.busId },
    });
    if (!bus || bus.deletedAt) {
      throw AppError.notFound('Bus');
    }
    if (bus.status !== 'Active') {
      throw AppError.validation(`Bus ${bus.licensePlate} is not active`);
    }

    // Verify driver exists and is active
    const driver = await prisma.employee.findUnique({
      where: { id: data.driverId },
    });
    if (!driver || driver.deletedAt) {
      throw AppError.notFound('Driver');
    }
    if (driver.role !== 'Driver') {
      throw AppError.validation('Selected employee is not a driver');
    }
    if (driver.status !== 'Active') {
      throw AppError.validation(`Driver ${driver.firstName} ${driver.lastName} is not active`);
    }

    // Verify escort if provided
    if (data.escortId) {
      const escort = await prisma.employee.findUnique({
        where: { id: data.escortId },
      });
      if (!escort || escort.deletedAt) {
        throw AppError.notFound('Escort');
      }
      if (escort.role !== 'Escort') {
        throw AppError.validation('Selected employee is not an escort');
      }
    }

    // Check for scheduling conflicts
    const conflictingBusTrip = await prisma.trip.findFirst({
      where: {
        busId: data.busId,
        status: { in: ['Scheduled', 'In_Progress'] },
        OR: [
          {
            AND: [
              { departureDatetime: { lte: departureDatetime } },
              { arrivalDatetime: { gte: departureDatetime } },
            ],
          },
          {
            AND: [
              { departureDatetime: { lte: arrivalDatetime } },
              { arrivalDatetime: { gte: arrivalDatetime } },
            ],
          },
          {
            AND: [
              { departureDatetime: { gte: departureDatetime } },
              { arrivalDatetime: { lte: arrivalDatetime } },
            ],
          },
        ],
      },
    });

    if (conflictingBusTrip) {
      throw AppError.conflict(
        'BUS_CONFLICT',
        `Bus ${bus.licensePlate} is already scheduled for another trip during this time`
      );
    }

    const conflictingDriverTrip = await prisma.trip.findFirst({
      where: {
        driverId: data.driverId,
        status: { in: ['Scheduled', 'In_Progress'] },
        OR: [
          {
            AND: [
              { departureDatetime: { lte: departureDatetime } },
              { arrivalDatetime: { gte: departureDatetime } },
            ],
          },
          {
            AND: [
              { departureDatetime: { lte: arrivalDatetime } },
              { arrivalDatetime: { gte: arrivalDatetime } },
            ],
          },
          {
            AND: [
              { departureDatetime: { gte: departureDatetime } },
              { arrivalDatetime: { lte: arrivalDatetime } },
            ],
          },
        ],
      },
    });

    if (conflictingDriverTrip) {
      throw AppError.conflict(
        'DRIVER_CONFLICT',
        `Driver ${driver.firstName} ${driver.lastName} is already scheduled for another trip during this time`
      );
    }

    // Check passengers don't exceed bus capacity
    if (data.passengersCount > bus.capacity) {
      throw AppError.validation(
        `Passenger count (${data.passengersCount}) exceeds bus capacity (${bus.capacity})`
      );
    }

    const trip = await prisma.trip.create({
      data: {
        tripType: data.tripType,
        routeId: data.routeId,
        contractId: data.contractId,
        busId: data.busId,
        driverId: data.driverId,
        escortId: data.escortId,
        clientId: data.clientId,
        departureDatetime,
        arrivalDatetime,
        startLocation: data.startLocation,
        endLocation: data.endLocation,
        passengersCount: data.passengersCount,
        isRoundTrip: data.isRoundTrip,
        returnDepartureDatetime: data.returnDepartureDatetime
          ? new Date(data.returnDepartureDatetime)
          : null,
        returnArrivalDatetime: data.returnArrivalDatetime
          ? new Date(data.returnArrivalDatetime)
          : null,
        tripPrice: data.tripPrice ? new Decimal(data.tripPrice) : null,
        notes: data.notes,
      },
      include: {
        client: { select: { id: true, name: true } },
        bus: { select: { id: true, licensePlate: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
        escort: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    return {
      success: true,
      data: trip,
    };
  });

  // PUT /trips/:id - Update trip
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const tripId = parseInt(id);
    const data = updateTripSchema.parse(request.body);

    const existing = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!existing) {
      throw AppError.notFound('Trip');
    }

    // Don't allow updates to completed/cancelled trips
    if (existing.status === 'Completed' || existing.status === 'Cancelled') {
      throw AppError.conflict(
        'TRIP_CLOSED',
        `Cannot modify a ${existing.status.toLowerCase()} trip`
      );
    }

    // Validate times if updating
    const departureDatetime = data.departureDatetime
      ? new Date(data.departureDatetime)
      : existing.departureDatetime;
    const arrivalDatetime = data.arrivalDatetime
      ? new Date(data.arrivalDatetime)
      : existing.arrivalDatetime;

    if (arrivalDatetime <= departureDatetime) {
      throw AppError.validation('Arrival time must be after departure time');
    }

    // Check for scheduling conflicts if updating bus or times
    if (data.busId || data.departureDatetime || data.arrivalDatetime) {
      const busId = data.busId || existing.busId;

      const conflictingBusTrip = await prisma.trip.findFirst({
        where: {
          id: { not: tripId },
          busId,
          status: { in: ['Scheduled', 'In_Progress'] },
          OR: [
            {
              AND: [
                { departureDatetime: { lte: departureDatetime } },
                { arrivalDatetime: { gte: departureDatetime } },
              ],
            },
            {
              AND: [
                { departureDatetime: { lte: arrivalDatetime } },
                { arrivalDatetime: { gte: arrivalDatetime } },
              ],
            },
            {
              AND: [
                { departureDatetime: { gte: departureDatetime } },
                { arrivalDatetime: { lte: arrivalDatetime } },
              ],
            },
          ],
        },
      });

      if (conflictingBusTrip) {
        throw AppError.conflict('BUS_CONFLICT', 'Bus is already scheduled for another trip');
      }
    }

    // Check for driver conflicts if updating driver or times
    if (data.driverId || data.departureDatetime || data.arrivalDatetime) {
      const driverId = data.driverId || existing.driverId;

      const conflictingDriverTrip = await prisma.trip.findFirst({
        where: {
          id: { not: tripId },
          driverId,
          status: { in: ['Scheduled', 'In_Progress'] },
          OR: [
            {
              AND: [
                { departureDatetime: { lte: departureDatetime } },
                { arrivalDatetime: { gte: departureDatetime } },
              ],
            },
            {
              AND: [
                { departureDatetime: { lte: arrivalDatetime } },
                { arrivalDatetime: { gte: arrivalDatetime } },
              ],
            },
            {
              AND: [
                { departureDatetime: { gte: departureDatetime } },
                { arrivalDatetime: { lte: arrivalDatetime } },
              ],
            },
          ],
        },
      });

      if (conflictingDriverTrip) {
        throw AppError.conflict('DRIVER_CONFLICT', 'Driver is already scheduled for another trip');
      }
    }

    const trip = await prisma.trip.update({
      where: { id: tripId },
      data: {
        tripType: data.tripType,
        routeId: data.routeId,
        contractId: data.contractId,
        busId: data.busId,
        driverId: data.driverId,
        escortId: data.escortId,
        clientId: data.clientId,
        departureDatetime: data.departureDatetime ? new Date(data.departureDatetime) : undefined,
        arrivalDatetime: data.arrivalDatetime ? new Date(data.arrivalDatetime) : undefined,
        startLocation: data.startLocation,
        endLocation: data.endLocation,
        passengersCount: data.passengersCount,
        isRoundTrip: data.isRoundTrip,
        returnDepartureDatetime: data.returnDepartureDatetime !== undefined
          ? data.returnDepartureDatetime
            ? new Date(data.returnDepartureDatetime)
            : null
          : undefined,
        returnArrivalDatetime: data.returnArrivalDatetime !== undefined
          ? data.returnArrivalDatetime
            ? new Date(data.returnArrivalDatetime)
            : null
          : undefined,
        tripPrice: data.tripPrice !== undefined
          ? data.tripPrice
            ? new Decimal(data.tripPrice)
            : null
          : undefined,
        notes: data.notes,
      },
      include: {
        client: { select: { id: true, name: true } },
        bus: { select: { id: true, licensePlate: true } },
        driver: { select: { id: true, firstName: true, lastName: true } },
        escort: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    return {
      success: true,
      data: trip,
    };
  });

  // DELETE /trips/:id - Cancel trip
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const tripId = parseInt(id);

    const existing = await prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        invoiceLineItems: true,
      },
    });

    if (!existing) {
      throw AppError.notFound('Trip');
    }

    if (existing.status === 'Completed') {
      throw AppError.conflict('TRIP_COMPLETED', 'Cannot delete a completed trip');
    }

    if (existing.status === 'In_Progress') {
      throw AppError.conflict('TRIP_IN_PROGRESS', 'Cannot delete a trip that is in progress');
    }

    // Check if trip is already invoiced
    if (existing.invoiceLineItems.length > 0) {
      throw AppError.conflict('TRIP_INVOICED', 'Cannot delete a trip that has been invoiced');
    }

    await prisma.trip.delete({
      where: { id: tripId },
    });

    return {
      success: true,
      data: { message: 'Trip deleted successfully' },
    };
  });

  // POST /trips/:id/start - Start trip
  app.post('/:id/start', async (request) => {
    const { id } = request.params as { id: string };
    const tripId = parseInt(id);

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw AppError.notFound('Trip');
    }

    if (trip.status !== 'Scheduled') {
      throw AppError.conflict(
        'INVALID_STATUS',
        `Can only start scheduled trips. Current status: ${trip.status}`
      );
    }

    const updated = await prisma.trip.update({
      where: { id: tripId },
      data: { status: 'In_Progress' },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // POST /trips/:id/complete - Complete trip
  app.post('/:id/complete', async (request) => {
    const { id } = request.params as { id: string };
    const tripId = parseInt(id);
    const body = z
      .object({
        actualArrivalDatetime: z.string().optional(),
        actualMileage: z.coerce.number().min(0).optional(),
        notes: z.string().optional(),
      })
      .parse(request.body);

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw AppError.notFound('Trip');
    }

    if (trip.status !== 'In_Progress') {
      throw AppError.conflict(
        'INVALID_STATUS',
        `Can only complete trips that are in progress. Current status: ${trip.status}`
      );
    }

    const updateData: any = {
      status: 'Completed',
    };

    if (body.actualArrivalDatetime) {
      updateData.arrivalDatetime = new Date(body.actualArrivalDatetime);
    }

    if (body.notes) {
      updateData.notes = trip.notes ? `${trip.notes}\n${body.notes}` : body.notes;
    }

    const updated = await prisma.trip.update({
      where: { id: tripId },
      data: updateData,
    });

    // Update bus mileage if provided
    if (body.actualMileage) {
      await prisma.bus.update({
        where: { id: trip.busId },
        data: {
          currentMileage: { increment: body.actualMileage },
        },
      });
    }

    return {
      success: true,
      data: updated,
    };
  });

  // POST /trips/:id/cancel - Cancel trip
  app.post('/:id/cancel', async (request) => {
    const { id } = request.params as { id: string };
    const tripId = parseInt(id);
    const body = z
      .object({
        reason: z.string().min(1, 'Cancellation reason is required'),
      })
      .parse(request.body);

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw AppError.notFound('Trip');
    }

    if (trip.status === 'Completed') {
      throw AppError.conflict('TRIP_COMPLETED', 'Cannot cancel a completed trip');
    }

    if (trip.status === 'Cancelled') {
      throw AppError.conflict('ALREADY_CANCELLED', 'Trip is already cancelled');
    }

    const updated = await prisma.trip.update({
      where: { id: tripId },
      data: {
        status: 'Cancelled',
        cancellationReason: body.reason,
      },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // GET /trips/availability - Check resource availability
  app.get('/availability', async (request) => {
    const query = z
      .object({
        startDatetime: z.string(),
        endDatetime: z.string(),
        busId: z.coerce.number().int().optional(),
        driverId: z.coerce.number().int().optional(),
        excludeTripId: z.coerce.number().int().optional(),
      })
      .parse(request.query);

    const startDatetime = new Date(query.startDatetime);
    const endDatetime = new Date(query.endDatetime);

    const result: {
      busAvailable: boolean;
      driverAvailable: boolean;
      conflicts: any[];
    } = {
      busAvailable: true,
      driverAvailable: true,
      conflicts: [],
    };

    const baseWhere: any = {
      status: { in: ['Scheduled', 'In_Progress'] },
      OR: [
        {
          AND: [
            { departureDatetime: { lte: startDatetime } },
            { arrivalDatetime: { gte: startDatetime } },
          ],
        },
        {
          AND: [
            { departureDatetime: { lte: endDatetime } },
            { arrivalDatetime: { gte: endDatetime } },
          ],
        },
        {
          AND: [
            { departureDatetime: { gte: startDatetime } },
            { arrivalDatetime: { lte: endDatetime } },
          ],
        },
      ],
    };

    if (query.excludeTripId) {
      baseWhere.id = { not: query.excludeTripId };
    }

    if (query.busId) {
      const busConflicts = await prisma.trip.findMany({
        where: { ...baseWhere, busId: query.busId },
        select: {
          id: true,
          departureDatetime: true,
          arrivalDatetime: true,
          client: { select: { name: true } },
        },
      });

      if (busConflicts.length > 0) {
        result.busAvailable = false;
        result.conflicts.push(
          ...busConflicts.map((c) => ({
            type: 'bus',
            tripId: c.id,
            departure: c.departureDatetime,
            arrival: c.arrivalDatetime,
            client: c.client?.name,
          }))
        );
      }
    }

    if (query.driverId) {
      const driverConflicts = await prisma.trip.findMany({
        where: { ...baseWhere, driverId: query.driverId },
        select: {
          id: true,
          departureDatetime: true,
          arrivalDatetime: true,
          client: { select: { name: true } },
        },
      });

      if (driverConflicts.length > 0) {
        result.driverAvailable = false;
        result.conflicts.push(
          ...driverConflicts.map((c) => ({
            type: 'driver',
            tripId: c.id,
            departure: c.departureDatetime,
            arrival: c.arrivalDatetime,
            client: c.client?.name,
          }))
        );
      }
    }

    return {
      success: true,
      data: result,
    };
  });
}
