// Maturity and payout servicing for invoices and bonds, keyed by (assetId, paymentId):
// schedule projection -> T-1 record-date snapshot -> due on T -> Citi collection receipts ->
// payout batch (maker on relay, checker on a distinct Citi identity) -> per-holder payouts ->
// close each payment -> redeem after the last one. All ledger steps are replay-safe.
import type { OutboxMessage, Prisma, ScheduledPayment } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { PAYING_AGENT_ID } from '../config/rail';
import { getPaymentAdapter } from '../integrations/payments/simulator.adapter';
import { sha256Hex } from '../lib/crypto/digest';
import { utcDate, type PaymentSchedule } from '../lib/servicing/schedule';
import type { SignedReceipt } from '../ports/payment.port';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';
import { completeJob, enqueueJob, failJob, inMs, retryJob } from '../workers/jobs';
import { evaluate, markCommitted, statusUrl, submitTracked, type TrackedOutcome } from './ledger-call.service';
import { SubmissionError } from './submission.service';

type Tx = Prisma.TransactionClient;
type LedgerPayment = { assetId: string; paymentId: string; currency: string; collectedMinor: string; outstandingMinor: string; status: string; due: boolean; overdue: boolean };
type LedgerBatch = { assetId: string; paymentId: string; maker: string; checker: string; digest: string; items: Array<{ holderId: string; amountMinor: string; status: string }> | null };

export const JOBS = {
  SNAPSHOT: 'SERVICING_SNAPSHOT', DUE: 'SERVICING_DUE', COLLECTION: 'SERVICING_COLLECTION_CHECK',
  PREPARE: 'SERVICING_PAYOUT_PREPARE', PAYOUT: 'SERVICING_PAYOUT', CLOSE: 'SERVICING_CLOSE', REDEEM: 'SERVICING_REDEEM',
} as const;
const COLLECTION_RETRY_MS = Number(process.env.COLLECTION_RETRY_MS ?? 15 * 60_000);
const LEDGER_RETRY_MS = 30_000;
const TERMINAL_SETTLEMENTS = ['COMPLETED', 'CANCELLED', 'FUNDS_HOLD_FAILED', 'REJECTED', 'NEEDS_INVESTIGATION'];
const paymentKey = (assetId: string, paymentId: string) => ({ assetId_paymentId: { assetId, paymentId } });
const idArg = (assetId: string, paymentId: string) => JSON.stringify({ assetId, paymentId });
const subject = z.object({ assetId: z.string(), paymentId: z.string() }).passthrough();
const midnight = (date: string) => new Date(`${date}T00:00:00Z`);

async function partiesOf(assetId: string) {
  const asset = await prisma.asset.findUniqueOrThrow({ where: { assetId } });
  return [asset.originatorParticipantId, asset.counterpartyParticipantId ?? '', PAYING_AGENT_ID].filter(Boolean);
}

async function tracked(type: string, operationId: string, assetId: string, call: { fn: string; args: string[]; identity?: 'relay' | 'checker'; transient?: Record<string, Buffer> }, user?: AuthenticatedUser) {
  return submitTracked({
    operationId, type, assetId, counterparties: await partiesOf(assetId), userId: user?.id, organizationId: user?.organizationId,
    subjectType: 'ScheduledPayment', subjectId: operationId,
    call: { identity: call.identity ?? 'relay', contract: 'AssetContract', fn: call.fn, args: call.args, transient: call.transient },
  });
}

const paymentData = (p: LedgerPayment) => ({
  status: p.status, due: p.due, overdue: p.overdue, collectedMinor: BigInt(p.collectedMinor), outstandingMinor: BigInt(p.outstandingMinor),
});

/** Re-reads the ledger asset after writes that advance its version (snapshot, schedule, redemption). */
export async function refreshAsset(assetId: string) {
  const asset = await evaluate('QueryContract', 'ReadAsset', assetId);
  if (!asset.ok) return null;
  return { ledgerVersion: String(asset.value.ledgerVersion), ledgerState: String(asset.value.state) };
}

// ------------------------------------------------------------------ schedule projection

