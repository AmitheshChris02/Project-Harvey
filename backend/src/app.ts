import 'dotenv/config';
import express from 'express';
import { setupSwagger } from './config/swagger';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { errorHandler } from './middleware/error-handler';
import authRoutes from './routes/auth.routes';
import assetRoutes from './routes/assets.routes';
import invoiceRoutes from './routes/invoices.routes';
import bondRoutes from './routes/bonds.routes';
import marketplaceRoutes from './routes/marketplace.routes';
import transactionRoutes from './routes/transactions.routes';
import settlementRoutes from './routes/settlements.routes';
import operationsRoutes from './routes/operations.routes';
import governanceRoutes from './routes/governance.routes';

const app = express();

app.use(helmet());
app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:5174', process.env.CORS_ORIGIN ?? 'http://localhost:5174'] }));
app.use(morgan('dev'));
app.use(express.json());

app.use('/api', authRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/bonds', bondRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/governance', governanceRoutes);

app.use(errorHandler);
setupSwagger(app);

export default app;
