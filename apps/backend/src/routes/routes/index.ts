import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../utils/errors.js';
import { Decimal } from '@prisma/client/runtime/library';

// Validation schemas
const stopSchema = z.object({
  stopName: z.string().min(1),
  stopOrder: z.coerce.number().int().min(1),
  address: z.string().optional().nullable(),
  estimatedArrivalMinutes: z.coerce.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const createRouteSchema = z.object({
  routeName: z.string().min(1, 'Route name is required'),
  routeCode: z.string().optional().nullable(),
  startLocation: z.string().min(1, 'Start location is required'),
  endLocation: z.string().min(1, 'End location is required'),
  distanceKm: z.coerce.number().min(0).optional().nullable(),
  estimatedDurationMinutes: z.coerce.number().int().min(0).optional().nullable(),
  basePrice: z.coerce.number().min(0).optional().nullable(),
  pricePerKm: z.coerce.number().min(0).optional().nullable(),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
  notes: z.string().optional().nullable(),
  stops: z.array(stopSchema).optional(),
});

const updateRouteSchema = createRouteSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(['Active', 'Inactive']).optional(),
  search: z.string().optional(),
  sort: z.string().optional().default('routeName'),
});

export async function routeRoutes(app: FastifyInstance) {
  // GET /routes - List all routes
  app.get('/', async (request) => {
    const query = querySchema.parse(request.query);
    const { page, limit, status, search, sort } = query;

    const where: any = {};

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { routeName: { contains: search, mode: 'insensitive' } },
        { routeCode: { contains: search, mode: 'insensitive' } },
        { startLocation: { contains: search, mode: 'insensitive' } },
        { endLocation: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = {};
    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
    orderBy[sortField] = sortOrder;

    const [routes, total] = await Promise.all([
      prisma.route.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              stops: true,
              trips: true,
            },
          },
        },
      }),
      prisma.route.count({ where }),
    ]);

    return {
      success: true,
      data: routes.map((route) => ({
        id: route.id,
        routeName: route.routeName,
        routeCode: route.routeCode,
        startLocation: route.startLocation,
        endLocation: route.endLocation,
        distanceKm: route.distanceKm,
        estimatedDurationMinutes: route.estimatedDurationMinutes,
        basePrice: route.basePrice,
        status: route.status,
        stopsCount: route._count.stops,
        tripsCount: route._count.trips,
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // GET /routes/:id - Get single route
  app.get('/:id', async (request) => {
    const { id } = request.params as { id: string };

    const route = await prisma.route.findUnique({
      where: { id: parseInt(id) },
      include: {
        stops: {
          orderBy: { stopOrder: 'asc' },
        },
        _count: {
          select: {
            trips: true,
            recurringTripTemplates: true,
          },
        },
      },
    });

    if (!route) {
      throw AppError.notFound('Route');
    }

    // Get trip stats
    const tripStats = await prisma.trip.groupBy({
      by: ['status'],
      where: { routeId: route.id },
      _count: true,
    });

    // Get recent trips
    const recentTrips = await prisma.trip.findMany({
      where: { routeId: route.id },
      orderBy: { departureDatetime: 'desc' },
      take: 5,
      select: {
        id: true,
        departureDatetime: true,
        client: { select: { id: true, name: true } },
        status: true,
        tripPrice: true,
      },
    });

    return {
      success: true,
      data: {
        ...route,
        stats: {
          totalTrips: route._count.trips,
          recurringTemplates: route._count.recurringTripTemplates,
          tripsByStatus: tripStats.reduce(
            (acc, stat) => {
              acc[stat.status] = stat._count;
              return acc;
            },
            {} as Record<string, number>
          ),
        },
        recentTrips,
      },
    };
  });

  // POST /routes - Create new route
  app.post('/', async (request) => {
    const data = createRouteSchema.parse(request.body);

    // Check for duplicate route code if provided
    if (data.routeCode) {
      const existingCode = await prisma.route.findUnique({
        where: { routeCode: data.routeCode },
      });

      if (existingCode) {
        throw AppError.conflict('DUPLICATE_ROUTE_CODE', 'A route with this code already exists');
      }
    }

    const route = await prisma.route.create({
      data: {
        routeName: data.routeName,
        routeCode: data.routeCode,
        startLocation: data.startLocation,
        endLocation: data.endLocation,
        distanceKm: data.distanceKm ? new Decimal(data.distanceKm) : null,
        estimatedDurationMinutes: data.estimatedDurationMinutes,
        basePrice: data.basePrice ? new Decimal(data.basePrice) : null,
        pricePerKm: data.pricePerKm ? new Decimal(data.pricePerKm) : null,
        status: data.status,
        notes: data.notes,
        stops: data.stops
          ? {
              create: data.stops.map((stop) => ({
                stopName: stop.stopName,
                stopOrder: stop.stopOrder,
                address: stop.address,
                estimatedArrivalMinutes: stop.estimatedArrivalMinutes,
                notes: stop.notes,
              })),
            }
          : undefined,
      },
      include: {
        stops: { orderBy: { stopOrder: 'asc' } },
      },
    });

    return {
      success: true,
      data: route,
    };
  });

  // PUT /routes/:id - Update route
  app.put('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const routeId = parseInt(id);
    const data = updateRouteSchema.parse(request.body);

    const existing = await prisma.route.findUnique({
      where: { id: routeId },
    });

    if (!existing) {
      throw AppError.notFound('Route');
    }

    // Check for duplicate route code if updating
    if (data.routeCode && data.routeCode !== existing.routeCode) {
      const existingCode = await prisma.route.findUnique({
        where: { routeCode: data.routeCode },
      });

      if (existingCode) {
        throw AppError.conflict('DUPLICATE_ROUTE_CODE', 'A route with this code already exists');
      }
    }

    // Handle stops update
    if (data.stops !== undefined) {
      await prisma.routeStop.deleteMany({
        where: { routeId },
      });

      if (data.stops.length > 0) {
        await prisma.routeStop.createMany({
          data: data.stops.map((stop) => ({
            routeId,
            stopName: stop.stopName,
            stopOrder: stop.stopOrder,
            address: stop.address,
            estimatedArrivalMinutes: stop.estimatedArrivalMinutes,
            notes: stop.notes,
          })),
        });
      }
    }

    const route = await prisma.route.update({
      where: { id: routeId },
      data: {
        routeName: data.routeName,
        routeCode: data.routeCode,
        startLocation: data.startLocation,
        endLocation: data.endLocation,
        distanceKm: data.distanceKm !== undefined
          ? data.distanceKm
            ? new Decimal(data.distanceKm)
            : null
          : undefined,
        estimatedDurationMinutes: data.estimatedDurationMinutes,
        basePrice: data.basePrice !== undefined
          ? data.basePrice
            ? new Decimal(data.basePrice)
            : null
          : undefined,
        pricePerKm: data.pricePerKm !== undefined
          ? data.pricePerKm
            ? new Decimal(data.pricePerKm)
            : null
          : undefined,
        status: data.status,
        notes: data.notes,
      },
      include: {
        stops: { orderBy: { stopOrder: 'asc' } },
      },
    });

    return {
      success: true,
      data: route,
    };
  });

  // DELETE /routes/:id - Delete route
  app.delete('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const routeId = parseInt(id);

    const existing = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        _count: {
          select: {
            trips: true,
            recurringTripTemplates: true,
          },
        },
      },
    });

    if (!existing) {
      throw AppError.notFound('Route');
    }

    // Check for associated trips
    if (existing._count.trips > 0) {
      throw AppError.conflict(
        'HAS_TRIPS',
        `Cannot delete route with ${existing._count.trips} associated trip(s)`
      );
    }

    // Delete stops first
    await prisma.routeStop.deleteMany({
      where: { routeId },
    });

    // Delete recurring templates
    if (existing._count.recurringTripTemplates > 0) {
      await prisma.recurringTripTemplate.deleteMany({
        where: { routeId },
      });
    }

    await prisma.route.delete({
      where: { id: routeId },
    });

    return {
      success: true,
      data: { message: 'Route deleted successfully' },
    };
  });

  // GET /routes/:id/stops - Get route stops
  app.get('/:id/stops', async (request) => {
    const { id } = request.params as { id: string };

    const stops = await prisma.routeStop.findMany({
      where: { routeId: parseInt(id) },
      orderBy: { stopOrder: 'asc' },
    });

    return {
      success: true,
      data: stops,
    };
  });

  // POST /routes/:id/stops - Add stop to route
  app.post('/:id/stops', async (request) => {
    const { id } = request.params as { id: string };
    const routeId = parseInt(id);
    const data = stopSchema.parse(request.body);

    const route = await prisma.route.findUnique({
      where: { id: routeId },
    });

    if (!route) {
      throw AppError.notFound('Route');
    }

    // Check if stop order already exists
    const existingOrder = await prisma.routeStop.findFirst({
      where: { routeId, stopOrder: data.stopOrder },
    });

    if (existingOrder) {
      // Shift existing stops
      await prisma.routeStop.updateMany({
        where: {
          routeId,
          stopOrder: { gte: data.stopOrder },
        },
        data: {
          stopOrder: { increment: 1 },
        },
      });
    }

    const stop = await prisma.routeStop.create({
      data: {
        routeId,
        stopName: data.stopName,
        stopOrder: data.stopOrder,
        address: data.address,
        estimatedArrivalMinutes: data.estimatedArrivalMinutes,
        notes: data.notes,
      },
    });

    return {
      success: true,
      data: stop,
    };
  });

  // DELETE /routes/:id/stops/:stopId - Remove stop from route
  app.delete('/:id/stops/:stopId', async (request) => {
    const { id, stopId } = request.params as { id: string; stopId: string };
    const routeId = parseInt(id);
    const stopIdNum = parseInt(stopId);

    const stop = await prisma.routeStop.findUnique({
      where: { id: stopIdNum },
    });

    if (!stop || stop.routeId !== routeId) {
      throw AppError.notFound('Stop');
    }

    await prisma.routeStop.delete({
      where: { id: stopIdNum },
    });

    // Reorder remaining stops
    await prisma.routeStop.updateMany({
      where: {
        routeId,
        stopOrder: { gt: stop.stopOrder },
      },
      data: {
        stopOrder: { decrement: 1 },
      },
    });

    return {
      success: true,
      data: { message: 'Stop removed successfully' },
    };
  });
}
