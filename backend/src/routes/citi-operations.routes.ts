// Citi Operations desk: collection queue, receipt confirmation, payout approval queue.
// Scoped to the authenticated Citi desk and to payments assigned to Citi as paying agent.
import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { PAYING_AGENT_ID } from '../config/rail';
import { handle } from '../controllers/submission.controller';
import { getPaymentAdapter } from '../integrations/payments/simulator.adapter';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { approveBatch, recordCollection, retryFailedPayouts } from '../services/servicing.service';
import { originatorScope, SubmissionError } from '../services/submission.service';
import type { AuthenticatedUser } from '../types';

const router = Router();
const actor = (req: Request) => (req as Request & { user: AuthenticatedUser }).user;
const page = z.object({ cursor: z.string().max(400).optional(), limit: z.coerce.number().int().min(1).max(100).default(25) });
const key = (assetId: string, paymentId: string) => ({ assetId_paymentId: { assetId, paymentId } });

async function citiDesk(user: AuthenticatedUser) {
  const scope = await originatorScope(user);
  if (scope.originatorParticipantId !== PAYING_AGENT_ID) throw new SubmissionError(403, 'NOT_PAYING_AGENT', 'Citi Operations access is required');
  return scope.originatorParticipantId;
}

function decodeCursor(cursor?: string) {
  if (!cursor) return undefined;
  const [assetId, paymentId] = Buffer.from(cursor, 'base64url').toString('utf8').split('\n');
  if (!assetId || !paymentId) throw new SubmissionError(400, 'INVALID_CURSOR', 'Invalid cursor');
  return { cursor: key(assetId, paymentId), skip: 1 };
}
const encodeCursor = (row?: { assetId: string; paymentId: string }) =>
  row ? Buffer.from(`${row.assetId}\n${row.paymentId}`).toString('base64url') : null;

// Scoped to this router's paths so the other /api/operations routes keep their own permissions.
router.use(['/collections', '/payout-batches'], authenticate, authorize('operations:servicing'));

router.get('/collections', async (req, res, next) => {
  try {
    const agent = await citiDesk(actor(req));
    const query = page.extend({ status: z.enum(['due', 'overdue', 'partially-funded']).optional() }).parse(req.query);
    const filter: Prisma.ScheduledPaymentWhereInput = query.status === 'due' ? { due: true }
      : query.status === 'overdue' ? { overdue: true } : query.status === 'partially-funded' ? { status: 'PARTIALLY_FUNDED' } : {};
    const rows = await prisma.scheduledPayment.findMany({
      where: { payingAgentId: agent, outstandingMinor: { gt: 0n }, status: { not: 'CLOSED' }, ...filter },
      orderBy: [{ dueDate: 'asc' }, { assetId: 'asc' }, { paymentId: 'asc' }], take: query.limit + 1, ...decodeCursor(query.cursor),
    });
    const items = rows.slice(0, query.limit);
    res.json({
      items: items.map((p) => ({
        assetId: p.assetId, paymentId: p.paymentId, paymentKind: p.kind, payer: p.payerParticipantId,
        dueDate: p.dueDate.toISOString().slice(0, 10), currency: p.currency, amountDueMinor: p.amountMinor.toString(),
        amountCollectedMinor: p.collectedMinor.toString(), outstandingMinor: p.outstandingMinor.toString(),
        status: p.status, due: p.due, overdue: p.overdue,
        allowedActions: [{ code: 'CONFIRM_RECEIPT', method: 'POST', href: `/api/operations/collections/${p.assetId}/${p.paymentId}/receipts` }],
      })),
      nextCursor: rows.length > query.limit ? encodeCursor(items[items.length - 1]) : null,
    });
  } catch (error) { handle(error, res, next); }
});

