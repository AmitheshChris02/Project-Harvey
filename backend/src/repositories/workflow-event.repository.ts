// Durable workflow events. The SSE stream reads these by cursor, so events survive restarts
// and are published only after the state change that caused them has committed.
import { toJson, type Db, type Tx } from '../lib/db';
import { createAuditEvent } from '../utils/audit';

export type WorkflowEventInput = {
  subjectType: string;
  subjectId: string;
  /** Organization IDs allowed to see the event. */
  organizationIds: string[];
  status: string;
  revision?: string;
  payload?: Record<string, unknown>;
};

export async function emitWorkflowEvent(tx: Tx, event: WorkflowEventInput): Promise<void> {
  await tx.workflowEvent.create({
    data: {
      subjectType: event.subjectType,
      subjectId: event.subjectId,
      organizationIds: [...new Set(event.organizationIds.filter(Boolean))],
      status: event.status,
      revision: event.revision ?? '0',
      payload: toJson(event.payload ?? {}),
    },
  });
}

export async function eventsAfter(db: Db, cursor: bigint, organizationId: string | null, limit = 200) {
  return db.workflowEvent.findMany({
    where: {
      id: { gt: cursor },
      ...(organizationId ? { organizationIds: { has: organizationId } } : {}),
    },
    orderBy: { id: 'asc' },
    take: limit,
  });
}

/** Records a state transition with its audit entry and workflow event in one call. */
export async function recordTransition(
  tx: Tx,
  input: {
    actor: string;
    organizationId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    previousState?: string | null;
    resultingState: string;
    reasonCode?: string | null;
    visibleTo: string[];
    revision?: string;
    payload?: Record<string, unknown>;
    requestId?: string;
    ledgerTxId?: string | null;
    submissionId?: string;
    submissionVersionId?: string;
    jobId?: string;
    outcome?: string;
  },
): Promise<void> {
  await createAuditEvent(tx, {
    actor: input.actor,
    organizationId: input.organizationId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    outcome: input.outcome ?? 'SUCCESS',
    previousState: input.previousState ?? undefined,
    resultingState: input.resultingState,
    reasonCode: input.reasonCode ?? undefined,
    requestId: input.requestId,
    ledgerTxId: input.ledgerTxId ?? undefined,
    submissionId: input.submissionId,
    submissionVersionId: input.submissionVersionId,
    jobId: input.jobId,
  });
  await emitWorkflowEvent(tx, {
    subjectType: input.resourceType,
    subjectId: input.resourceId,
    organizationIds: input.visibleTo,
    status: input.resultingState,
    revision: input.revision,
    payload: input.payload,
  });
}
