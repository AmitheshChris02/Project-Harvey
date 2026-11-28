import 'dotenv/config';
import express from 'express';
import { setupSwagger } from './config/swagger';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { errorHandler } from './middleware/error-handler';
import { requestId } from './middleware/request-id';
import { legacyGuard } from './middleware/legacy-guard';
import authRoutes from './routes/auth.routes';
import assetRoutes from './routes/assets.routes';
import invoiceRoutes from './routes/invoices.routes';
import bondRoutes from './routes/bonds.routes';
import marketplaceRoutes from './routes/marketplace.routes';
import transactionRoutes from './routes/transactions.routes';
import settlementRoutes from './routes/settlements.routes';
import operationsRoutes from './routes/operations.routes';
import governanceRoutes from './routes/governance.routes';
import type { Container } from './container';
import { railRoutes } from './routes/rail.routes';

/** Builds the Express app. Rail routes are mounted before the legacy routers they extend. */
export function createApp(container: Container) {
  const app = express();
  const { config } = container;

  app.use(helmet());
  app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:5174', config.CORS_ORIGIN] }));
  if (config.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use(requestId);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', authRoutes);
  app.use('/api', railRoutes(container));

  app.use('/api/assets', legacyGuard(container), assetRoutes);
  app.use('/api/invoices', legacyGuard(container), invoiceRoutes);
  app.use('/api/bonds', legacyGuard(container), bondRoutes);
  app.use('/api/marketplace', legacyGuard(container), marketplaceRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/settlements', legacyGuard(container), settlementRoutes);
  app.use('/api/operations', operationsRoutes);
  app.use('/api/governance', governanceRoutes);

  setupSwagger(app);
  app.use(errorHandler);
  return app;
}