/** Collection exceptions: receipts the ledger rejected or has not confirmed, and failed servicing jobs. */
router.get('/collections/exceptions', async (req, res, next) => {
  try {
    const agent = await citiDesk(actor(req));
    const [receipts, jobs] = await Promise.all([
      prisma.collectionReceipt.findMany({ where: { status: { in: ['REJECTED', 'PENDING_LEDGER'] }, payment: { payingAgentId: agent } },
        include: { receipt: { select: { reference: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.outboxMessage.findMany({ where: { jobType: { startsWith: 'SERVICING_' }, status: 'FAILED' }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    ]);
    res.json({
      receipts: receipts.map((r) => ({ assetId: r.assetId, paymentId: r.paymentId, receiptReference: r.receipt.reference,
        amountMinor: r.amountMinor.toString(), status: r.status, createdAt: r.createdAt.toISOString() })),
      jobs: jobs.map((j) => ({ jobType: j.jobType, payload: j.payload, lastErrorCode: j.lastErrorCode, attempts: j.attempts })),
    });
  } catch (error) { handle(error, res, next); }
});

router.post<{ assetId: string; paymentId: string }>('/collections/:assetId/:paymentId/receipts', async (req, res, next) => {
  try {
    const user = actor(req);
    const agent = await citiDesk(user);
    const { receiptReference } = z.object({ receiptReference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/) }).strict().parse(req.body);
    const payment = await prisma.scheduledPayment.findUnique({ where: key(req.params.assetId, req.params.paymentId) });
    if (!payment || payment.payingAgentId !== agent) throw new SubmissionError(404, 'PAYMENT_NOT_FOUND', 'Scheduled payment not found');
    const receipt = await getPaymentAdapter().collectionReceipt(agent, receiptReference);
    if (!receipt) throw new SubmissionError(404, 'RECEIPT_NOT_FOUND', 'The collection adapter has no receipt with this reference');
    const result = await recordCollection(receipt, payment, user);
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

const batchSummary = (b: Prisma.PayoutBatchGetPayload<{ include: { items: true; payment: true } }>, user: AuthenticatedUser) => ({
  assetId: b.assetId, paymentId: b.paymentId, paymentKind: b.payment.kind, currency: b.payment.currency,
  totalMinor: b.items.reduce((sum, i) => sum + i.amountMinor, 0n).toString(), holderCount: b.items.length,
  maker: b.maker, makerUserId: b.makerUserId, checker: b.checker, digest: b.digest, status: b.status,
  allowedActions: b.status === 'PREPARED' && b.makerUserId !== user.id
    ? [{ code: 'APPROVE', method: 'POST', href: `/api/operations/payout-batches/${b.assetId}/${b.paymentId}/approval` }]
    : b.items.some((i) => i.status === 'FAILED' || i.status === 'UNKNOWN')
      ? [{ code: 'RETRY_FAILED', method: 'POST', href: `/api/operations/payout-batches/${b.assetId}/${b.paymentId}/retry` }] : [],
});

router.get('/payout-batches', async (req, res, next) => {
  try {
    const user = actor(req);
    const agent = await citiDesk(user);
    const query = page.extend({ status: z.string().regex(/^[A-Z_]{1,32}$/).optional() }).parse(req.query);
    const rows = await prisma.payoutBatch.findMany({
      where: { payment: { payingAgentId: agent }, ...(query.status ? { status: query.status } : {}) },
      include: { items: true, payment: true }, orderBy: [{ assetId: 'asc' }, { paymentId: 'asc' }],
      take: query.limit + 1, ...decodeCursor(query.cursor),
    });
    const items = rows.slice(0, query.limit);
    res.json({ items: items.map((b) => batchSummary(b, user)), nextCursor: rows.length > query.limit ? encodeCursor(items[items.length - 1]) : null });
  } catch (error) { handle(error, res, next); }
});

router.get<{ assetId: string; paymentId: string }>('/payout-batches/:assetId/:paymentId', async (req, res, next) => {
  try {
    const user = actor(req);
    const agent = await citiDesk(user);
    const batch = await prisma.payoutBatch.findUnique({ where: key(req.params.assetId, req.params.paymentId),
      include: { items: { orderBy: { holderParticipantId: 'asc' } }, payment: { include: { snapshot: true } } } });
    if (!batch || batch.payment.payingAgentId !== agent) throw new SubmissionError(404, 'BATCH_NOT_FOUND', 'Payout batch not found');
    res.json({
      ...batchSummary(batch, user), ledgerTxId: batch.ledgerTxId, checkerUserId: batch.checkerUserId,
      snapshot: batch.payment.snapshot ? { totalUnits: batch.payment.snapshot.totalUnits.toString(), ledgerTxId: batch.payment.snapshot.ledgerTxId } : null,
      items: batch.items.map((i) => ({ holderId: i.holderParticipantId, amountMinor: i.amountMinor.toString(), status: i.status, ledgerTxId: i.ledgerTxId })),
    });
  } catch (error) { handle(error, res, next); }
});

router.post<{ assetId: string; paymentId: string }>('/payout-batches/:assetId/:paymentId/approval', authorize('operations:payout-approve'), async (req, res, next) => {
  try {
    const user = actor(req);
    const agent = await citiDesk(user);
    const { digest } = z.object({ digest: z.string().regex(/^[0-9a-f]{64}$/) }).strict().parse(req.body);
    const payment = await prisma.scheduledPayment.findUnique({ where: key(req.params.assetId, req.params.paymentId) });
    if (!payment || payment.payingAgentId !== agent) throw new SubmissionError(404, 'BATCH_NOT_FOUND', 'Payout batch not found');
    const result = await approveBatch(user, req.params.assetId, req.params.paymentId, digest);
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

router.post<{ assetId: string; paymentId: string }>('/payout-batches/:assetId/:paymentId/retry', async (req, res, next) => {
  try {
    const user = actor(req);
    const agent = await citiDesk(user);
    const payment = await prisma.scheduledPayment.findUnique({ where: key(req.params.assetId, req.params.paymentId) });
    if (!payment || payment.payingAgentId !== agent) throw new SubmissionError(404, 'BATCH_NOT_FOUND', 'Payout batch not found');
    res.json(await retryFailedPayouts(user, req.params.assetId, req.params.paymentId));
  } catch (error) { handle(error, res, next); }
});

export default router;
