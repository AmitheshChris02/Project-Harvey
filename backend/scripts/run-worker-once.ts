import * as dotenv from 'dotenv';
dotenv.config();
import prisma from '../src/config/prisma';
import { registerInvoice } from '../src/workers/register-invoice';

async function main() {
  const pending = await prisma.outboxMessage.findMany({
    where: { status: 'PENDING' }
  });
  console.log(`Processing ${pending.length} pending outbox jobs...`);
  for (const job of pending) {
    try {
      console.log(`Processing job ${job.id} for aggregate ${job.aggregateId}...`);
      await registerInvoice(job as any);
      console.log(`Job ${job.id} SUCCEEDED!`);
    } catch (err: any) {
      console.error(`Job ${job.id} FAILED:`, err.message);
    }
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
