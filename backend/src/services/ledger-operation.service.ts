// Tracks every ledger write (plan section 9.2). An operation is persisted as INTENT in the
// caller's transaction, submitted by the worker, and its outcome applied with projections in one
// database transaction. UNKNOWN outcomes are resolved by replay (decision D6).
import type { LedgerOperation } from '@prisma/client';
import { sha256Bytes } from '../lib/crypto/digest';
import { toJson, type Db, type Tx } from '../lib/db';
import { isInconsistency } from '../lib/ledger/errors';
import { enqueueJob } from '../repositories/outbox.repository';
import { query } from '../integrations/drunix/calls';
import type { IdentityName, LedgerCall, LedgerPort } from '../ports/ledger.port';

export const LEDGER_SUBMIT = 'LEDGER_SUBMIT';

/** Functions that store an operation receipt keyed by (caller, operationId). */
const RECEIPT_FUNCTIONS = new Set([
  'RegisterAsset', 'RecordVerification', 'AnchorValuation', 'RecordValuationDecision',
  'OpenOffering', 'CloseOffering', 'CreateResaleListing',
]);

export type CommitHandler = (tx: Tx, op: LedgerOperation, result: unknown, txId: string) => Promise<void>;
export type RejectHandler = (tx: Tx, op: LedgerOperation, code: string, message: string) => Promise<void>;

export type OperationSpec = {
  id: string;
  call: LedgerCall;
  subjectType: string;
  subjectId: string;
  onCommit?: string;
  onReject?: string;
  /** Handler-specific data (IDs, actor, visibility). */
  context?: Record<string, unknown>;
  /** Rejection codes that mean "already done" for idempotent setup calls. */
  successCodes?: string[];
  createdBy: string;
};

export type ProcessResult = { done: true; status: string } | { done: false; retryAfterMs?: number; reason: string };

