// Tracks one ledger write as a BusinessTransaction with LedgerTransaction attempts.
// Callers apply projections and call markCommitted inside one database transaction.
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { getGatewayConnection } from '../integrations/drunix/gateway';
import type { LedgerCall } from '../ports/ledger.port';

export type TrackedOutcome =
  | { outcome: 'VALID'; txId: string; result: any; attemptId: string }
  | { outcome: 'REJECTED'; code: string; message: string; txId?: string }
  | { outcome: 'UNKNOWN'; txId?: string; message: string };

export type TrackedCall = {
  operationId: string; type: string; assetId: string; call: Omit<LedgerCall, 'beforeSubmit'>;
  counterparties: string[]; userId?: string; organizationId?: string;
  amountMinor?: bigint; currency?: string; subjectType?: string; subjectId?: string;
};

export const statusUrl = (operationId: string) => `/api/transactions/${encodeURIComponent(operationId)}`;

function parse(payload: Buffer) {
  const text = payload.toString('utf8');
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

/**
 * Submits the call under the operation, or resubmits it to reconcile an earlier attempt.
 * Use only for calls the chaincode replays idempotently (same request returns the same result).
 */
export async function submitTracked(input: TrackedCall): Promise<TrackedOutcome> {
  const ledger = await getGatewayConnection();
  await prisma.businessTransaction.upsert({
    where: { id: input.operationId }, update: {},
    create: {
      id: input.operationId, type: input.type, reference: input.operationId, assetId: input.assetId,
      idempotencyKey: input.operationId, counterparties: input.counterparties, workflowState: 'PENDING',
      amountMinor: input.amountMinor, currency: input.currency ?? 'INR',
      subjectType: input.subjectType, subjectId: input.subjectId,
    },
  });
  const attempt = await prisma.$transaction(async (tx) => {
    const attempts = await tx.ledgerTransaction.count({ where: { businessTransactionId: input.operationId } });
    return tx.ledgerTransaction.create({ data: {
      businessTransactionId: input.operationId, assetId: input.assetId, attempt: attempts + 1,
      transactionFunction: `${input.call.contract}:${input.call.fn}`, channelId: ledger.channelId,
      chaincodeName: process.env.DRUNIX_CHAINCODE ?? 'trusted-asset', submittingOrg: input.organizationId ?? 'harvey',
      submittedByUserId: input.userId ?? 'worker', idempotencyKey: `${input.operationId}:${attempts + 1}`,
      submissionStatus: 'IN_FLIGHT', submittedAt: new Date(),
    } });
  });
  const outcome = await ledger.submit({
    ...input.call,
    beforeSubmit: async (txId) => {
      await prisma.ledgerTransaction.update({ where: { id: attempt.id }, data: { ledgerTransactionId: txId } });
    },
  });
  if (outcome.outcome === 'VALID') {
    return { outcome: 'VALID', txId: outcome.txId, result: parse(outcome.payload), attemptId: attempt.id };
  }
  const unknown = outcome.outcome === 'UNKNOWN';
  await prisma.$transaction([
    prisma.ledgerTransaction.update({ where: { id: attempt.id }, data: {
      ledgerTransactionId: outcome.txId, commitStatus: outcome.outcome, errorMessage: outcome.message.slice(0, 2000),
      validationCode: unknown ? undefined : outcome.code,
    } }),
    prisma.businessTransaction.update({ where: { id: input.operationId }, data: { workflowState: unknown ? 'PENDING' : 'REJECTED' } }),
  ]);
  if (unknown) return { outcome: 'UNKNOWN', txId: outcome.txId, message: outcome.message };
  return { outcome: 'REJECTED', code: outcome.code, message: outcome.message, txId: outcome.txId };
}

export async function markCommitted(
  tx: Prisma.TransactionClient, operationId: string, attemptId: string, txId: string, actor = 'worker',
) {
  await tx.ledgerTransaction.update({ where: { id: attemptId }, data: {
    ledgerTransactionId: txId, submissionStatus: 'SUBMITTED', commitStatus: 'VALID', committedAt: new Date(),
  } });
  await tx.businessTransaction.update({ where: { id: operationId }, data: {
    workflowState: 'COMPLETED', events: { create: { action: 'LEDGER_COMMITTED', actor, note: txId } },
  } });
}

/** Read-only chaincode query with the relay identity. */
export async function evaluate(contract: LedgerCall['contract'], fn: string, ...args: string[]) {
  const ledger = await getGatewayConnection();
  const outcome = await ledger.evaluate({ identity: 'relay', contract, fn, args });
  if (!outcome.ok) return { ok: false as const, code: outcome.code, message: outcome.message };
  return { ok: true as const, value: parse(outcome.payload) };
}