/** Upserts ScheduledPayment rows and their T-1 snapshot and due-date jobs from the ledger schedule. */
export async function projectSchedule(tx: Tx, assetId: string, currency: string, schedule: PaymentSchedule, ledgerTxId: string) {
  for (const p of schedule.payments) {
    const terms = {
      payerParticipantId: schedule.payerId, payingAgentId: schedule.agentId, collectionAccountRef: schedule.collectionAccount,
      kind: p.kind, currency, amountMinor: BigInt(p.amountMinor), recordDate: midnight(p.recordDate), dueDate: midnight(p.dueDate),
    };
    await tx.scheduledPayment.upsert({
      where: paymentKey(assetId, p.id), update: terms,
      create: { assetId, paymentId: p.id, ...terms, outstandingMinor: BigInt(p.amountMinor), ledgerTxId },
    });
    await enqueueJob(tx, { jobType: JOBS.SNAPSHOT, dedupeKey: `snapshot:${assetId}:${p.id}`, subjectId: assetId,
      payload: { assetId, paymentId: p.id }, at: midnight(p.recordDate) });
    await enqueueJob(tx, { jobType: JOBS.DUE, dedupeKey: `due:${assetId}:${p.id}`, subjectId: assetId,
      payload: { assetId, paymentId: p.id }, at: midnight(p.dueDate) });
  }
}

export async function readPaymentSchedule(assetId: string): Promise<PaymentSchedule | null> {
  const read = await evaluate('QueryContract', 'ReadPaymentSchedule', assetId);
  if (!read.ok) {
    if (read.code === 'ERR_SCHEDULE_NOT_FOUND') return null;
    throw new SubmissionError(503, read.code, 'Could not read the ledger payment schedule');
  }
  return read.value as PaymentSchedule;
}

// ------------------------------------------------------------------ T-1 record-date snapshot

export async function runSnapshot(job: OutboxMessage) {
  const { assetId, paymentId } = subject.parse(job.payload);
  const payment = await prisma.scheduledPayment.findUnique({ where: paymentKey(assetId, paymentId) });
  if (!payment) return failJob(prisma, job, 'PAYMENT_NOT_FOUND');
  // Reconcile in-flight settlements first: the ledger freezes transfers from the record date,
  // so pending purchases either complete before it or are cancelled by the settlement worker.
  const inflight = await prisma.settlementWorkflow.count({
    where: { state: { notIn: TERMINAL_SETTLEMENTS }, purchase: { assetId } },
  });
  if (inflight && job.attempts < 20) return retryJob(prisma, job, 'SETTLEMENTS_RECONCILING', inMs(LEDGER_RETRY_MS));
  const outcome = await tracked('RECORD_DATE_SNAPSHOT', `snapshot:${assetId}:${paymentId}`, assetId,
    { fn: 'TakeRecordDateSnapshot', args: [idArg(assetId, paymentId)] });
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') {
    if (outcome.code === 'ERR_BEFORE_RECORD_DATE') return retryJob(prisma, job, outcome.code, inMs(LEDGER_RETRY_MS));
    return failJob(prisma, job, outcome.code);
  }
  const snapshot = outcome.result as { totalUnits: string; holders: Array<{ holderId: string; units: string }> | null };
  const asset = await refreshAsset(assetId);
  // The contract reads holdings at execution time; transfers were frozen since the record date,
  // so a late run still reflects record-date holdings. Lateness is recorded, not hidden.
  const late = utcDate(new Date()) > utcDate(payment.recordDate);
  await prisma.$transaction(async (tx) => {
    await tx.recordDateSnapshot.upsert({
      where: paymentKey(assetId, paymentId), update: {},
      create: { assetId, paymentId, totalUnits: BigInt(snapshot.totalUnits), ledgerTxId: outcome.txId,
        entries: { create: (snapshot.holders ?? []).map((h) => ({ holderParticipantId: h.holderId, units: BigInt(h.units) })) } },
    });
    if (asset) await tx.asset.update({ where: { assetId }, data: asset });
    await createAuditEvent(tx, { actor: 'servicing-scheduler', organizationId: PAYING_AGENT_ID, action: 'RECORD_DATE_SNAPSHOT',
      resourceType: 'ScheduledPayment', resourceId: `${assetId}:${paymentId}`, outcome: late ? 'LATE_RUN' : 'ON_TIME',
      note: late ? `Snapshot ran after record date ${utcDate(payment.recordDate)} under the ledger transfer freeze` : undefined });
    await markCommitted(tx, `snapshot:${assetId}:${paymentId}`, outcome.attemptId, outcome.txId);
    await completeJob(tx, job);
  });
}

// ------------------------------------------------------------------ due on T

