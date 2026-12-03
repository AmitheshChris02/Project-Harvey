// Post-valuation HTTP contracts (mounted under /api). Amounts, units and ledger versions are strings.
import { Router, type Request } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { assetTypeCode, BOND_TYPE_CODE, CITI_COLLECTION_ACCOUNT, INVOICE_TYPE_CODE, PAYING_AGENT_ID } from '../config/rail';
import { handle } from '../controllers/submission.controller';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { SchedulePayloadSpec, ValuationDecisionSpec } from '../lib/canonical/specs';
import { assertBeforeFirstRecordDate, invoiceSchedule, REFERENCE, ScheduleError } from '../lib/servicing/schedule';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { executeAssetAction } from '../services/asset-action.service';
import {
  closeOffering, createFinancingRequest, listForInstitution, listInstitutions, listMine, myHoldings, myOrders, sellHolding, publicListings, purchaseView, startPurchase,
} from '../services/financing.service';
import { markCommitted, statusUrl, submitTracked } from '../services/ledger-call.service';
import { participantKeyId, signAsParticipant } from '../services/participant-signer.service';
import { projectSchedule, readPaymentSchedule, refreshAsset } from '../services/servicing.service';
import { originatorScope, SubmissionError } from '../services/submission.service';
import type { AuthenticatedUser } from '../types';

const router = Router();
const positive = z.string().regex(/^[1-9][0-9]{0,18}$/);
const ruleCode = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/);
const instant = z.string().datetime({ offset: false });
const actor = (req: Request) => (req as Request & { user: AuthenticatedUser }).user;
const MARKETABLE = ['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING'];

/** Server-calculated next steps for the originator of an asset. */
export async function assetAllowedActions(asset: { assetId: string; assetTypeCode: string; ledgerState: string; originatorParticipantId: string }, participantId: string) {
  if (asset.originatorParticipantId !== participantId) return [];
  const base = `/api/assets/${asset.assetId}`;
  if (asset.ledgerState === 'AWAITING_VALUATION_DECISION') return [{ code: 'DECIDE_VALUATION', method: 'POST', href: `${base}/valuation-decisions` }];
  if (!MARKETABLE.includes(asset.ledgerState)) return [];
  const [mandate, payments, coupon] = await Promise.all([
    prisma.financingRequest.count({ where: { assetId: asset.assetId, status: { in: ['OPEN', 'SELECTED', 'LISTED'] } } }),
    prisma.scheduledPayment.count({ where: { assetId: asset.assetId } }),
    prisma.bondValuationTerms.count({ where: { assetId: asset.assetId } }),
  ]);
  const actions = [];
  if (!mandate) actions.push({ code: 'CREATE_FINANCING_REQUEST', method: 'POST', href: `${base}/financing-requests` });
  if (!payments && !coupon && asset.assetTypeCode === INVOICE_TYPE_CODE) {
    actions.push({ code: 'ASSIGN_PAYMENT_SCHEDULE', method: 'POST', href: `${base}/payment-schedule` });
  }
  return actions;
}

// ------------------------------------------------------------------ SteelCo / issuer reviews Citi's valuation

const decisionInput = z.object({
  valuationId: z.string().min(1).max(160), expectedLedgerVersion: positive,
  decision: z.enum(['ACCEPTED', 'REJECTED']), reasonCode: ruleCode.optional(),
}).strict();

