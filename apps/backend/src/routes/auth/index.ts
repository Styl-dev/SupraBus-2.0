import { FastifyInstance } from 'fastify';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { config } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { authenticate } from '../../middleware/auth.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().optional(),
});

export async function authRoutes(app: FastifyInstance) {
  // POST /auth/login
  app.post('/login', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute',
      },
    },
  }, async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const user = await prisma.user.findUnique({
      where: { email: body.email },
    });

    if (!user || !user.isActive) {
      throw AppError.unauthorized('Invalid credentials');
    }

    const validPassword = await bcrypt.compare(body.password, user.passwordHash);
    if (!validPassword) {
      throw AppError.unauthorized('Invalid credentials');
    }

    // Generate tokens
    const accessToken = app.jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      { expiresIn: config.jwtExpiresIn }
    );

    const refreshToken = app.jwt.sign(
      { id: user.id, type: 'refresh' },
      { expiresIn: config.jwtRefreshExpiresIn }
    );

    // Store refresh token
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt,
      },
    });

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Set refresh token as HTTP-only cookie
    reply.setCookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'strict',
      path: '/api/v1/auth',
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return {
      success: true,
      data: {
        accessToken,
        expiresIn: 900, // 15 minutes in seconds
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
      },
    };
  });

  // POST /auth/refresh
  app.post('/refresh', async (request, reply) => {
    const refreshToken = request.cookies.refreshToken;

    if (!refreshToken) {
      throw AppError.unauthorized('No refresh token');
    }

    // Verify refresh token
    let decoded: { id: number; type: string };
    try {
      decoded = app.jwt.verify(refreshToken);
    } catch {
      throw AppError.unauthorized('Invalid refresh token');
    }

    if (decoded.type !== 'refresh') {
      throw AppError.unauthorized('Invalid token type');
    }

    // Check if token exists in database
    const storedToken = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    if (!storedToken || storedToken.expiresAt < new Date()) {
      throw AppError.unauthorized('Token expired or revoked');
    }

    if (!storedToken.user.isActive) {
      throw AppError.unauthorized('User account is inactive');
    }

    // Generate new access token
    const accessToken = app.jwt.sign(
      {
        id: storedToken.user.id,
        email: storedToken.user.email,
        name: storedToken.user.name,
      },
      { expiresIn: config.jwtExpiresIn }
    );

    return {
      success: true,
      data: {
        accessToken,
        expiresIn: 900,
      },
    };
  });

  // POST /auth/logout
  app.post('/logout', { preHandler: authenticate }, async (request, reply) => {
    const refreshToken = request.cookies.refreshToken;

    if (refreshToken) {
      await prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });
    }

    reply.clearCookie('refreshToken', {
      path: '/api/v1/auth',
    });

    return {
      success: true,
      data: {
        message: 'Logged out successfully',
      },
    };
  });

  // GET /auth/me
  app.get('/me', { preHandler: authenticate }, async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw AppError.notFound('User');
    }

    return {
      success: true,
      data: user,
    };
  });
}
