import { PrismaClient } from '@prisma/client';

// The transaction client type Prisma passes into $transaction callbacks
type PrismaTransactionClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

export type AuditParams = {
  actor: string;
  organizationId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: string;
  note?: string;
  requestId?: string;
  reasonCode?: string;
  submissionId?: string;
  submissionVersionId?: string;
  ledgerTxId?: string;
  jobId?: string;
  previousState?: string;
  resultingState?: string;
};

export async function createAuditEvent(tx: PrismaTransactionClient | PrismaClient, params: AuditParams): Promise<void> {
  await tx.auditEvent.create({
    data: {
      actor: params.actor,
      organizationId: params.organizationId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      outcome: params.outcome,
      note: params.note,
      requestId: params.requestId,
      reasonCode: params.reasonCode,
      submissionId: params.submissionId,
      submissionVersionId: params.submissionVersionId,
      ledgerTxId: params.ledgerTxId,
      jobId: params.jobId,
      previousState: params.previousState,
      resultingState: params.resultingState,
    },
  });
}