function parsePayload(payload: Buffer): unknown {
  if (payload.length === 0) return null;
  const text = payload.toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export class LedgerOperationService {
  private readonly commitHandlers = new Map<string, CommitHandler>();
  private readonly rejectHandlers = new Map<string, RejectHandler>();

  constructor(
    private readonly db: Db,
    private readonly ledger: LedgerPort,
    private readonly maxAttempts: number,
  ) {}

  onCommit(name: string, handler: CommitHandler): void {
    this.commitHandlers.set(name, handler);
  }

  onReject(name: string, handler: RejectHandler): void {
    this.rejectHandlers.set(name, handler);
  }

  /** Records the intent and queues submission. Idempotent per operation ID. */
  async enqueue(tx: Tx, spec: OperationSpec): Promise<void> {
    const existing = await tx.ledgerOperation.findUnique({ where: { id: spec.id } });
    const transient = Object.fromEntries(
      Object.entries(spec.call.transient ?? {}).map(([name, value]) => [name, value.toString('base64')]),
    );
    const argsDigest = sha256Bytes(JSON.stringify([spec.call.contract, spec.call.fn, spec.call.args, transient]));
    if (existing) {
      if (!existing.argsDigest.equals(argsDigest)) {
        throw new Error(`Ledger operation ${spec.id} already exists with different arguments`);
      }
      return;
    }
    await tx.ledgerOperation.create({
      data: {
        id: spec.id,
        contractName: spec.call.contract,
        functionName: spec.call.fn,
        subjectType: spec.subjectType,
        subjectId: spec.subjectId,
        identityName: spec.call.identity,
        argsJson: toJson(spec.call.args),
        transientRefs: toJson(transient),
        argsDigest,
        status: 'INTENT',
        onCommit: spec.onCommit,
        onReject: spec.onReject,
        context: toJson({ ...(spec.context ?? {}), successCodes: spec.successCodes ?? [] }),
        createdBy: spec.createdBy,
      },
    });
    await enqueueJob(tx, { jobType: LEDGER_SUBMIT, subjectId: spec.id, dedupeKey: `ledger:${spec.id}`, payload: { operationId: spec.id }, maxAttempts: this.maxAttempts + 4 });
  }

  private callFor(op: LedgerOperation): LedgerCall {
    const transient = Object.fromEntries(
      Object.entries((op.transientRefs ?? {}) as Record<string, string>).map(([name, value]) => [name, Buffer.from(value, 'base64')]),
    );
    return {
      identity: op.identityName as IdentityName,
      contract: op.contractName as LedgerCall['contract'],
      fn: op.functionName,
      args: op.argsJson as string[],
      transient,
    };
  }

  private async commit(op: LedgerOperation, result: unknown, txId: string, attemptId?: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const fresh = await tx.ledgerOperation.findUniqueOrThrow({ where: { id: op.id } });
      if (fresh.status === 'COMMITTED') return;
      await tx.ledgerOperation.update({
        where: { id: op.id },
        data: { status: 'COMMITTED', resultJson: toJson(result ?? null), errorCode: null, errorMessage: null },
      });
      if (attemptId) await tx.ledgerAttempt.update({ where: { id: attemptId }, data: { outcome: 'VALID', finishedAt: new Date() } });
      const handler = op.onCommit ? this.commitHandlers.get(op.onCommit) : undefined;
      if (op.onCommit && !handler) throw new Error(`No commit handler registered for ${op.onCommit}`);
      if (handler) await handler(tx, { ...fresh, status: 'COMMITTED' }, result, txId);
    }, { timeout: 30_000 });
  }

  private async reject(op: LedgerOperation, code: string, message: string, attemptId?: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.ledgerOperation.update({ where: { id: op.id }, data: { status: 'INVALID', errorCode: code, errorMessage: message.slice(0, 2000) } });
      if (attemptId) await tx.ledgerAttempt.update({ where: { id: attemptId }, data: { outcome: 'ENDORSEMENT_REJECTED', code, message: message.slice(0, 2000), finishedAt: new Date() } });
      if (isInconsistency(code)) {
        await tx.discrepancy.create({
          data: { kind: 'LEDGER_INCONSISTENCY', subjectType: op.subjectType, subjectId: op.subjectId, details: toJson({ operationId: op.id, code, message }) },
        });
      }
      const handler = op.onReject ? this.rejectHandlers.get(op.onReject) : undefined;
      if (handler) await handler(tx, op, code, message);
    }, { timeout: 30_000 });
  }

  /** Reconciles an UNKNOWN operation: a found receipt commits it; otherwise the caller replays. */
  private async lookupReceipt(op: LedgerOperation): Promise<{ found: boolean; result?: unknown }> {
    if (!RECEIPT_FUNCTIONS.has(op.functionName)) return { found: false };
    const callers = await this.ledger.callerIds();
    const scope = callers[op.identityName as IdentityName];
    const lookup = await this.ledger.evaluate({ identity: op.identityName as IdentityName, ...query.readOperationResult(scope, op.id) });
    if (!lookup.ok) return { found: false };
    const parsed = parsePayload(lookup.payload) as { found: boolean; result?: unknown };
    return parsed?.found ? { found: true, result: parsed.result } : { found: false };
  }

  /** Runs one submission attempt. Called by the LEDGER_SUBMIT job handler. */
  async process(operationId: string): Promise<ProcessResult> {
    const op = await this.db.ledgerOperation.findUnique({ where: { id: operationId } });
    if (!op) return { done: true, status: 'MISSING' };
    if (op.status === 'COMMITTED' || op.status === 'INVALID') return { done: true, status: op.status };

    if (op.status === 'UNKNOWN') {
      const receipt = await this.lookupReceipt(op);
      if (receipt.found) {
        await this.commit(op, receipt.result, 'reconciled');
        return { done: true, status: 'COMMITTED' };
      }
    }

    // op.attempts is the retry budget used since the last (re)queue; attempt numbers keep growing.
    const budgetUsed = op.attempts + 1;
    const previous = await this.db.ledgerAttempt.aggregate({ where: { operationId: op.id }, _max: { attemptNo: true } });
    const attemptNo = (previous._max.attemptNo ?? 0) + 1;
    const attempt = await this.db.ledgerAttempt.create({ data: { operationId: op.id, attemptNo, submittedAt: new Date() } });
    await this.db.ledgerOperation.update({ where: { id: op.id }, data: { status: 'SUBMITTED', attempts: budgetUsed } });

    const outcome = await this.ledger.submit(this.callFor(op));
    if (outcome.txId) await this.db.ledgerAttempt.update({ where: { id: attempt.id }, data: { txId: outcome.txId } });

    switch (outcome.outcome) {
      case 'VALID':
        await this.commit(op, parsePayload(outcome.payload), outcome.txId, attempt.id);
        return { done: true, status: 'COMMITTED' };
      case 'ENDORSEMENT_REJECTED': {
        const successCodes = ((op.context ?? {}) as { successCodes?: string[] }).successCodes ?? [];
        if (successCodes.includes(outcome.code)) {
          await this.commit(op, { alreadyApplied: outcome.code }, outcome.txId ?? 'already-applied', attempt.id);
          return { done: true, status: 'COMMITTED' };
        }
        await this.reject(op, outcome.code, outcome.message, attempt.id);
        return { done: true, status: 'INVALID' };
      }
      case 'INVALID': {
        await this.db.ledgerAttempt.update({
          where: { id: attempt.id },
          data: { outcome: 'INVALID', code: outcome.code, message: outcome.message, finishedAt: new Date() },
        });
        if (budgetUsed >= this.maxAttempts) {
          await this.reject(op, outcome.code, `retries exhausted: ${outcome.message}`);
          return { done: true, status: 'INVALID' };
        }
        // MVCC and similar conflicts: resubmit the same request.
        await this.db.ledgerOperation.update({ where: { id: op.id }, data: { status: 'INTENT', errorCode: outcome.code } });
        return { done: false, reason: outcome.code };
      }
      default: {
        await this.db.ledgerAttempt.update({
          where: { id: attempt.id },
          data: { outcome: 'UNKNOWN', message: outcome.message.slice(0, 2000), finishedAt: new Date() },
        });
        await this.db.ledgerOperation.update({ where: { id: op.id }, data: { status: 'UNKNOWN', errorCode: 'LEDGER_OUTCOME_UNKNOWN' } });
        if (budgetUsed >= this.maxAttempts) {
          await this.db.discrepancy.create({
            data: { kind: 'LEDGER_OUTCOME_UNKNOWN', subjectType: op.subjectType, subjectId: op.subjectId, details: toJson({ operationId: op.id, attempts: attemptNo }) },
          });
          return { done: true, status: 'UNKNOWN' };
        }
        return { done: false, reason: 'LEDGER_OUTCOME_UNKNOWN' };
      }
    }
  }

  /** Operator action: queue another reconciliation attempt for an UNKNOWN or stuck operation. */
  async requeue(operationId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const op = await tx.ledgerOperation.findUniqueOrThrow({ where: { id: operationId } });
      if (op.status === 'COMMITTED' || op.status === 'INVALID') return;
      await tx.ledgerOperation.update({ where: { id: op.id }, data: { attempts: 0 } });
      await enqueueJob(tx, {
        jobType: LEDGER_SUBMIT,
        subjectId: op.id,
        dedupeKey: `ledger:${op.id}:requeue:${Date.now()}`,
        payload: { operationId: op.id },
      });
    });
  }
}
