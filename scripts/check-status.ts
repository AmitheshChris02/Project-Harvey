import * as dotenv from 'dotenv';
dotenv.config({ path: './backend/.env' });
import { PrismaClient } from './backend/node_modules/@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const txs = await prisma.ledgerTransaction.findMany({
    orderBy: { submittedAt: 'desc' },
    take: 5
  });
  console.log('Recent ledger transactions:', txs);

  const outbox = await prisma.outboxMessage.findMany({
    where: { status: { not: 'COMPLETED' } },
    take: 5
  });
  console.log('Pending outbox messages count:', outbox.length);
  for (const m of outbox) {
    console.log(`- Job ${m.id} (${m.topic}): status=${m.status}, attempts=${m.attempts}, lastError=${m.lastError}`);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
