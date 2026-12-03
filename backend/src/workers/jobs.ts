// Durable outbox jobs with leases. Handlers settle their own job through these helpers.
import type { OutboxMessage, Prisma } from '@prisma/client';
import prisma from '../config/prisma';

type Db = Prisma.TransactionClient | typeof prisma;

/** Enqueues a job once per dedupe key. A FAILED job with the same key is reset to PENDING. */
export async function enqueueJob(db: Db, input: { jobType: string; dedupeKey: string; subjectId: string; payload: Prisma.InputJsonObject; at?: Date }) {
  const existing = await db.outboxMessage.findUnique({ where: { dedupeKey: input.dedupeKey } });
  if (!existing) {
    await db.outboxMessage.create({ data: {
      jobType: input.jobType, dedupeKey: input.dedupeKey, subjectId: input.subjectId, payload: input.payload,
      nextAttemptAt: input.at ?? new Date(),
    } });
  } else if (existing.status === 'FAILED') {
    await db.outboxMessage.update({ where: { id: existing.id }, data: {
      status: 'PENDING', payload: input.payload, nextAttemptAt: input.at ?? new Date(), lastErrorCode: null,
    } });
  }
}

const owned = (job: OutboxMessage) => ({ id: job.id, leaseToken: job.leaseToken, status: 'PROCESSING' });

export async function completeJob(db: Db, job: OutboxMessage) {
  await db.outboxMessage.updateMany({ where: owned(job), data: { status: 'COMPLETED', leaseToken: null, leaseUntil: null, lastErrorCode: null } });
}

export async function failJob(db: Db, job: OutboxMessage, code: string) {
  await db.outboxMessage.updateMany({ where: owned(job), data: { status: 'FAILED', leaseToken: null, leaseUntil: null, lastErrorCode: code } });
}

export async function retryJob(db: Db, job: OutboxMessage, code: string, at: Date) {
  await db.outboxMessage.updateMany({ where: owned(job), data: {
    status: 'PENDING', leaseToken: null, leaseUntil: null, lastErrorCode: code, nextAttemptAt: at,
  } });
}

export const inMs = (ms: number) => new Date(Date.now() + ms);
