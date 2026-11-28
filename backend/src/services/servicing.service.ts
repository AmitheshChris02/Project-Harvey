// Servicing (plan section 7.4): record-date snapshot → due → payer collection → payout batch
// (maker on the relay identity, checker on the checker identity and a different user) → per-holder
// payouts → close payment → redeem after the last payment.
import type { LedgerOperation } from '@prisma/client';
import type { AppConfig } from '../config/env';
import { servicing as calls } from '../integrations/drunix/calls';
import type { LedgerAsset, PayoutBatch, PaymentSchedule, RecordSnapshot, ScheduledPayment } from '../integrations/drunix/types';
import { sha256Hex } from '../lib/crypto/digest';
import { toHttp, toJson, type Db, type Tx } from '../lib/db';
import { requirePermission, type Actor } from '../lib/http/actor';
import { conflict, forbidden, notFound, unprocessable } from '../lib/http/errors';
import { isReference } from '../lib/ledger/patterns';
import { parseQuantity } from '../lib/money';
import { dateOnly } from '../lib/time';
import type { PaymentPort } from '../ports/payment.port';
import { enqueueJob } from '../repositories/outbox.repository';
import { recordTransition } from '../repositories/workflow-event.repository';
import type { JobRegistry } from '../workers/runner';
import type { AssetActionService } from './asset-action.service';
import type { LedgerOperationService } from './ledger-operation.service';
import type { ProjectionService } from './projection.service';

export const PAYOUT_EXECUTE = 'PAYOUT_EXECUTE';

type Deps = {
  db: Db;
  config: AppConfig;
  ledgerOps: LedgerOperationService;
  projections: ProjectionService;
  assetActions: AssetActionService;
  payments: PaymentPort;
  jobs: JobRegistry;
};

export class ServicingService {
  /** Test and demo hook: holders whose next payout the simulated bank should fail. */
  readonly failNextPayoutFor = new Set<string>();

  constructor(private readonly deps: Deps) {
    const { ledgerOps, jobs } = deps;
    ledgerOps.onCommit('servicing.snapshot', (tx, op, r) => this.onSnapshot(tx, op, r as RecordSnapshot));
    ledgerOps.onCommit('servicing.due', (tx, op, r) => this.onPayment(tx, op, r as ScheduledPayment, 'PAYMENT_DUE'));
    ledgerOps.onCommit('servicing.funded', (tx, op, r) => this.onFunded(tx, op, r as ScheduledPayment));
    ledgerOps.onReject('servicing.fundingRejected', (tx, op, code) => this.onFundingRejected(tx, op, code));
    ledgerOps.onCommit('servicing.prepared', (tx, op, r) => this.onPrepared(tx, op, r as PayoutBatch));
    ledgerOps.onCommit('servicing.approved', (tx, op, r) => this.onApproved(tx, op, r as PayoutBatch));
    ledgerOps.onCommit('servicing.payoutRecorded', (tx, op, r) => this.onPayoutRecorded(tx, op, r as PayoutBatch));
    ledgerOps.onCommit('servicing.closed', (tx, op, r) => this.onClosed(tx, op, r as ScheduledPayment));
    ledgerOps.onCommit('servicing.redeemed', (tx, op, r) => this.onRedeemed(tx, op, r as LedgerAsset));
    for (const name of ['servicing.rejected']) ledgerOps.onReject(name, (tx, op, code) => this.onStepRejected(tx, op, code));
    jobs.register(PAYOUT_EXECUTE, (job) => this.runPayout(job.payload as { assetId: string; paymentId: string; holderId: string }));
  }

  private get db() {
    return this.deps.db;
  }

  private async schedule(assetId: string): Promise<PaymentSchedule> {
    const asset = await this.db.asset.findUnique({ where: { assetId } });
    if (!asset?.schedule) throw notFound('SCHEDULE_NOT_FOUND');
    return asset.schedule as unknown as PaymentSchedule;
  }

