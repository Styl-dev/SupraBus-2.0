import { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../utils/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: number;
      email: string;
      name: string;
    };
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    const token = request.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      throw AppError.unauthorized('No token provided');
    }

    const decoded = await request.jwtVerify<{
      id: number;
      email: string;
      name: string;
    }>();

    request.user = decoded;
  } catch (err) {
    throw AppError.unauthorized('Invalid or expired token');
  }
}

export function requireAuth(request: FastifyRequest, reply: FastifyReply, done: () => void) {
  if (!request.user) {
    throw AppError.unauthorized();
  }
  done();
}
