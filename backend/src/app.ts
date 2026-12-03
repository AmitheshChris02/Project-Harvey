import 'dotenv/config';
import express from 'express';
import { setupSwagger } from './config/swagger';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { errorHandler } from './middleware/error-handler';
import authRoutes from './routes/auth.routes';
import transactionRoutes from './routes/transactions.routes';
import operationsRoutes from './routes/operations.routes';
import governanceRoutes from './routes/governance.routes';
import submissionRoutes from './routes/submissions.routes';
import payerRoutes from './routes/payer.routes';
import assetRoutes from './routes/assets.routes';
import invoiceDetailsRoutes from './routes/invoice-details.routes';
import bondRoutes from './routes/bonds.routes';
import citiInvoiceRoutes from './routes/citi-invoices.routes';
import workflowEventsRoutes from './routes/workflow-events.routes';
import postValuationRoutes from './routes/post-valuation.routes';
import citiOperationsRoutes from './routes/citi-operations.routes';
import debugRoutes from './routes/debug.routes';
import documentsRoutes from './routes/documents.routes';
import payerLookupRoutes from './routes/payer-lookup.routes';

const app = express();

app.use(helmet());
app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:5174', process.env.CORS_ORIGIN ?? 'http://localhost:5174'] }));
app.use(morgan('dev'));
app.use(express.json());

app.use('/api', authRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/operations', citiOperationsRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/governance', governanceRoutes);
app.use('/api/invoices/submissions', submissionRoutes);
app.use('/api/invoices/payer', payerRoutes);
app.use('/api/assets/custodian', citiInvoiceRoutes);
app.use('/api', postValuationRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/invoices', invoiceDetailsRoutes);
app.use('/api/bonds/submissions', bondRoutes);
app.use('/api/invoices/custodian', citiInvoiceRoutes);
app.use('/api/workflow-events', workflowEventsRoutes);
// Not linked from the frontend anywhere — hit it directly (curl, browser, or Swagger's
// "Try it out") while signed in as a governance/admin account.
app.use('/api/debug', debugRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api', payerLookupRoutes);

app.use(errorHandler);
setupSwagger(app);

export default app;