  private async op(tx: Tx | Db, baseId: string, call: ReturnType<typeof calls.takeSnapshot>, subject: { assetId: string; paymentId?: string }, onCommit: string, context: Record<string, unknown> = {}, identity: 'relay' | 'checker' = 'relay') {
    // A rejected attempt (for example the scheduler ran ahead of ledger time) gets a fresh ID so a
    // later tick can retry; a pending or committed one is reused, which makes ticks idempotent.
    const previous = await tx.ledgerOperation.findMany({ where: { id: { startsWith: baseId } }, orderBy: { createdAt: 'desc' }, take: 1 });
    const id = previous[0]?.status === 'INVALID' ? `${baseId}:retry:${Date.now()}` : previous[0]?.id ?? baseId;
    const run = async (t: Tx) =>
      this.deps.ledgerOps.enqueue(t, {
        id, call: { identity, ...call }, subjectType: 'ScheduledPayment', subjectId: `${subject.assetId}:${subject.paymentId ?? ''}`,
        onCommit, onReject: 'servicing.rejected', context: { ...subject, ...context, visibleTo: await this.deps.assetActions.visibleTo(subject.assetId) }, createdBy: 'servicing',
      });
    if ('$transaction' in tx) await (tx as Db).$transaction(run);
    else await run(tx as Tx);
  }

  // ------------------------------------------------------------------ scheduler

  /**
   * Advances every open payment as of a ledger date: takes snapshots on or after the record date and
   * marks payments due on or after the due date. Safe to run repeatedly (deterministic operation IDs).
   */
  async tick(asOf: Date): Promise<{ snapshots: number; due: number }> {
    const today = dateOnly(asOf);
    const payments = await this.db.scheduledPaymentProjection.findMany({ where: { status: { not: 'CLOSED' } } });
    let snapshots = 0;
    let due = 0;
    for (const p of payments) {
      const asset = await this.db.asset.findUnique({ where: { assetId: p.assetId } });
      if (!asset || asset.ledgerVersion == null || asset.chainState === 'REDEEMED') continue;
      if (!p.snapshotTaken && today >= p.recordDate) {
        await this.op(this.db, `snapshot:${p.assetId}:${p.paymentId}`, calls.takeSnapshot({ assetId: p.assetId, paymentId: p.paymentId }), p, 'servicing.snapshot');
        snapshots += 1;
      }
      const overdueCandidate = today > p.dueDate && p.outstandingMinor > 0n && !p.overdue;
      if (today >= p.dueDate && (!p.due || overdueCandidate)) {
        await this.op(this.db, `due:${p.assetId}:${p.paymentId}:${overdueCandidate ? 'overdue' : 'due'}`, calls.markPaymentDue({ assetId: p.assetId, paymentId: p.paymentId }), p, 'servicing.due');
        due += 1;
      }
    }
    return { snapshots, due };
  }

  private async onSnapshot(tx: Tx, op: LedgerOperation, snapshot: RecordSnapshot) {
    const { assetId, paymentId, visibleTo } = op.context as { assetId: string; paymentId: string; visibleTo: string[] };
    await tx.scheduledPaymentProjection.update({ where: { assetId_paymentId: { assetId, paymentId } }, data: { snapshotTaken: true } });
    await this.deps.projections.queue(tx, { assetId }, `snapshot:${assetId}:${paymentId}`);
    await recordTransition(tx, {
      actor: 'ledger', organizationId: visibleTo[0], action: 'RECORD_DATE_SNAPSHOT', resourceType: 'ScheduledPayment', resourceId: `${assetId}:${paymentId}`,
      resultingState: 'SNAPSHOT_TAKEN', visibleTo, payload: { holders: snapshot.holders?.length ?? 0, totalUnits: snapshot.totalUnits },
    });
  }

  private async applyPayment(tx: Tx, p: ScheduledPayment) {
    await tx.scheduledPaymentProjection.update({
      where: { assetId_paymentId: { assetId: p.assetId, paymentId: p.paymentId } },
      data: { status: p.status, due: p.due, overdue: p.overdue, collectedMinor: BigInt(p.collectedMinor), outstandingMinor: BigInt(p.outstandingMinor) },
    });
  }

