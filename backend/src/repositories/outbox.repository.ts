import { randomUUID } from 'node:crypto';
import type { OutboxMessage } from '@prisma/client';
import prisma from '../config/prisma';

/** Claims the next due job of the given types under a lease. */
export async function claimJob(jobTypes: string[]): Promise<OutboxMessage | null> {
  return prisma.$transaction(async (tx) => {
    const [job] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "OutboxMessage"
      WHERE "jobType" = ANY(${jobTypes}) AND (
        (status = 'PENDING' AND "nextAttemptAt" <= NOW()) OR
        (status = 'PROCESSING' AND "leaseUntil" <= NOW())
      )
      ORDER BY "nextAttemptAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    `;
    if (!job) return null;
    return tx.outboxMessage.update({
      where: { id: job.id },
      data: {
        status: 'PROCESSING', attempts: { increment: 1 },
        leaseToken: randomUUID(), leaseUntil: new Date(Date.now() + 120_000),
      },
    });
  });
}

export const claimInvoiceJob = () => claimJob(['EXTRACT_INVOICE', 'VERIFY_INVOICE', 'REGISTER_INVOICE']);