async function markDue(assetId: string, paymentId: string, suffix: string): Promise<TrackedOutcome> {
  return tracked('PAYMENT_DUE', `due:${assetId}:${paymentId}:${suffix}`, assetId, { fn: 'MarkPaymentDue', args: [idArg(assetId, paymentId)] });
}

async function applyPayment(tx: Tx, p: LedgerPayment) {
  return tx.scheduledPayment.update({ where: paymentKey(p.assetId, p.paymentId), data: paymentData(p) });
}

export async function runDue(job: OutboxMessage) {
  const { assetId, paymentId } = subject.parse(job.payload);
  const outcome = await markDue(assetId, paymentId, 'due');
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') {
    if (outcome.code === 'ERR_BEFORE_DUE_DATE') return retryJob(prisma, job, outcome.code, inMs(LEDGER_RETRY_MS));
    return failJob(prisma, job, outcome.code);
  }
  await prisma.$transaction(async (tx) => {
    const row = await applyPayment(tx, outcome.result as LedgerPayment);
    await markCommitted(tx, `due:${assetId}:${paymentId}:due`, outcome.attemptId, outcome.txId);
    await enqueueJob(tx, { jobType: JOBS.COLLECTION, dedupeKey: `collection:${assetId}:${paymentId}`, subjectId: assetId, payload: { assetId, paymentId } });
    if (row.outstandingMinor === 0n) await queuePrepare(tx, assetId, paymentId, null);
    await completeJob(tx, job);
  });
}

// ------------------------------------------------------------------ collections (scheduler and Citi desk share this)

function queuePrepare(tx: Tx, assetId: string, paymentId: string, makerUserId: string | null) {
  return enqueueJob(tx, { jobType: JOBS.PREPARE, dedupeKey: `prepare:${assetId}:${paymentId}`, subjectId: assetId,
    payload: { assetId, paymentId, makerUserId } });
}

/** Records one signed collection receipt with RecordPayerFunding. Idempotent per receipt reference. */
export async function recordCollection(receipt: SignedReceipt, payment: ScheduledPayment, user?: AuthenticatedUser) {
  const r = receipt.payload;
  if (receipt.purpose !== 'COLLECTION' || r.assetId !== payment.assetId || r.paymentId !== payment.paymentId ||
      r.account !== payment.collectionAccountRef || r.currency !== payment.currency || r.partyId !== payment.payerParticipantId ||
      r.agentId !== payment.payingAgentId || !/^[1-9][0-9]*$/.test(r.amountMinor ?? '')) {
    throw new SubmissionError(422, 'RECEIPT_MISMATCH', 'The receipt does not match the scheduled payment, collection account, payer or currency');
  }
  const stored = await prisma.paymentReceipt.findUnique({ where: { providerId_reference: { providerId: payment.payingAgentId, reference: receipt.reference } } });
  if (!stored) throw new SubmissionError(404, 'RECEIPT_NOT_FOUND', 'The adapter has no such receipt');
  const prior = await prisma.collectionReceipt.findUnique({ where: { receiptId: stored.id } });
  const summary = async (ledgerTxId: string | null) => {
    const current = await prisma.scheduledPayment.findUniqueOrThrow({ where: paymentKey(payment.assetId, payment.paymentId) });
    return { status: 200, body: { receiptReference: receipt.reference, collectedMinor: r.amountMinor,
      outstandingMinor: current.outstandingMinor.toString(), fundingStatus: current.status, ledgerTxId } };
  };
  if (prior?.status === 'RECORDED') return summary(prior.ledgerTxId);
  if (prior && (prior.assetId !== payment.assetId || prior.paymentId !== payment.paymentId)) {
    throw new SubmissionError(409, 'RECEIPT_REUSED', 'This receipt was already used for another payment');
  }
  if (!prior && BigInt(r.amountMinor) > payment.outstandingMinor) {
    throw new SubmissionError(422, 'ERR_EXCESS_COLLECTION', 'The receipt exceeds the outstanding balance');
  }
  await prisma.collectionReceipt.upsert({
    where: { receiptId: stored.id }, update: {},
    create: { receiptId: stored.id, assetId: payment.assetId, paymentId: payment.paymentId, amountMinor: BigInt(r.amountMinor), status: 'PENDING_LEDGER' },
  });
  const operationId = `collect:${payment.payingAgentId}:${receipt.reference}`;
  const outcome = await tracked('PAYER_FUNDING', operationId, payment.assetId, {
    fn: 'RecordPayerFunding', args: [JSON.stringify({ assetId: payment.assetId, paymentId: payment.paymentId, proofHash: sha256Hex(receipt.envelope) })],
    transient: { servicingReceipt: receipt.envelope },
  }, user);
  if (outcome.outcome === 'UNKNOWN') return { status: 202, body: { operationId, status: 'UNKNOWN', statusUrl: statusUrl(operationId) } };
  if (outcome.outcome === 'REJECTED') {
    await prisma.collectionReceipt.update({ where: { receiptId: stored.id }, data: { status: 'REJECTED' } });
    throw new SubmissionError(409, outcome.code, 'The ledger rejected the collection receipt');
  }
  await prisma.$transaction(async (tx) => {
    const row = await applyPayment(tx, outcome.result as LedgerPayment);
    await tx.collectionReceipt.update({ where: { receiptId: stored.id }, data: { status: 'RECORDED', ledgerTxId: outcome.txId } });
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId, user?.id);
    if (row.outstandingMinor === 0n && row.due) await queuePrepare(tx, row.assetId, row.paymentId, user?.id ?? null);
    await createAuditEvent(tx, { actor: user?.id ?? 'servicing-scheduler', organizationId: user?.organizationId ?? PAYING_AGENT_ID,
      action: 'PAYER_FUNDING_RECORDED', resourceType: 'ScheduledPayment', resourceId: `${row.assetId}:${row.paymentId}`, outcome: row.status });
  });
  return summary(outcome.txId);
}

