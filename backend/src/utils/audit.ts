import { PrismaClient } from '@prisma/client';

// The transaction client type Prisma passes into $transaction callbacks
type PrismaTransactionClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

export async function createAuditEvent(
  tx: PrismaTransactionClient,
  params: {
    actor: string;
    organizationId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    outcome: string;
    note?: string;
  }
): Promise<void> {
  await tx.auditEvent.create({
    data: {
      actor: params.actor,
      organizationId: params.organizationId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      outcome: params.outcome,
      note: params.note,
    },
  });
}
