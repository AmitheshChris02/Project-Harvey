const { PrismaClient } = require('@prisma/client');
require('dotenv').config();
const prisma = new PrismaClient();

async function main() {
  const txs = await prisma.ledgerTransaction.findMany({
    orderBy: { submittedAt: 'desc' },
    take: 5
  });
  console.log('Recent ledger transactions:');
  for (const t of txs) {
    console.log(`- ${t.idempotencyKey}: status=${t.commitStatus}, txId=${t.ledgerTransactionId}`);
  }

  const pending = await prisma.outboxMessage.findMany({
    where: { status: { not: 'COMPLETED' } }
  });
  console.log('Pending outbox count:', pending.length);
  for (const p of pending) {
    console.log(`- Job ${p.id} (${p.topic}): status=${p.status}, attempts=${p.attempts}, lastError=${p.lastError}`);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