/** Scheduler: queries the adapter for receipts, records new ones, and retries until fully funded. */
export async function runCollectionCheck(job: OutboxMessage) {
  const { assetId, paymentId } = subject.parse(job.payload);
  let payment = await prisma.scheduledPayment.findUnique({ where: paymentKey(assetId, paymentId) });
  if (!payment || payment.status === 'CLOSED') return completeJob(prisma, job);
  const receipts = await getPaymentAdapter().collectionReceipts(payment.payingAgentId, payment.collectionAccountRef, assetId, paymentId);
  for (const receipt of receipts) {
    try {
      await recordCollection(receipt, payment);
    } catch (error) {
      if (!(error instanceof SubmissionError)) throw error;
      // Mismatched or rejected receipts stay in Citi's exceptions queue.
    }
    payment = await prisma.scheduledPayment.findUniqueOrThrow({ where: paymentKey(assetId, paymentId) });
  }
  if (payment.outstandingMinor === 0n) return completeJob(prisma, job);
  if (utcDate(new Date()) > utcDate(payment.dueDate) && !payment.overdue) {
    const outcome = await markDue(assetId, paymentId, 'overdue');
    if (outcome.outcome === 'VALID') {
      await prisma.$transaction(async (tx) => {
        await applyPayment(tx, outcome.result as LedgerPayment);
        await markCommitted(tx, `due:${assetId}:${paymentId}:overdue`, outcome.attemptId, outcome.txId);
      });
    }
  }
  // No cash or partial cash: the obligation stays outstanding; look again later for late funds.
  await retryJob(prisma, job, payment.collectedMinor ? 'PARTIALLY_FUNDED' : 'AWAITING_FUNDS', inMs(COLLECTION_RETRY_MS));
}

// ------------------------------------------------------------------ payout batch

export async function runPrepare(job: OutboxMessage) {
  const { assetId, paymentId, makerUserId } = subject.extend({ makerUserId: z.string().nullable().optional() }).parse(job.payload);
  const operationId = `prepare:${assetId}:${paymentId}`;
  const outcome = await tracked('PAYOUT_PREPARE', operationId, assetId, { fn: 'PreparePayoutBatch', args: [idArg(assetId, paymentId)] });
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') return failJob(prisma, job, outcome.code);
  const batch = outcome.result as LedgerBatch;
  await prisma.$transaction(async (tx) => {
    await tx.payoutBatch.upsert({
      where: paymentKey(assetId, paymentId), update: {},
      create: { assetId, paymentId, digest: batch.digest, maker: batch.maker, makerUserId: makerUserId ?? null, status: 'PREPARED', ledgerTxId: outcome.txId,
        items: { create: (batch.items ?? []).map((i) => ({ holderParticipantId: i.holderId, amountMinor: BigInt(i.amountMinor), status: i.status })) } },
    });
    await tx.scheduledPayment.update({ where: paymentKey(assetId, paymentId), data: { status: 'PAYOUT_PREPARED' } });
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId);
    await completeJob(tx, job);
  });
}

