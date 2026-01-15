import { FastifyInstance } from 'fastify';
export async function fuelRoutes(app: FastifyInstance) {
  app.get('/', async () => ({ success: true, data: [] }));
  app.post('/', async () => ({ success: true, data: {} }));
  app.post('/upload', async () => ({ success: true, data: { message: 'Upload endpoint' } }));
}
