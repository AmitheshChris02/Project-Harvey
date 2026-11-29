import type { Prisma } from '@prisma/client';
import { EventEmitter } from 'node:events';
import { Client } from 'pg';
import type { SubmissionScope } from '../repositories/submission.repository';

export type SubmissionChange = SubmissionScope & { id: string; revision: number; status: string };
const channel = 'harvey_submission_changes';
const events = new EventEmitter();
events.setMaxListeners(0);

export async function publishSubmissionChange(tx: Prisma.TransactionClient, change: SubmissionChange): Promise<void> {
  // PostgreSQL delivers the notification only if this transaction commits.
  await tx.$queryRaw`SELECT pg_notify(${channel}, ${JSON.stringify(change)})::text`;
}

let listening: Promise<void> | undefined;

async function connect(): Promise<void> {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  const lost = () => {
    listening = undefined;
    events.emit('disconnect');
    void client.end().catch(() => {});
  };
  client.once('error', lost);
  client.on('notification', ({ payload }) => {
    if (!payload) return;
    let change: SubmissionChange;
    try {
      change = JSON.parse(payload);
    } catch {
      return;
    }
    if (change && typeof change.id === 'string' && typeof change.channelId === 'string' &&
        typeof change.originatorParticipantId === 'string' && typeof change.revision === 'number' &&
        typeof change.status === 'string') events.emit('change', change);
  });
  try {
    await client.connect();
    await client.query('LISTEN harvey_submission_changes');
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
}

export async function subscribeToWorkflow(
  change: (event: SubmissionChange) => void,
  disconnected: () => void,
): Promise<() => void> {
  listening ??= connect().catch((error: unknown) => {
    listening = undefined;
    throw error;
  });
  await listening;
  events.on('change', change);
  events.on('disconnect', disconnected);
  return () => {
    events.off('change', change);
    events.off('disconnect', disconnected);
  };
}