export async function approveBatch(user: AuthenticatedUser, assetId: string, paymentId: string, digest: string) {
  const batch = await prisma.payoutBatch.findUnique({ where: paymentKey(assetId, paymentId), include: { items: true } });
  if (!batch) throw new SubmissionError(404, 'BATCH_NOT_FOUND', 'Payout batch not found');
  if (batch.status !== 'PREPARED') {
    return { status: 200, body: { assetId, paymentId, status: batch.status, checker: batch.checker, ledgerTxId: batch.ledgerTxId } };
  }
  if (batch.makerUserId === user.id) throw new SubmissionError(403, 'MAKER_CHECKER', 'The maker cannot approve their own batch');
  if (batch.digest !== digest) throw new SubmissionError(409, 'STALE_DIGEST', 'Reload the batch: the digest does not match');
  const operationId = `approve:${assetId}:${paymentId}`;
  const outcome = await tracked('PAYOUT_APPROVE', operationId, assetId,
    { fn: 'ApprovePayoutBatch', identity: 'checker', args: [idArg(assetId, paymentId), digest] }, user);
  if (outcome.outcome === 'UNKNOWN') return { status: 202, body: { operationId, status: 'UNKNOWN', statusUrl: statusUrl(operationId) } };
  if (outcome.outcome === 'REJECTED') throw new SubmissionError(outcome.code === 'ERR_INVALID_BATCH_APPROVAL' ? 409 : 422, outcome.code, 'The ledger rejected the approval');
  const approved = outcome.result as LedgerBatch;
  await prisma.$transaction(async (tx) => {
    // Conditional update: a replayed approval cannot enqueue a second disbursement.
    const moved = await tx.payoutBatch.updateMany({ where: { assetId, paymentId, status: 'PREPARED' },
      data: { status: 'APPROVED', checker: approved.checker, checkerUserId: user.id, ledgerTxId: outcome.txId } });
    if (moved.count) {
      for (const item of batch.items.filter((i) => i.status === 'PENDING')) {
        await enqueueJob(tx, { jobType: JOBS.PAYOUT, dedupeKey: `payout:${item.id}:1`, subjectId: assetId, payload: { payoutItemId: item.id, attempt: 1 } });
      }
      if (batch.items.every((i) => i.status === 'ZERO')) await queueClose(tx, assetId, paymentId);
    }
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId, user.id);
  });
  return { status: 200, body: { assetId, paymentId, status: 'APPROVED', checker: approved.checker, ledgerTxId: outcome.txId } };
}

const queueClose = (tx: Tx, assetId: string, paymentId: string) =>
  enqueueJob(tx, { jobType: JOBS.CLOSE, dedupeKey: `close:${assetId}:${paymentId}`, subjectId: assetId, payload: { assetId, paymentId } });

export async function runPayout(job: OutboxMessage) {
  const { payoutItemId, attempt } = z.object({ payoutItemId: z.string(), attempt: z.number().int().positive() }).parse(job.payload);
  const item = await prisma.payoutItem.findUnique({ where: { id: payoutItemId }, include: { batch: { include: { payment: true } } } });
  if (!item || item.status === 'PAID' || item.status === 'ZERO') return completeJob(prisma, job);
  const { batch } = item;
  const payment = batch.payment;
  const key = `payout:${item.assetId}:${item.paymentId}:${item.holderParticipantId}:${attempt}`;
  // Idempotent per item attempt: after a restart the adapter returns the original receipt.
  const receipt = await getPaymentAdapter().payout({
    idempotencyKey: key, payoutItemId, assetId: item.assetId, paymentId: item.paymentId, holderId: item.holderParticipantId,
    agentId: payment.payingAgentId, account: payment.collectionAccountRef, amountMinor: item.amountMinor.toString(),
    currency: payment.currency, batchDigest: batch.digest,
  });
  const outcome = await tracked('PAYOUT_STATUS', key, item.assetId, {
    fn: 'RecordPayoutStatus', args: [JSON.stringify({ assetId: item.assetId, paymentId: item.paymentId, proofHash: sha256Hex(receipt.envelope) })],
    transient: { servicingReceipt: receipt.envelope },
  });
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') return failJob(prisma, job, outcome.code);
  const ledgerBatch = outcome.result as LedgerBatch;
  await prisma.$transaction(async (tx) => {
    for (const i of ledgerBatch.items ?? []) {
      await tx.payoutItem.update({ where: { assetId_paymentId_holderParticipantId: { assetId: item.assetId, paymentId: item.paymentId, holderParticipantId: i.holderId } },
        data: { status: i.status, ...(i.holderId === item.holderParticipantId ? { ledgerTxId: outcome.txId } : {}) } });
    }
    const done = (ledgerBatch.items ?? []).every((i) => i.status === 'PAID' || i.status === 'ZERO');
    await tx.payoutBatch.update({ where: paymentKey(item.assetId, item.paymentId),
      data: { status: done ? 'PAID' : (ledgerBatch.items ?? []).some((i) => i.status === 'FAILED') ? 'PARTIALLY_FAILED' : 'APPROVED' } });
    if (done) await queueClose(tx, item.assetId, item.paymentId);
    await markCommitted(tx, key, outcome.attemptId, outcome.txId);
    await completeJob(tx, job);
  });
}