router.post<{ assetId: string }>('/assets/:assetId/valuation-decisions', authenticate, authorize('valuations:decide'), async (req, res, next) => {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    const input = decisionInput.parse(req.body);
    const found = await prisma.asset.findFirst({
      where: { assetId: req.params.assetId, ledgerChannel: scope.channelId, assetTypeCode: { in: [INVOICE_TYPE_CODE, BOND_TYPE_CODE] } },
      include: { valuations: { include: { decision: true, bondTerms: true }, orderBy: { recordedAt: 'desc' } } },
    });
    if (!found) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Asset not found');
    if (found.originatorParticipantId !== scope.originatorParticipantId) {
      throw new SubmissionError(403, 'NOT_ORIGINATOR', 'Only the originator can decide on the valuation');
    }
    if (found.ledgerState !== 'AWAITING_VALUATION_DECISION' || found.ledgerVersion !== input.expectedLedgerVersion) {
      throw new SubmissionError(409, 'STALE_ASSET', 'Reload the asset and check its state and ledger version');
    }
    const valuation = found.valuations[0];
    if (!valuation || valuation.valuationId !== input.valuationId || valuation.decision) {
      throw new SubmissionError(409, 'VALUATION_CHANGED', 'Decide on the current Citi valuation');
    }
    const { valuations: _v, ...asset } = found;
    const coupon = Boolean(valuation.bondTerms);
    const signed = { valuationId: input.valuationId, decision: input.decision, ...(input.reasonCode ? { reasonCode: input.reasonCode } : {}) };
    const result = await executeAssetAction({
      user, asset, participantId: scope.originatorParticipantId, type: 'VALUATION_DECISION', fn: 'RecordValuationDecision',
      spec: ValuationDecisionSpec, terms: signed,
      request: { operationId: randomUUID(), assetId: asset.assetId, expectedLedgerVersion: input.expectedLedgerVersion, ...signed },
      projection: ({ request, keyId, proofHash, txId, at }) => ({
        valuations: { update: { where: { assetId_valuationId: { assetId: asset.assetId, valuationId: request.valuationId } },
          data: { decision: { create: { decision: request.decision, signerKeyId: keyId, proofHash, ledgerTxId: txId, recordedAt: at } } } } },
      }),
      // Acceptance of a coupon valuation created the immutable schedule in the same ledger transaction.
      prepare: async ({ request }) => (request.decision === 'ACCEPTED' && coupon ? readPaymentSchedule(asset.assetId) : null),
      afterCommit: async (tx, ctx, schedule) => {
        if (schedule) await projectSchedule(tx, asset.assetId, asset.currency, schedule, ctx.txId);
      },
      extraBody: ({ request }, schedule) => ({ valuationId: request.valuationId, decision: request.decision, payments: schedule?.payments ?? [] }),
    });
    if (result.status === 200) {
      result.body.allowedActions = await assetAllowedActions({ ...asset, ledgerState: result.body.state }, scope.originatorParticipantId);
    }
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

// ------------------------------------------------------------------ existing invoices: originator-signed schedule

router.post<{ assetId: string }>('/assets/:assetId/payment-schedule', authenticate, authorize('valuations:decide'), async (req, res, next) => {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    const { collectionAccount } = z.object({ collectionAccount: z.string().regex(REFERENCE).optional() }).strict().parse(req.body ?? {});
    const asset = await prisma.asset.findFirst({ where: { assetId: req.params.assetId, ledgerChannel: scope.channelId, assetTypeCode: INVOICE_TYPE_CODE } });
    if (!asset || asset.originatorParticipantId !== scope.originatorParticipantId) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Invoice not found');
    if (await prisma.bondValuationTerms.count({ where: { assetId: asset.assetId } })) {
      throw new SubmissionError(409, 'SCHEDULE_REQUIRES_VALUATION', 'Coupon-enabled assets get their schedule from valuation acceptance');
    }
    if (await prisma.scheduledPayment.count({ where: { assetId: asset.assetId } })) throw new SubmissionError(409, 'SCHEDULE_EXISTS', 'The schedule is already set');
    let schedule;
    try {
      schedule = invoiceSchedule({
        faceValueMinor: asset.faceValueMinor.toString(), issueDate: asset.issueDate.toISOString().slice(0, 10),
        maturityDate: asset.maturityDate.toISOString().slice(0, 10), payerId: asset.counterpartyParticipantId || asset.originatorParticipantId,
      }, PAYING_AGENT_ID, collectionAccount ?? CITI_COLLECTION_ACCOUNT);
      assertBeforeFirstRecordDate(schedule);
    } catch (error) {
      if (error instanceof ScheduleError) throw new SubmissionError(422, error.code, error.message);
      throw error;
    }
    const keyId = await participantKeyId(scope.channelId, scope.originatorParticipantId);
    const request = { assetId: asset.assetId, schedule, keyId };
    const payload = encodeGoBytes(SchedulePayloadSpec, { channelId: scope.channelId, request });
    const approval = await signAsParticipant(scope.channelId, scope.originatorParticipantId, 'harvey.assign-schedule.v1', payload, keyId);
    const operationId = `schedule:${asset.assetId}`;
    const outcome = await submitTracked({
      operationId, type: 'ASSIGN_PAYMENT_SCHEDULE', assetId: asset.assetId, userId: user.id, organizationId: user.organizationId,
      counterparties: [asset.originatorParticipantId, asset.counterpartyParticipantId ?? '', PAYING_AGENT_ID].filter(Boolean),
      call: { identity: 'governance', contract: 'GovernanceContract', fn: 'AssignPaymentSchedule', args: [JSON.stringify(request)],
        transient: { scheduleApproval: Buffer.from(JSON.stringify(approval)) } },
    });
    if (outcome.outcome === 'UNKNOWN') { res.status(202).json({ operationId, status: 'UNKNOWN', statusUrl: statusUrl(operationId) }); return; }
    // A lost response after commit shows up as "already set": reconcile against the ledger schedule.
    const ledgerSchedule = await readPaymentSchedule(asset.assetId);
    if (outcome.outcome === 'REJECTED' && !(outcome.code === 'ERR_SCHEDULE_ALREADY_SET_OR_ASSET_MISSING' && ledgerSchedule)) {
      throw new SubmissionError(outcome.code === 'ERR_HISTORICAL_SCHEDULE' ? 422 : 409, outcome.code, 'The ledger rejected the schedule');
    }
    if (!ledgerSchedule) throw new SubmissionError(503, 'SCHEDULE_UNAVAILABLE', 'Could not read the committed schedule');
    const ledgerAsset = await refreshAsset(asset.assetId);
    const txId = outcome.outcome === 'VALID' ? outcome.txId : asset.ledgerTxId;
    await prisma.$transaction(async (tx) => {
      await projectSchedule(tx, asset.assetId, asset.currency, ledgerSchedule, txId);
      if (ledgerAsset) await tx.asset.update({ where: { assetId: asset.assetId }, data: ledgerAsset });
      if (outcome.outcome === 'VALID') await markCommitted(tx, operationId, outcome.attemptId, outcome.txId, user.id);
    });
    res.json({ assetId: asset.assetId, operationId, ledgerTxId: txId, ledgerVersion: ledgerAsset?.ledgerVersion ?? null, schedule: ledgerSchedule });
  } catch (error) { handle(error, res, next); }
});

// ------------------------------------------------------------------ seller chooses one route

const requestInput = z.discriminatedUnion('route', [
  z.object({ route: z.literal('PUBLIC'), expiresAt: instant, expectedLedgerVersion: positive, totalUnits: positive, offeredUnits: positive }).strict(),
  z.object({ route: z.literal('DIRECT'), expiresAt: instant, expectedLedgerVersion: positive, institutionId: z.string().min(1).max(64) }).strict(),
  z.object({ route: z.literal('ALL_INSTITUTIONS'), expiresAt: instant, expectedLedgerVersion: positive }).strict(),
  z.object({ route: z.literal('CUSTODIAN'), expiresAt: instant, expectedLedgerVersion: positive }).strict(),
  z.object({ route: z.literal('ALL'), expiresAt: instant, expectedLedgerVersion: positive }).strict(),
]);

router.post<{ assetId: string }>('/assets/:assetId/financing-requests', authenticate, authorize('financing:request'), async (req, res, next) => {
  try {
    const key = req.header('idempotency-key') ?? undefined;
    const result = await createFinancingRequest(actor(req), req.params.assetId, requestInput.parse(req.body), key);
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

// Every admitted financial institution, for the seller's "send to a specific institution" picker.
router.get('/institutions', authenticate, authorize('financing:request'), async (req, res, next) => {
  try {
    const scope = await originatorScope(actor(req));
    res.json({ items: await listInstitutions(scope.channelId, scope.originatorParticipantId) });
  } catch (error) { handle(error, res, next); }
});

// ------------------------------------------------------------------ public marketplace

router.get('/marketplace/listings', authenticate, authorize('marketplace:read'), async (req, res, next) => {
  try {
    const query = z.object({
      assetType: z.enum(['INVOICE', 'BOND']).optional(), cursor: z.string().uuid().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(req.query);
    res.json(await publicListings({ assetTypeCode: assetTypeCode(query.assetType), cursor: query.cursor, limit: query.limit }));
  } catch (error) { handle(error, res, next); }
});

// ------------------------------------------------------------------ bank inbox, shared board, responses and selection

router.get('/financing-requests', authenticate, authorize('financing:respond', 'financing:request'), async (req, res, next) => {
  try {
    const { scope } = z.object({ scope: z.enum(['direct', 'all-institutions']) }).parse(req.query);
    res.json(await listForInstitution(actor(req), scope));
  } catch (error) { handle(error, res, next); }
});

// The seller's own outgoing requests (any route), so the originator/issuer has somewhere to see
// what they sent out and reach the selection screen once a bank responds.
router.get('/financing-requests/mine', authenticate, authorize('financing:request'), async (req, res, next) => {
  try {
    res.json(await listMine(actor(req)));
  } catch (error) { handle(error, res, next); }
});

// There is no more "respond with a quote, then seller selects a winner" step: every route opens
// its ledger offering immediately (see financing.service.ts), and an eligible institution just
// buys units straight off it via POST /offerings/:id/purchases below, exactly like a public
// investor does.

// ------------------------------------------------------------------ purchases and holdings

router.post<{ id: string }>('/offerings/:id/purchases', authenticate, authorize('marketplace:order'), async (req, res, next) => {
  try {
    const { units } = z.object({ units: positive }).strict().parse(req.body);
    const result = await startPurchase(actor(req), req.params.id, units);
    res.location(result.statusUrl).status(202).json(result);
  } catch (error) { handle(error, res, next); }
});

// Seller closes their own offering early — frees the asset's one-active-offering slot so a new
// financing request can be opened on a different route for whatever units are still unsold.
router.post<{ assetId: string; id: string }>('/assets/:assetId/offerings/:id/close', authenticate, authorize('financing:request'), async (req, res, next) => {
  try {
    const result = await closeOffering(actor(req), req.params.assetId, req.params.id);
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

router.get<{ id: string }>('/purchases/:id', authenticate, async (req, res, next) => {
  try { res.json(await purchaseView(actor(req), req.params.id)); } catch (error) { handle(error, res, next); }
});

router.get('/me/holdings', authenticate, async (req, res, next) => {
  try { res.json(await myHoldings(actor(req))); } catch (error) { handle(error, res, next); }
});

router.get('/me/orders', authenticate, async (req, res, next) => {
  try { res.json(await myOrders(actor(req))); } catch (error) { handle(error, res, next); }
});

router.post<{ assetId: string }>('/me/holdings/:assetId/sell-orders', authenticate, authorize('marketplace:list'), async (req, res, next) => {
  try {
    const input = z.object({ units: positive, unitPriceMinor: positive, expiresAt: instant, expectedLedgerVersion: positive }).strict().parse(req.body);
    const result = await sellHolding(actor(req), req.params.assetId, input);
    res.status(result.status).json(result.body);
  } catch (error) { handle(error, res, next); }
});

// ------------------------------------------------------------------ holder-facing payment progress

async function paymentAccess(user: AuthenticatedUser, assetId: string) {
  const scope = await originatorScope(user);
  const asset = await prisma.asset.findFirst({ where: { assetId, ledgerChannel: scope.channelId } });
  if (!asset) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Asset not found');
  const me = scope.originatorParticipantId;
  const agent = me === PAYING_AGENT_ID && user.permissions.includes('operations:servicing');
  const party = agent || [asset.originatorParticipantId, asset.counterpartyParticipantId].includes(me);
  const holder = party || await prisma.holding.count({ where: { assetId, holderParticipantId: me } }) > 0 ||
    await prisma.snapshotEntry.count({ where: { assetId, holderParticipantId: me } }) > 0;
  if (!holder) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Asset not found');
  return { me, seesAll: party };
}

const paymentInclude = { snapshot: { include: { entries: true } }, payoutBatch: { include: { items: true } } } as const;

function paymentView(p: Awaited<ReturnType<typeof loadPayments>>[number], me: string, seesAll: boolean, detail: boolean) {
  const mine = p.snapshot?.entries.find((e) => e.holderParticipantId === me);
  const myItem = p.payoutBatch?.items.find((i) => i.holderParticipantId === me);
  const base = {
    assetId: p.assetId, paymentId: p.paymentId, kind: p.kind, payer: p.payerParticipantId, payingAgent: p.payingAgentId,
    currency: p.currency, amountMinor: p.amountMinor.toString(), collectedMinor: p.collectedMinor.toString(),
    outstandingMinor: p.outstandingMinor.toString(), recordDate: p.recordDate.toISOString().slice(0, 10),
    dueDate: p.dueDate.toISOString().slice(0, 10), due: p.due, overdue: p.overdue, status: p.status,
    snapshotTaken: Boolean(p.snapshot), payoutStatus: p.payoutBatch?.status ?? null,
    myEntitlement: mine ? { units: mine.units.toString(), amountMinor: myItem?.amountMinor.toString() ?? null, status: myItem?.status ?? null } : null,
  };
  if (!detail) return base;
  return {
    ...base,
    snapshot: p.snapshot ? { totalUnits: p.snapshot.totalUnits.toString(), ledgerTxId: p.snapshot.ledgerTxId,
      holders: p.snapshot.entries.filter((e) => seesAll || e.holderParticipantId === me)
        .map((e) => ({ holderId: e.holderParticipantId, units: e.units.toString() })) } : null,
    entitlements: (p.payoutBatch?.items ?? []).filter((i) => seesAll || i.holderParticipantId === me)
      .map((i) => ({ holderId: i.holderParticipantId, amountMinor: i.amountMinor.toString(), status: i.status })),
  };
}

const loadPayments = (assetId: string, paymentId?: string) => prisma.scheduledPayment.findMany({
  where: { assetId, ...(paymentId ? { paymentId } : {}) }, include: paymentInclude, orderBy: [{ dueDate: 'asc' }, { paymentId: 'asc' }],
});

router.get<{ assetId: string }>('/assets/:assetId/payments', authenticate, authorize('assets:read'), async (req, res, next) => {
  try {
    const { me, seesAll } = await paymentAccess(actor(req), req.params.assetId);
    const asset = await prisma.asset.findUniqueOrThrow({ where: { assetId: req.params.assetId } });
    res.json({ assetId: asset.assetId, assetState: asset.ledgerState,
      items: (await loadPayments(asset.assetId)).map((p) => paymentView(p, me, seesAll, false)) });
  } catch (error) { handle(error, res, next); }
});

router.get<{ assetId: string; paymentId: string }>('/assets/:assetId/payments/:paymentId', authenticate, authorize('assets:read'), async (req, res, next) => {
  try {
    const { me, seesAll } = await paymentAccess(actor(req), req.params.assetId);
    const [payment] = await loadPayments(req.params.assetId, req.params.paymentId);
    if (!payment) throw new SubmissionError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
    res.json(paymentView(payment, me, seesAll, true));
  } catch (error) { handle(error, res, next); }
});

export default router;
