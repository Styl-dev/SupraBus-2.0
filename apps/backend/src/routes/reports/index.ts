import { FastifyInstance } from 'fastify';
export async function reportRoutes(app: FastifyInstance) {
  app.get('/revenue-expenses', async () => ({ success: true, data: {} }));
  app.get('/fleet-utilization', async () => ({ success: true, data: {} }));
  app.get('/cash-flow', async () => ({ success: true, data: {} }));
  app.get('/aging-ar', async () => ({ success: true, data: {} }));
  app.get('/aging-ap', async () => ({ success: true, data: {} }));
}