/** Citi desk retry: re-dispatches FAILED items with a new attempt; PAID items are never repeated. */
export async function retryFailedPayouts(user: AuthenticatedUser, assetId: string, paymentId: string) {
  const failed = await prisma.payoutItem.findMany({ where: { assetId, paymentId, status: { in: ['FAILED', 'UNKNOWN'] } }, include: { operations: true } });
  await prisma.$transaction(async (tx) => {
    for (const item of failed) {
      const attempt = item.operations.length + 1;
      await tx.payoutItem.update({ where: { id: item.id }, data: { status: 'RETRY_PENDING' } });
      await enqueueJob(tx, { jobType: JOBS.PAYOUT, dedupeKey: `payout:${item.id}:${attempt}`, subjectId: assetId, payload: { payoutItemId: item.id, attempt } });
    }
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'PAYOUT_RETRY',
      resourceType: 'PayoutBatch', resourceId: `${assetId}:${paymentId}`, outcome: String(failed.length) });
  });
  return { assetId, paymentId, retried: failed.length };
}

// ------------------------------------------------------------------ close and redeem

export async function runClose(job: OutboxMessage) {
  const { assetId, paymentId } = subject.parse(job.payload);
  const operationId = `close:${assetId}:${paymentId}`;
  const outcome = await tracked('PAYMENT_CLOSE', operationId, assetId, { fn: 'CloseScheduledPayment', args: [idArg(assetId, paymentId)] });
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') return failJob(prisma, job, outcome.code);
  await prisma.$transaction(async (tx) => {
    await applyPayment(tx, outcome.result as LedgerPayment);
    const open = await tx.scheduledPayment.count({ where: { assetId, status: { not: 'CLOSED' } } });
    // An intermediate coupon closes while later obligations remain open.
    if (open === 0) await enqueueJob(tx, { jobType: JOBS.REDEEM, dedupeKey: `redeem:${assetId}`, subjectId: assetId, payload: { assetId } });
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId);
    await completeJob(tx, job);
  });
}

export async function runRedeem(job: OutboxMessage) {
  const { assetId } = z.object({ assetId: z.string() }).parse(job.payload);
  const operationId = `redeem:${assetId}`;
  const outcome = await tracked('ASSET_REDEEM', operationId, assetId, { fn: 'RedeemAsset', args: [assetId] });
  if (outcome.outcome === 'UNKNOWN') return retryJob(prisma, job, 'LEDGER_OUTCOME_UNKNOWN', inMs(LEDGER_RETRY_MS));
  if (outcome.outcome === 'REJECTED') return failJob(prisma, job, outcome.code);
  const asset = outcome.result as { state: string; ledgerVersion: string };
  await prisma.$transaction(async (tx) => {
    await tx.asset.update({ where: { assetId }, data: { ledgerState: asset.state, ledgerVersion: asset.ledgerVersion, ledgerTxId: outcome.txId } });
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId);
    await completeJob(tx, job);
  });
}

export const servicingHandlers: Record<string, (job: OutboxMessage) => Promise<void>> = {
  [JOBS.SNAPSHOT]: runSnapshot, [JOBS.DUE]: runDue, [JOBS.COLLECTION]: runCollectionCheck, [JOBS.PREPARE]: runPrepare,
  [JOBS.PAYOUT]: runPayout, [JOBS.CLOSE]: runClose, [JOBS.REDEEM]: runRedeem,
};
