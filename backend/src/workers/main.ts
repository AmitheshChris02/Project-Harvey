import 'dotenv/config';
import { setTimeout as delay } from 'node:timers/promises';
import prisma from '../config/prisma';
import { claimJob } from '../repositories/outbox.repository';
import { closeGateway } from '../integrations/drunix/gateway';
import { runExtraction } from './extract';
import { registerInvoice, verifyBond, verifyInvoice } from './register-invoice';
import { runSettlement, SETTLEMENT_JOB } from '../services/settlement.service';
import { servicingHandlers } from '../services/servicing.service';

const handlers = {
  EXTRACT_INVOICE: runExtraction,
  EXTRACT_BOND: runExtraction,
  VERIFY_INVOICE: verifyInvoice,
  VERIFY_BOND: verifyBond,
  REGISTER_INVOICE: registerInvoice,
  REGISTER_BOND: registerInvoice,
  // Shared invoice and bond workers: purchase settlement and scheduled-payment servicing.
  [SETTLEMENT_JOB]: runSettlement,
  ...servicingHandlers,
} as Record<string, (job: import('@prisma/client').OutboxMessage) => Promise<void>>;

let stopping = false;
process.once('SIGINT', () => { stopping = true; });
process.once('SIGTERM', () => { stopping = true; });

export async function startWorker() {
  console.log('Invoice workflow worker ready');
  while (!stopping) {
    try {
      const job = await claimJob(Object.keys(handlers));
      if (!job) {
        await delay(1000);
        continue;
      }
      try {
        await handlers[job.jobType](job);
      } catch (error) {
        console.error('Invoice job will be checked again', job.id, error instanceof Error ? error.message : error);
        await prisma.outboxMessage.updateMany({
          where: { id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' },
          data: { status: 'PENDING', leaseToken: null, leaseUntil: null,
            nextAttemptAt: new Date(Date.now() + Math.min(job.attempts * 5000, 60000)),
            lastErrorCode: 'RECONCILIATION_REQUIRED' },
        });
      }
    } catch (error) {
      console.error('Invoice extraction worker failed to complete the current job', error);
      await delay(2000);
    }
  }
}

async function main() {
  await startWorker();
}

// Run only as the standalone worker process (`npm run worker`). server.ts imports
// startWorker too; without this guard importing the module started a second loop.
const entry = process.argv[1] ?? '';
if (/workers[\\/]main\.(ts|js)$/.test(entry)) {
  void main().finally(async () => {
    await closeGateway();
    await prisma.$disconnect();
  });
}
