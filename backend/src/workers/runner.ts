// Outbox job dispatch shared by the worker process and tests (plan section 9.1).
import type { OutboxMessage } from '@prisma/client';
import type { Db } from '../lib/db';
import { claimJobs, completeJob, releaseExpiredLeases, retryJob } from '../repositories/outbox.repository';

export type JobOutcome = { done: true } | { done: false; code?: string; message: string; retryAfterMs?: number };
export type JobHandler = (job: OutboxMessage) => Promise<JobOutcome>;

export class JobRegistry {
  private readonly handlers = new Map<string, JobHandler>();

  register(jobType: string, handler: JobHandler): void {
    if (this.handlers.has(jobType)) throw new Error(`Duplicate handler for ${jobType}`);
    this.handlers.set(jobType, handler);
  }

  get(jobType: string): JobHandler | undefined {
    return this.handlers.get(jobType);
  }
}

export async function runJob(db: Db, registry: JobRegistry, job: OutboxMessage): Promise<'DONE' | 'PENDING' | 'DEAD'> {
  const handler = registry.get(job.jobType);
  if (!handler) return retryJob(db, job, { code: 'NO_HANDLER', message: `No handler for ${job.jobType}` });
  let outcome: JobOutcome;
  try {
    outcome = await handler(job);
  } catch (error) {
    const err = error as Error & { code?: string };
    outcome = { done: false, code: err.code ?? 'HANDLER_ERROR', message: err.stack ?? err.message };
  }
  if (outcome.done) {
    await completeJob(db, job.id);
    return 'DONE';
  }
  return retryJob(db, job, { code: outcome.code, message: outcome.message }, outcome.retryAfterMs);
}

/**
 * Processes jobs until none are due (or maxJobs is reached). Tests pass ignoreSchedule to skip
 * backoff delays so a whole workflow can be driven to completion deterministically.
 */
export async function drainOutbox(
  db: Db,
  registry: JobRegistry,
  options: { maxJobs?: number; ignoreSchedule?: boolean; batch?: number; leaseMs?: number; jobTypes?: string[] } = {},
): Promise<{ processed: number; results: Array<{ jobType: string; subjectId: string; status: string }> }> {
  const maxJobs = options.maxJobs ?? 500;
  const results: Array<{ jobType: string; subjectId: string; status: string }> = [];
  await releaseExpiredLeases(db);
  while (results.length < maxJobs) {
    const jobs = await claimJobs(db, {
      batch: options.batch ?? 1,
      leaseMs: options.leaseMs ?? 30_000,
      ignoreSchedule: options.ignoreSchedule,
      jobTypes: options.jobTypes,
    });
    if (jobs.length === 0) break;
    for (const job of jobs) {
      const status = await runJob(db, registry, job);
      results.push({ jobType: job.jobType, subjectId: job.subjectId, status });
    }
  }
  return { processed: results.length, results };
}
