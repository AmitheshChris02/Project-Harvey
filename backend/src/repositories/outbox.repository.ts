// PostgreSQL transactional outbox (plan decision D7). Jobs are written in the same transaction
// as the state change that requires them, then claimed by workers with leases.
import type { OutboxMessage } from '@prisma/client';
import { toJson, type Db, type Tx } from '../lib/db';

export type JobInput = {
  jobType: string;
  subjectId: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
  delayMs?: number;
  maxAttempts?: number;
};

/** Inserts a job unless one with the same dedupe key exists. Returns true when inserted. */
export async function enqueueJob(tx: Tx, job: JobInput): Promise<boolean> {
  const result = await tx.outboxMessage.createMany({
    data: [
      {
        jobType: job.jobType,
        subjectId: job.subjectId,
        dedupeKey: job.dedupeKey,
        payload: toJson(job.payload),
        maxAttempts: job.maxAttempts ?? 8,
        nextAttemptAt: new Date(Date.now() + (job.delayMs ?? 0)),
      },
    ],
    skipDuplicates: true,
  });
  return result.count === 1;
}

/** Claims due jobs with FOR UPDATE SKIP LOCKED and a lease; concurrent workers never share a job. */
export async function claimJobs(
  db: Db,
  options: { batch: number; leaseMs: number; ignoreSchedule?: boolean; jobTypes?: string[] },
): Promise<OutboxMessage[]> {
  const leaseUntil = new Date(Date.now() + options.leaseMs);
  const dueBefore = options.ignoreSchedule ? new Date('9999-12-31T00:00:00Z') : new Date();
  const types = options.jobTypes ?? null;
  return db.$queryRaw<OutboxMessage[]>`
    UPDATE "OutboxMessage" SET "status" = 'RUNNING', "leaseUntil" = ${leaseUntil}, "updatedAt" = now()
    WHERE "id" IN (
      SELECT "id" FROM "OutboxMessage"
      WHERE "status" = 'PENDING' AND "nextAttemptAt" <= ${dueBefore}
        AND (${types}::text[] IS NULL OR "jobType" = ANY(${types}::text[]))
      ORDER BY "nextAttemptAt", "createdAt"
      FOR UPDATE SKIP LOCKED
      LIMIT ${options.batch}
    )
    RETURNING *`;
}

export async function completeJob(tx: Tx | Db, id: string): Promise<void> {
  await tx.outboxMessage.update({ where: { id }, data: { status: 'DONE', leaseUntil: null } });
}

export function backoffMs(attempt: number): number {
  const base = Math.min(2 ** attempt * 500, 60_000);
  return Math.round(base * (0.75 + Math.random() * 0.5));
}

/** Schedules a retry, or marks the job DEAD when attempts are exhausted. Returns the new status. */
export async function retryJob(
  db: Db,
  job: OutboxMessage,
  error: { code?: string; message: string },
  delayMs?: number,
): Promise<'PENDING' | 'DEAD'> {
  const attempts = job.attempts + 1;
  const dead = attempts >= job.maxAttempts;
  await db.outboxMessage.update({
    where: { id: job.id },
    data: {
      status: dead ? 'DEAD' : 'PENDING',
      attempts,
      leaseUntil: null,
      lastErrorCode: error.code ?? null,
      lastError: error.message.slice(0, 2000),
      nextAttemptAt: new Date(Date.now() + (delayMs ?? backoffMs(attempts))),
    },
  });
  if (dead) {
    await db.discrepancy.create({
      data: {
        kind: 'JOB_DEAD',
        subjectType: job.jobType,
        subjectId: job.subjectId,
        details: toJson({ jobId: job.id, attempts, code: error.code, message: error.message }),
      },
    });
  }
  return dead ? 'DEAD' : 'PENDING';
}

/** Returns jobs whose worker died mid-run to the queue. */
export async function releaseExpiredLeases(db: Db): Promise<number> {
  const result = await db.outboxMessage.updateMany({
    where: { status: 'RUNNING', leaseUntil: { lt: new Date() } },
    data: { status: 'PENDING', leaseUntil: null },
  });
  return result.count;
}
