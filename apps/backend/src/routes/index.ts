import { FastifyInstance } from 'fastify';
import { authenticate } from '../middleware/auth.js';
import { authRoutes } from './auth/index.js';
import { dashboardRoutes } from './dashboard/index.js';
import { busRoutes } from './buses/index.js';
import { employeeRoutes } from './employees/index.js';
import { clientRoutes } from './clients/index.js';
import { vendorRoutes } from './vendors/index.js';
import { contractRoutes } from './contracts/index.js';
import { routeRoutes } from './routes/index.js';
import { tripRoutes } from './trips/index.js';
import { invoiceRoutes } from './invoices/index.js';
import { maintenanceRoutes } from './maintenance/index.js';
import { fuelRoutes } from './fuel/index.js';
import { reportRoutes } from './reports/index.js';
import { settingsRoutes } from './settings/index.js';

export async function registerRoutes(app: FastifyInstance) {
  // API prefix
  app.register(async (api) => {
    // Public routes (no auth required)
    api.register(authRoutes, { prefix: '/auth' });

    // Protected routes (auth required)
    api.register(async (protectedApi) => {
      // Add authentication to all routes in this scope
      protectedApi.addHook('preHandler', authenticate);

      // Register all protected route modules
      protectedApi.register(dashboardRoutes, { prefix: '/dashboard' });
      protectedApi.register(busRoutes, { prefix: '/buses' });
      protectedApi.register(employeeRoutes, { prefix: '/employees' });
      protectedApi.register(clientRoutes, { prefix: '/clients' });
      protectedApi.register(vendorRoutes, { prefix: '/vendors' });
      protectedApi.register(contractRoutes, { prefix: '/contracts' });
      protectedApi.register(routeRoutes, { prefix: '/routes' });
      protectedApi.register(tripRoutes, { prefix: '/trips' });
      protectedApi.register(invoiceRoutes, { prefix: '/invoices' });
      protectedApi.register(maintenanceRoutes, { prefix: '/maintenance' });
      protectedApi.register(fuelRoutes, { prefix: '/fuel' });
      protectedApi.register(reportRoutes, { prefix: '/reports' });
      protectedApi.register(settingsRoutes, { prefix: '/settings' });
    });
  }, { prefix: '/api/v1' });
}