  private async onPayment(tx: Tx, op: LedgerOperation, p: ScheduledPayment, action: string) {
    const { visibleTo } = op.context as { visibleTo: string[] };
    await this.applyPayment(tx, p);
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action, resourceType: 'ScheduledPayment', resourceId: `${p.assetId}:${p.paymentId}`, resultingState: p.status, visibleTo });
  }

  // ------------------------------------------------------------------ collection

  async collect(actor: Actor, input: { assetId: string; paymentId: string; amountMinor: string; reference: string }) {
    requirePermission(actor, 'operations:servicing');
    if (!isReference(input.reference)) throw unprocessable('INVALID_REFERENCE');
    const amount = parseQuantity(input.amountMinor);
    const schedule = await this.schedule(input.assetId);
    const payment = await this.db.scheduledPaymentProjection.findUnique({ where: { assetId_paymentId: { assetId: input.assetId, paymentId: input.paymentId } } });
    if (!payment) throw notFound('PAYMENT_NOT_FOUND');
    if (amount > payment.outstandingMinor) throw conflict('ERR_EXCESS_COLLECTION', `Outstanding is ${payment.outstandingMinor}`);
    const existing = await this.db.collectionReceipt.findUnique({ where: { reference: input.reference } });
    if (existing) {
      if (existing.amountMinor !== amount || existing.assetId !== input.assetId || existing.paymentId !== input.paymentId) throw conflict('ERR_RECEIPT_REUSED', 'This bank reference was already used for different funds');
      return toHttp({ reference: existing.reference, status: existing.status });
    }
    const result = await this.deps.payments.collect({
      assetId: input.assetId, paymentId: input.paymentId, payerId: schedule.payerId, agentId: schedule.agentId, account: schedule.collectionAccount,
      amountMinor: amount.toString(), currency: 'INR', reference: input.reference,
    });
    if (result.status !== 'POSTED') throw conflict('PAYER_FUNDS_UNAVAILABLE', 'The payer account cannot fund this collection');
    const proofHash = sha256Hex(result.envelope);
    await this.db.$transaction(async (tx) => {
      await tx.collectionReceipt.create({
        data: { assetId: input.assetId, paymentId: input.paymentId, reference: input.reference, amountMinor: amount, currency: 'INR', payerParticipantId: schedule.payerId, receiptBytes: result.envelope, proofHash: Buffer.from(proofHash, 'hex'), status: 'PENDING_LEDGER', createdBy: actor.userId },
      });
      await this.deps.ledgerOps.enqueue(tx, {
        id: `collect:${input.reference}`,
        call: { identity: 'relay', ...calls.recordPayerFunding({ assetId: input.assetId, paymentId: input.paymentId, proofHash }, result.envelope) },
        subjectType: 'ScheduledPayment', subjectId: `${input.assetId}:${input.paymentId}`, onCommit: 'servicing.funded', onReject: 'servicing.fundingRejected',
        context: { assetId: input.assetId, paymentId: input.paymentId, reference: input.reference, actorUserId: actor.userId, visibleTo: await this.deps.assetActions.visibleTo(input.assetId) },
        createdBy: actor.userId,
      });
    });
    return toHttp({ reference: input.reference, status: 'PENDING_LEDGER', operationId: `collect:${input.reference}` });
  }

  private async onFunded(tx: Tx, op: LedgerOperation, p: ScheduledPayment) {
    const { reference } = op.context as { reference: string };
    await tx.collectionReceipt.update({ where: { reference }, data: { status: 'RECORDED' } });
    await this.onPayment(tx, op, p, 'PAYER_FUNDING_RECORDED');
  }

  private async onFundingRejected(tx: Tx, op: LedgerOperation, code: string) {
    const { reference, assetId, paymentId } = op.context as { reference: string; assetId: string; paymentId: string };
    await tx.collectionReceipt.update({ where: { reference }, data: { status: 'REJECTED' } });
    // The simulated bank already moved the money; the mismatch needs an operator.
    await tx.discrepancy.create({ data: { kind: 'COLLECTION_REJECTED', subjectType: 'ScheduledPayment', subjectId: `${assetId}:${paymentId}`, details: toJson({ reference, code }) } });
  }

  // ------------------------------------------------------------------ payout batch (maker / checker)

  async prepare(actor: Actor, assetId: string, paymentId: string) {
    requirePermission(actor, 'operations:servicing');
    const payment = await this.db.scheduledPaymentProjection.findUnique({ where: { assetId_paymentId: { assetId, paymentId } } });
    if (!payment) throw notFound('PAYMENT_NOT_FOUND');
    if (!payment.due || payment.outstandingMinor !== 0n) throw conflict('ERR_PAYMENT_NOT_DUE_OR_FUNDED', 'The payment must be due and fully funded');
    const id = `prepare:${assetId}:${paymentId}`;
    await this.op(this.db, id, calls.preparePayoutBatch({ assetId, paymentId }), { assetId, paymentId }, 'servicing.prepared', { actorUserId: actor.userId });
    return { operationId: id, status: 'PENDING', statusUrl: `/api/assets/${assetId}/servicing` };
  }

  private async onPrepared(tx: Tx, op: LedgerOperation, batch: PayoutBatch) {
    const { actorUserId, visibleTo } = op.context as { actorUserId: string; visibleTo: string[] };
    await tx.payoutBatchProjection.upsert({
      where: { assetId_paymentId: { assetId: batch.assetId, paymentId: batch.paymentId } },
      update: { digest: batch.digest, maker: batch.maker, items: toJson(batch.items ?? []) },
      create: { assetId: batch.assetId, paymentId: batch.paymentId, digest: batch.digest, maker: batch.maker, items: toJson(batch.items ?? []), preparedByUserId: actorUserId },
    });
    await recordTransition(tx, { actor: actorUserId, organizationId: visibleTo[0], action: 'PAYOUT_PREPARED', resourceType: 'ScheduledPayment', resourceId: `${batch.assetId}:${batch.paymentId}`, resultingState: 'PAYOUT_PREPARED', visibleTo, payload: { digest: batch.digest } });
  }

  async approve(actor: Actor, assetId: string, paymentId: string, digest: string) {
    requirePermission(actor, 'operations:payout-approve');
    const batch = await this.db.payoutBatchProjection.findUnique({ where: { assetId_paymentId: { assetId, paymentId } } });
    if (!batch) throw notFound('BATCH_NOT_FOUND');
    if (batch.preparedByUserId === actor.userId) throw forbidden('MAKER_CHECKER', 'The preparer cannot approve the same batch');
    if (batch.digest !== digest) throw unprocessable('ERR_INVALID_BATCH_APPROVAL', 'Digest does not match the prepared batch');
    const id = `approve:${assetId}:${paymentId}`;
    await this.op(this.db, id, calls.approvePayoutBatch({ assetId, paymentId }, digest), { assetId, paymentId }, 'servicing.approved', { actorUserId: actor.userId }, 'checker');
    return { operationId: id, status: 'PENDING', statusUrl: `/api/assets/${assetId}/servicing` };
  }

  private async onApproved(tx: Tx, op: LedgerOperation, batch: PayoutBatch) {
    const { actorUserId, visibleTo } = op.context as { actorUserId: string; visibleTo: string[] };
    await tx.payoutBatchProjection.update({ where: { assetId_paymentId: { assetId: batch.assetId, paymentId: batch.paymentId } }, data: { checker: batch.checker, approvedByUserId: actorUserId } });
    for (const item of batch.items ?? []) {
      if (item.status !== 'PENDING') continue;
      await tx.payoutExecution.upsert({
        where: { assetId_paymentId_holderParticipantId: { assetId: batch.assetId, paymentId: batch.paymentId, holderParticipantId: item.holderId } },
        update: {},
        create: { assetId: batch.assetId, paymentId: batch.paymentId, holderParticipantId: item.holderId, amountMinor: BigInt(item.amountMinor), reference: `payout-${batch.assetId}-${batch.paymentId}-${item.holderId}-1`, status: 'PENDING' },
      });
      await enqueueJob(tx, { jobType: PAYOUT_EXECUTE, subjectId: `${batch.assetId}:${batch.paymentId}`, dedupeKey: `payout:${batch.assetId}:${batch.paymentId}:${item.holderId}:1`, payload: { assetId: batch.assetId, paymentId: batch.paymentId, holderId: item.holderId } });
    }
    if ((batch.items ?? []).every((i) => i.status === 'ZERO')) await this.queueClose(tx, batch.assetId, batch.paymentId);
    await recordTransition(tx, { actor: actorUserId, organizationId: visibleTo[0], action: 'PAYOUT_APPROVED', resourceType: 'ScheduledPayment', resourceId: `${batch.assetId}:${batch.paymentId}`, resultingState: 'PAYOUT_APPROVED', visibleTo });
  }

  async runPayout(input: { assetId: string; paymentId: string; holderId: string }) {
    const execution = await this.db.payoutExecution.findUnique({ where: { assetId_paymentId_holderParticipantId: { assetId: input.assetId, paymentId: input.paymentId, holderParticipantId: input.holderId } } });
    if (!execution || execution.status !== 'PENDING') return { done: true as const };
    const schedule = await this.schedule(input.assetId);
    const batch = await this.db.payoutBatchProjection.findUniqueOrThrow({ where: { assetId_paymentId: { assetId: input.assetId, paymentId: input.paymentId } } });
    const fail = this.failNextPayoutFor.delete(input.holderId);
    const result = await this.deps.payments.payout({
      assetId: input.assetId, paymentId: input.paymentId, holderId: input.holderId, agentId: schedule.agentId, account: schedule.collectionAccount,
      amountMinor: execution.amountMinor.toString(), currency: 'INR', reference: execution.reference, batchDigest: batch.digest, fail,
    });
    if (result.status === 'INSUFFICIENT_FUNDS') return { done: false as const, code: 'POOL_EMPTY', message: 'Collection account cannot fund the payout' };
    const proofHash = sha256Hex(result.envelope);
    await this.db.$transaction(async (tx) => {
      await tx.payoutExecution.update({ where: { id: execution.id }, data: { status: result.status, receiptBytes: result.envelope, proofHash: Buffer.from(proofHash, 'hex') } });
      await this.deps.ledgerOps.enqueue(tx, {
        id: `payout:${execution.reference}`,
        call: { identity: 'relay', ...calls.recordPayoutStatus({ assetId: input.assetId, paymentId: input.paymentId, proofHash }, result.envelope) },
        subjectType: 'ScheduledPayment', subjectId: `${input.assetId}:${input.paymentId}`, onCommit: 'servicing.payoutRecorded', onReject: 'servicing.rejected',
        context: { assetId: input.assetId, paymentId: input.paymentId, executionId: execution.id, outcome: result.status, visibleTo: await this.deps.assetActions.visibleTo(input.assetId) },
        createdBy: 'servicing',
      });
    });
    return { done: true as const };
  }

  private async onPayoutRecorded(tx: Tx, op: LedgerOperation, batch: PayoutBatch) {
    const { executionId, outcome } = op.context as { executionId: string; outcome: string };
    await tx.payoutExecution.update({ where: { id: executionId }, data: { status: outcome === 'PAID' ? 'RECORDED' : 'FAILED' } });
    await tx.payoutBatchProjection.update({ where: { assetId_paymentId: { assetId: batch.assetId, paymentId: batch.paymentId } }, data: { items: toJson(batch.items ?? []) } });
    if ((batch.items ?? []).every((i) => i.status === 'PAID' || i.status === 'ZERO')) await this.queueClose(tx, batch.assetId, batch.paymentId);
  }

  /** Operator retry of failed payout items with a fresh bank reference. */
  async retryFailed(actor: Actor, assetId: string, paymentId: string) {
    requirePermission(actor, 'operations:servicing');
    const failed = await this.db.payoutExecution.findMany({ where: { assetId, paymentId, status: 'FAILED' } });
    await this.db.$transaction(async (tx) => {
      for (const execution of failed) {
        const attempt = Number(execution.reference.split('-').pop()) + 1;
        const reference = `payout-${assetId}-${paymentId}-${execution.holderParticipantId}-${attempt}`;
        await tx.payoutExecution.update({ where: { id: execution.id }, data: { status: 'PENDING', reference, receiptBytes: null, proofHash: null } });
        await enqueueJob(tx, { jobType: PAYOUT_EXECUTE, subjectId: `${assetId}:${paymentId}`, dedupeKey: `payout:${assetId}:${paymentId}:${execution.holderParticipantId}:${attempt}`, payload: { assetId, paymentId, holderId: execution.holderParticipantId } });
      }
    });
    return { retried: failed.length };
  }

  private async queueClose(tx: Tx, assetId: string, paymentId: string) {
    await this.op(tx, `close:${assetId}:${paymentId}`, calls.closeScheduledPayment({ assetId, paymentId }), { assetId, paymentId }, 'servicing.closed');
  }

  private async onClosed(tx: Tx, op: LedgerOperation, p: ScheduledPayment) {
    await this.onPayment(tx, op, p, 'PAYMENT_CLOSED');
    const open = await tx.scheduledPaymentProjection.count({ where: { assetId: p.assetId, status: { not: 'CLOSED' } } });
    if (open === 0) {
      await this.deps.ledgerOps.enqueue(tx, {
        id: `redeem:${p.assetId}`, call: { identity: 'relay', ...calls.redeemAsset(p.assetId) }, subjectType: 'Asset', subjectId: p.assetId,
        onCommit: 'servicing.redeemed', onReject: 'servicing.rejected', context: { assetId: p.assetId, visibleTo: (op.context as { visibleTo: string[] }).visibleTo }, createdBy: 'servicing',
      });
    }
  }

  private async onRedeemed(tx: Tx, op: LedgerOperation, asset: LedgerAsset) {
    const { visibleTo } = op.context as { visibleTo: string[] };
    await tx.asset.update({ where: { assetId: asset.assetId }, data: { chainState: 'REDEEMED', lifecycleStatus: 'REDEEMED', ledgerVersion: BigInt(asset.ledgerVersion) } });
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'ASSET_REDEEMED', resourceType: 'Asset', resourceId: asset.assetId, resultingState: 'REDEEMED', visibleTo });
  }

  private async onStepRejected(tx: Tx, op: LedgerOperation, code: string) {
    const { assetId, paymentId } = op.context as { assetId: string; paymentId?: string };
    // The scheduler ran ahead of ledger time; the next tick retries under a fresh operation ID.
    if (code === 'ERR_BEFORE_RECORD_DATE' || code === 'ERR_BEFORE_DUE_DATE') return;
    await tx.discrepancy.create({ data: { kind: 'SERVICING_STEP_REJECTED', subjectType: 'ScheduledPayment', subjectId: `${assetId}:${paymentId ?? ''}`, details: toJson({ operationId: op.id, function: op.functionName, code }) } });
  }

  // ------------------------------------------------------------------ reads

  async view(actor: Actor, assetId: string) {
    const asset = await this.db.asset.findUnique({ where: { assetId } });
    if (!asset || asset.ledgerVersion == null) throw notFound('ASSET_NOT_FOUND');
    const parties = await this.deps.assetActions.visibleTo(assetId);
    const holding = actor.participantId ? await this.db.holding.findUnique({ where: { assetId_participantId: { assetId, participantId: actor.participantId } } }) : null;
    const ops = actor.permissions.includes('operations:servicing');
    if (!parties.includes(actor.organizationId) && !holding && !ops) throw notFound('ASSET_NOT_FOUND');
    const payments = await this.db.scheduledPaymentProjection.findMany({ where: { assetId }, orderBy: { dueDate: 'asc' } });
    const batches = await this.db.payoutBatchProjection.findMany({ where: { assetId } });
    return toHttp({
      assetId, status: asset.chainState,
      payments: payments.map((p) => {
        const batch = batches.find((b) => b.paymentId === p.paymentId);
        const items = (batch?.items ?? []) as Array<{ holderId: string; amountMinor: string; status: string }>;
        return {
          paymentId: p.paymentId, kind: p.kind, recordDate: p.recordDate, dueDate: p.dueDate, amountMinor: p.amountMinor, collectedMinor: p.collectedMinor,
          outstandingMinor: p.outstandingMinor, status: p.status, due: p.due, overdue: p.overdue, snapshotTaken: p.snapshotTaken,
          payout: batch ? { digest: batch.digest, approved: Boolean(batch.checker), items: ops ? items : items.filter((i) => i.holderId === actor.participantId) } : null,
        };
      }),
    });
  }
}
