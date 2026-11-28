// Purchases and delivery-versus-payment settlement (plan sections 7.3, 8, 9.1).
// PUBLIC: buyer signs exact terms → ReserveUnits. SINGLE: invitee signs a whole-position quote,
// seller signs the same bytes as a sale approval → ReserveUnits. Then: valid reservation commit →
// funds hold → TransferReservedUnits → release to seller → ConfirmPaymentReleased.
import type { LedgerOperation, PurchaseConsent, SettlementCase } from '@prisma/client';
import type { AppConfig } from '../config/env';
import { settlement as settlementCalls } from '../integrations/drunix/calls';
import type { LedgerSettlement, PurchaseInstruction, ReservationResult } from '../integrations/drunix/types';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { BeginCancellationSpec, PurchaseInstructionSpec, actionPayloadSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { toHttp, type Db, type Tx } from '../lib/db';
import { requireParticipant, requirePermission, type Actor } from '../lib/http/actor';
import { conflict, forbidden, notFound, unprocessable } from '../lib/http/errors';
import { uuid } from '../lib/ids';
import { isRuleCode } from '../lib/ledger/patterns';
import { mulExact, parseQuantity } from '../lib/money';
import { rfc3339Seconds, wholeSeconds } from '../lib/time';
import type { PaymentPort, SettlementTerms } from '../ports/payment.port';
import { enqueueJob } from '../repositories/outbox.repository';
import { recordTransition } from '../repositories/workflow-event.repository';
import type { JobRegistry } from '../workers/runner';
import { ASSET_ACTION_DOMAIN, type AssetActionService } from './asset-action.service';
import type { Approval, ChallengeService } from './challenge.service';
import type { LedgerOperationService } from './ledger-operation.service';
import type { ProjectionService } from './projection.service';

export const PUBLIC_PURCHASE_DOMAIN = 'harvey.public-purchase.v1';
export const INSTITUTIONAL_PURCHASE_DOMAIN = 'harvey.institutional-purchase.v1';
export const INSTITUTIONAL_SALE_DOMAIN = 'harvey.institutional-sale.v1';
export const PAYMENT_HOLD = 'PAYMENT_HOLD';
export const PAYMENT_RELEASE = 'PAYMENT_RELEASE';
export const PAYMENT_CANCEL = 'PAYMENT_CANCEL';

type Deps = {
  db: Db;
  config: AppConfig;
  challenges: ChallengeService;
  ledgerOps: LedgerOperationService;
  projections: ProjectionService;
  assetActions: AssetActionService;
  payments: PaymentPort;
  jobs: JobRegistry;
};

export class PurchaseService {
  constructor(private readonly deps: Deps) {
    const { ledgerOps, jobs } = deps;
    ledgerOps.onCommit('purchase.reserved', (tx, op, result) => this.onReserved(tx, op, result as ReservationResult));
    ledgerOps.onReject('purchase.rejected', (tx, op, code) => this.onReserveRejected(tx, op, code));
    ledgerOps.onCommit('settlement.transferred', (tx, op, result) => this.onTransferred(tx, op, result as LedgerSettlement));
    ledgerOps.onReject('settlement.transferRejected', (tx, op, code) => this.onSagaRejected(tx, op, code, 'CANCEL_REQUIRED'));
    ledgerOps.onCommit('settlement.completed', (tx, op, result) => this.onCompleted(tx, op, result as LedgerSettlement));
    ledgerOps.onReject('settlement.confirmRejected', (tx, op, code) => this.onSagaRejected(tx, op, code, 'NEEDS_INVESTIGATION'));
    ledgerOps.onCommit('settlement.cancellationStarted', (tx, op) => this.onCancellationStarted(tx, op));
    ledgerOps.onReject('settlement.cancellationRejected', (tx, op, code) => this.onSagaRejected(tx, op, code, null));
    ledgerOps.onCommit('settlement.cancelled', (tx, op, result) => this.onCancelled(tx, op, result as LedgerSettlement));
    ledgerOps.onReject('settlement.cancelRejected', (tx, op, code) => this.onSagaRejected(tx, op, code, 'NEEDS_INVESTIGATION'));
    jobs.register(PAYMENT_HOLD, (job) => this.runHold((job.payload as { settlementId: string }).settlementId));
    jobs.register(PAYMENT_RELEASE, (job) => this.runRelease((job.payload as { settlementId: string }).settlementId));
    jobs.register(PAYMENT_CANCEL, (job) => this.runCancel((job.payload as { settlementId: string }).settlementId));
  }

  private get db() {
    return this.deps.db;
  }

  private async orgIds(participants: string[]): Promise<string[]> {
    const orgs = await this.db.organization.findMany({ where: { ledgerParticipantId: { in: participants } }, select: { id: true } });
    return orgs.map((o) => o.id);
  }

  private expiry(closesAt: Date): Date {
    const ttl = new Date(Date.now() + this.deps.config.PURCHASE_TTL_SECONDS * 1000);
    const latest = new Date(closesAt.getTime() - 1000);
    return wholeSeconds(ttl < latest ? ttl : latest);
  }

  // ------------------------------------------------------------------ PUBLIC purchase

  async startPurchase(actor: Actor, offeringId: string, unitsInput: string) {
    const buyer = requireParticipant(actor);
    if (!actor.permissions.includes('marketplace:order') && !actor.permissions.includes('bonds:buy')) throw forbidden('FORBIDDEN', 'Missing permission marketplace:order');
    const offering = await this.db.offering.findUnique({ where: { id: offeringId } });
    if (!offering) throw notFound('OFFERING_NOT_FOUND');
    if (offering.status !== 'OPEN') throw conflict('OFFERING_NOT_OPEN', `Offering is ${offering.status}`);
    if (offering.mode !== 'PUBLIC') throw unprocessable('USE_QUOTES', 'Institutional offerings take quotes');
    if (offering.ownerParticipantId === buyer) throw unprocessable('BUYER_IS_SELLER', 'You cannot buy your own offering');
    if (offering.closesAt.getTime() <= Date.now() + 2000) throw conflict('OFFERING_CLOSING', 'The offering window has ended');
    const units = parseQuantity(unitsInput);
    if (units > offering.availableUnits) throw conflict('INSUFFICIENT_UNITS', `Only ${offering.availableUnits} units are available`);
    const total = mulExact(units, offering.unitPriceMinor!);
    const keyId = await this.deps.challenges.keyFor(actor, buyer);
    const purchaseId = uuid();
    const instruction: PurchaseInstruction = {
      channelId: this.deps.config.DRUNIX_CHANNEL, purchaseId, offeringId, assetId: offering.assetId, buyerId: buyer, sellerId: offering.ownerParticipantId,
      units: units.toString(), unitPriceMinor: offering.unitPriceMinor!.toString(), totalMinor: total.toString(), currency: offering.currency,
      expiresAt: rfc3339Seconds(this.expiry(offering.closesAt)), keyId,
    };
    const payload = encodeGoBytes(PurchaseInstructionSpec, instruction);
    const challenge = await this.db.$transaction(async (tx) => {
      await tx.purchaseConsent.create({ data: this.consentData(actor, instruction, payload, PUBLIC_PURCHASE_DOMAIN, 'AWAITING_SIGNATURE') });
      return this.deps.challenges.create(tx, {
        actor, participantId: buyer, keyId, domain: PUBLIC_PURCHASE_DOMAIN, payload, purpose: 'PURCHASE', subjectType: 'PurchaseConsent', subjectId: purchaseId,
        display: instruction,
      });
    });
    return { purchaseId, challenge };
  }

  private consentData(actor: Actor, i: PurchaseInstruction, payload: Buffer, domain: string, status: string) {
    return {
      purchaseId: i.purchaseId, offeringId: i.offeringId, assetId: i.assetId, buyerParticipantId: i.buyerId, sellerParticipantId: i.sellerId,
      buyerUserId: actor.userId, units: BigInt(i.units), unitPriceMinor: i.unitPriceMinor ? BigInt(i.unitPriceMinor) : null, totalMinor: BigInt(i.totalMinor),
      currency: i.currency, expiresAt: new Date(i.expiresAt), channelId: i.channelId, keyId: i.keyId, domain, canonicalPayload: payload,
      payloadDigest: Buffer.from(sha256Hex(payload), 'hex'), status, createdBy: actor.userId, updatedBy: actor.userId,
    };
  }

  private async loadConsent(actor: Actor, purchaseId: string, as: 'buyer' | 'seller' | 'either'): Promise<PurchaseConsent> {
    const consent = await this.db.purchaseConsent.findUnique({ where: { purchaseId } });
    const p = actor.participantId;
    const allowed = consent && ((as !== 'seller' && consent.buyerParticipantId === p) || (as !== 'buyer' && consent.sellerParticipantId === p));
    if (!consent || !allowed) throw notFound('PURCHASE_NOT_FOUND');
    return consent;
  }

  async confirmPurchase(actor: Actor, purchaseId: string, approval: Approval, requestId?: string) {
    const consent = await this.loadConsent(actor, purchaseId, 'buyer');
    if (consent.status !== 'AWAITING_SIGNATURE') throw conflict('PURCHASE_NOT_AWAITING_SIGNATURE', `Purchase is ${consent.status}`);
    if (consent.expiresAt.getTime() <= Date.now()) throw unprocessable('PURCHASE_EXPIRED', 'The purchase terms expired; start a new purchase');
    const { challenge, signatureBase64 } = await this.deps.challenges.verify(actor, approval, { subjectType: 'PurchaseConsent', subjectId: purchaseId, purpose: ['PURCHASE', 'QUOTE'] });
    const secondaryOrPublic = consent.domain === PUBLIC_PURCHASE_DOMAIN || (await this.db.offering.findUniqueOrThrow({ where: { id: consent.offeringId } })).secondary;
    await this.db.$transaction(async (tx) => {
      await this.deps.challenges.consume(tx, challenge.id, signatureBase64);
      await tx.purchaseConsent.update({
        where: { purchaseId },
        data: { signature: Buffer.from(signatureBase64, 'base64'), status: secondaryOrPublic ? 'RESERVATION_PENDING' : 'AWAITING_SELLER_APPROVAL', updatedBy: actor.userId },
      });
      if (secondaryOrPublic) await this.enqueueReserve(tx, { ...consent, signature: Buffer.from(signatureBase64, 'base64') }, actor.userId, undefined);
      await recordTransition(tx, {
        actor: actor.userId, organizationId: actor.organizationId, action: 'SIGN_PURCHASE', resourceType: 'PurchaseConsent', resourceId: purchaseId,
        previousState: consent.status, resultingState: secondaryOrPublic ? 'RESERVATION_PENDING' : 'AWAITING_SELLER_APPROVAL',
        visibleTo: await this.orgIds([consent.buyerParticipantId, consent.sellerParticipantId]), requestId,
      });
    });
    return this.purchaseView(actor, purchaseId);
  }

  private async enqueueReserve(tx: Tx, consent: PurchaseConsent, actorUserId: string, sellerApproval?: { keyId: string; signatureBase64: string }) {
    const operationId = uuid();
    const envelope = { payloadBase64: Buffer.from(consent.canonicalPayload).toString('base64'), signatureBase64: Buffer.from(consent.signature!).toString('base64') };
    await tx.purchaseConsent.update({ where: { purchaseId: consent.purchaseId }, data: { ledgerOperationId: operationId } });
    await this.deps.ledgerOps.enqueue(tx, {
      id: operationId,
      call: { identity: 'relay', ...settlementCalls.reserveUnits(consent.purchaseId, envelope, sellerApproval) },
      subjectType: 'PurchaseConsent',
      subjectId: consent.purchaseId,
      onCommit: 'purchase.reserved',
      onReject: 'purchase.rejected',
      context: { purchaseId: consent.purchaseId, actorUserId, visibleTo: await this.orgIds([consent.buyerParticipantId, consent.sellerParticipantId]) },
      createdBy: actorUserId,
    });
  }

  // ------------------------------------------------------------------ SINGLE quotes

  async startQuote(actor: Actor, offeringId: string, totalInput: string) {
    const buyer = requireParticipant(actor);
    requirePermission(actor, 'invoices:offer');
    const offering = await this.db.offering.findUnique({ where: { id: offeringId } });
    if (!offering) throw notFound('OFFERING_NOT_FOUND');
    if (offering.mode !== 'SINGLE') throw unprocessable('USE_PURCHASES', 'Public offerings take purchases');
    if (offering.inviteeParticipantId !== buyer) throw forbidden('NOT_INVITED', 'Only the invited institution can quote');
    if (offering.status !== 'OPEN') throw conflict('OFFERING_NOT_OPEN', `Offering is ${offering.status}`);
    const total = parseQuantity(totalInput);
    if (offering.dealTotalMinor && total !== offering.dealTotalMinor) throw unprocessable('DEAL_TOTAL_MISMATCH', `This listing is fixed at ${offering.dealTotalMinor}`);
    const keyId = await this.deps.challenges.keyFor(actor, buyer);
    const purchaseId = uuid();
    const instruction: PurchaseInstruction = {
      channelId: this.deps.config.DRUNIX_CHANNEL, purchaseId, offeringId, assetId: offering.assetId, buyerId: buyer, sellerId: offering.ownerParticipantId,
      units: offering.totalUnits.toString(), unitPriceMinor: '', totalMinor: total.toString(), currency: offering.currency,
      expiresAt: rfc3339Seconds(this.expiry(offering.closesAt)), keyId,
    };
    const payload = encodeGoBytes(PurchaseInstructionSpec, instruction);
    const challenge = await this.db.$transaction(async (tx) => {
      await tx.purchaseConsent.create({ data: this.consentData(actor, instruction, payload, INSTITUTIONAL_PURCHASE_DOMAIN, 'AWAITING_SIGNATURE') });
      return this.deps.challenges.create(tx, {
        actor, participantId: buyer, keyId, domain: INSTITUTIONAL_PURCHASE_DOMAIN, payload, purpose: 'QUOTE', subjectType: 'PurchaseConsent', subjectId: purchaseId, display: instruction,
      });
    });
    return { purchaseId, challenge };
  }

  async saleChallenge(actor: Actor, purchaseId: string) {
    const consent = await this.loadConsent(actor, purchaseId, 'seller');
    if (consent.status !== 'AWAITING_SELLER_APPROVAL') throw conflict('QUOTE_NOT_AWAITING_DECISION', `Quote is ${consent.status}`);
    const keyId = await this.deps.challenges.keyFor(actor, consent.sellerParticipantId);
    return this.deps.challenges.create(this.db, {
      actor, participantId: consent.sellerParticipantId, keyId, domain: INSTITUTIONAL_SALE_DOMAIN, payload: Buffer.from(consent.canonicalPayload),
      purpose: 'SALE_APPROVAL', subjectType: 'PurchaseConsent', subjectId: purchaseId, display: JSON.parse(Buffer.from(consent.canonicalPayload).toString('utf8')),
    });
  }

  async decideQuote(actor: Actor, purchaseId: string, decision: 'ACCEPT' | 'REJECT', reasonCode: string | undefined, approval: Approval | undefined, requestId?: string) {
    const consent = await this.loadConsent(actor, purchaseId, 'seller');
    if (consent.status !== 'AWAITING_SELLER_APPROVAL') throw conflict('QUOTE_NOT_AWAITING_DECISION', `Quote is ${consent.status}`);
    const visibleTo = await this.orgIds([consent.buyerParticipantId, consent.sellerParticipantId]);
    if (decision === 'REJECT') {
      if (reasonCode && !isRuleCode(reasonCode)) throw unprocessable('INVALID_REASON_CODE');
      await this.db.$transaction(async (tx) => {
        await tx.purchaseConsent.update({ where: { purchaseId }, data: { status: 'SELLER_REJECTED', failureCode: reasonCode ?? 'SELLER_REJECTED', updatedBy: actor.userId } });
        await recordTransition(tx, { actor: actor.userId, organizationId: actor.organizationId, action: 'REJECT_QUOTE', resourceType: 'PurchaseConsent', resourceId: purchaseId, previousState: consent.status, resultingState: 'SELLER_REJECTED', reasonCode, visibleTo, requestId });
      });
      return this.purchaseView(actor, purchaseId);
    }
    if (!approval) throw unprocessable('APPROVAL_REQUIRED', 'Accepting a quote requires a signed sale approval');
    if (consent.expiresAt.getTime() <= Date.now()) throw unprocessable('PURCHASE_EXPIRED');
    const { challenge, signatureBase64 } = await this.deps.challenges.verify(actor, approval, { subjectType: 'PurchaseConsent', subjectId: purchaseId, purpose: 'SALE_APPROVAL' });
    await this.db.$transaction(async (tx) => {
      await this.deps.challenges.consume(tx, challenge.id, signatureBase64);
      await tx.purchaseConsent.update({ where: { purchaseId }, data: { sellerKeyId: challenge.keyId, sellerSignature: Buffer.from(signatureBase64, 'base64'), status: 'RESERVATION_PENDING', updatedBy: actor.userId } });
      await this.enqueueReserve(tx, consent, actor.userId, { keyId: challenge.keyId, signatureBase64 });
      await recordTransition(tx, { actor: actor.userId, organizationId: actor.organizationId, action: 'ACCEPT_QUOTE', resourceType: 'PurchaseConsent', resourceId: purchaseId, previousState: consent.status, resultingState: 'RESERVATION_PENDING', visibleTo, requestId });
    });
    return this.purchaseView(actor, purchaseId);
  }

  // ------------------------------------------------------------------ saga: reservation → hold → transfer → release

  private terms(c: { settlementId: string; buyerParticipantId: string; sellerParticipantId: string; totalMinor: bigint; currency: string }, consentDigest: string): SettlementTerms {
    return { settlementId: c.settlementId, consentDigest, buyerId: c.buyerParticipantId, sellerId: c.sellerParticipantId, totalMinor: c.totalMinor.toString(), currency: c.currency };
  }

  private async onReserved(tx: Tx, op: LedgerOperation, result: ReservationResult) {
    const { purchaseId, visibleTo } = op.context as { purchaseId: string; visibleTo: string[] };
    const consent = await tx.purchaseConsent.update({ where: { purchaseId }, data: { status: 'RESERVED' } });
    await tx.settlementCase.create({
      data: {
        settlementId: purchaseId, assetId: consent.assetId, offeringId: consent.offeringId, buyerParticipantId: consent.buyerParticipantId,
        sellerParticipantId: consent.sellerParticipantId, units: consent.units, totalMinor: consent.totalMinor, currency: consent.currency,
        ledgerState: 'RESERVED', sagaState: 'RESERVED', reservationTxId: result.reservationTxId, createdBy: 'ledger', updatedBy: 'ledger',
      },
    });
    await enqueueJob(tx, { jobType: PAYMENT_HOLD, subjectId: purchaseId, dedupeKey: `hold:${purchaseId}`, payload: { settlementId: purchaseId } });
    await this.deps.projections.queue(tx, { assetId: consent.assetId, offeringIds: [consent.offeringId] }, `reserved:${purchaseId}`);
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'UNITS_RESERVED', resourceType: 'Settlement', resourceId: purchaseId, resultingState: 'RESERVED', visibleTo });
  }

  private async onReserveRejected(tx: Tx, op: LedgerOperation, code: string) {
    const { purchaseId, visibleTo } = op.context as { purchaseId: string; visibleTo: string[] };
    await tx.purchaseConsent.update({ where: { purchaseId }, data: { status: 'REJECTED', failureCode: code } });
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'RESERVE_UNITS', resourceType: 'PurchaseConsent', resourceId: purchaseId, resultingState: 'REJECTED', reasonCode: code, visibleTo, outcome: 'REJECTED' });
  }

  private async consentDigest(settlementId: string): Promise<string> {
    const consent = await this.db.purchaseConsent.findUniqueOrThrow({ where: { purchaseId: settlementId } });
    return Buffer.from(consent.payloadDigest).toString('hex');
  }

  /** Moves the saga from one state to another atomically; returns false if another actor moved it first. */
  private async move(tx: Tx | Db, settlementId: string, from: string[], to: string, data: Record<string, unknown> = {}): Promise<boolean> {
    const result = await tx.settlementCase.updateMany({ where: { settlementId, sagaState: { in: from } }, data: { sagaState: to, updatedBy: 'worker', ...data } });
    return result.count === 1;
  }

  private async visible(c: SettlementCase) {
    return this.orgIds([c.buyerParticipantId, c.sellerParticipantId]);
  }

  async runHold(settlementId: string) {
    const c = await this.db.settlementCase.findUnique({ where: { settlementId } });
    if (!c) return { done: true as const };
    if (!(await this.move(this.db, settlementId, ['RESERVED'], 'HOLD_PENDING'))) return { done: true as const }; // cancelled first or already held
    const terms = this.terms(c, await this.consentDigest(settlementId));
    const result = await this.deps.payments.placeHold(terms);
    if (result.status === 'HELD') {
      const proofHash = sha256Hex(result.envelope);
      await this.db.$transaction(async (tx) => {
        await this.move(tx, settlementId, ['HOLD_PENDING'], 'TRANSFER_PENDING', { holdRef: result.holdRef, holdReceipt: result.envelope });
        await this.deps.ledgerOps.enqueue(tx, {
          id: uuid(),
          call: { identity: 'relay', ...settlementCalls.transferReservedUnits({ settlementId, proofHash }, result.envelope) },
          subjectType: 'Settlement', subjectId: settlementId, onCommit: 'settlement.transferred', onReject: 'settlement.transferRejected',
          context: { settlementId, visibleTo: await this.visible(c) }, createdBy: 'worker',
        });
        await recordTransition(tx, { actor: 'payments', organizationId: (await this.visible(c))[0], action: 'FUNDS_HELD', resourceType: 'Settlement', resourceId: settlementId, previousState: 'RESERVED', resultingState: 'TRANSFER_PENDING', visibleTo: await this.visible(c) });
      });
      return { done: true as const };
    }
    // Definitive failure without a hold: the provider certifies cancellation, then the reservation is released.
    await this.db.$transaction(async (tx) => {
      await this.move(tx, settlementId, ['HOLD_PENDING'], 'CANCEL_PENDING', { lastErrorCode: result.status, cancelReasonCode: 'FUNDS_HOLD_FAILED' });
      await enqueueJob(tx, { jobType: PAYMENT_CANCEL, subjectId: settlementId, dedupeKey: `cancel:${settlementId}`, payload: { settlementId } });
      await recordTransition(tx, { actor: 'payments', organizationId: (await this.visible(c))[0], action: 'FUNDS_HOLD_FAILED', resourceType: 'Settlement', resourceId: settlementId, previousState: 'RESERVED', resultingState: 'CANCEL_PENDING', reasonCode: result.status, visibleTo: await this.visible(c), outcome: 'FAILED' });
    });
    return { done: true as const };
  }

  private async onTransferred(tx: Tx, op: LedgerOperation, settlement: LedgerSettlement) {
    const { settlementId, visibleTo } = op.context as { settlementId: string; visibleTo: string[] };
    await tx.settlementCase.update({ where: { settlementId }, data: { sagaState: 'RELEASE_PENDING', ledgerState: settlement.state, transferTxId: settlement.transferTxId } });
    const c = await tx.settlementCase.findUniqueOrThrow({ where: { settlementId } });
    await enqueueJob(tx, { jobType: PAYMENT_RELEASE, subjectId: settlementId, dedupeKey: `release:${settlementId}`, payload: { settlementId } });
    await this.deps.projections.queue(tx, { assetId: c.assetId, offeringIds: [c.offeringId], participantIds: [c.sellerParticipantId, c.buyerParticipantId], settlementId }, `transferred:${settlementId}`);
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'OWNERSHIP_TRANSFERRED', resourceType: 'Settlement', resourceId: settlementId, previousState: 'TRANSFER_PENDING', resultingState: 'PAYMENT_RELEASE_PENDING', visibleTo });
  }

  async runRelease(settlementId: string) {
    const c = await this.db.settlementCase.findUnique({ where: { settlementId } });
    if (!c || c.sagaState !== 'RELEASE_PENDING' || !c.transferTxId || !c.holdRef) return { done: true as const };
    const result = await this.deps.payments.releaseToSeller({ ...this.terms(c, await this.consentDigest(settlementId)), holdRef: c.holdRef, transferTxId: c.transferTxId });
    if (result.status !== 'RELEASED') return { done: false as const, code: result.status, message: 'release failed' };
    const proofHash = sha256Hex(result.envelope);
    await this.db.$transaction(async (tx) => {
      // Persist the provider receipt before submitting it to the ledger.
      await this.move(tx, settlementId, ['RELEASE_PENDING'], 'RELEASED_PENDING_CONFIRM', { releaseReceipt: result.envelope });
      await this.deps.ledgerOps.enqueue(tx, {
        id: uuid(),
        call: { identity: 'relay', ...settlementCalls.confirmPaymentReleased({ settlementId, proofHash }, result.envelope) },
        subjectType: 'Settlement', subjectId: settlementId, onCommit: 'settlement.completed', onReject: 'settlement.confirmRejected',
        context: { settlementId, visibleTo: await this.visible(c) }, createdBy: 'worker',
      });
    });
    return { done: true as const };
  }

  private async onCompleted(tx: Tx, op: LedgerOperation, settlement: LedgerSettlement) {
    const { settlementId, visibleTo } = op.context as { settlementId: string; visibleTo: string[] };
    const c = await tx.settlementCase.update({ where: { settlementId }, data: { sagaState: 'COMPLETED', ledgerState: settlement.state } });
    const buyerHolding = await tx.holding.findUnique({ where: { assetId_participantId: { assetId: c.assetId, participantId: c.buyerParticipantId } } });
    const asset = await tx.asset.findUnique({ where: { assetId: c.assetId } });
    if (asset?.totalUnits && buyerHolding && buyerHolding.ownedUnits === asset.totalUnits) {
      const buyerOrg = await tx.organization.findUnique({ where: { ledgerParticipantId: c.buyerParticipantId } });
      if (buyerOrg) await tx.asset.update({ where: { assetId: c.assetId }, data: { currentOwnerId: buyerOrg.id } });
    }
    await this.deps.projections.queue(tx, { assetId: c.assetId, offeringIds: [c.offeringId], participantIds: [c.sellerParticipantId, c.buyerParticipantId], settlementId }, `completed:${settlementId}`);
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'SETTLEMENT_COMPLETED', resourceType: 'Settlement', resourceId: settlementId, previousState: 'RELEASED_PENDING_CONFIRM', resultingState: 'COMPLETED', visibleTo });
  }

  // ------------------------------------------------------------------ cancellation

  async cancelChallenge(actor: Actor, settlementId: string, reasonCode: string) {
    const c = await this.loadSettlement(actor, settlementId, 'buyer');
    if (!isRuleCode(reasonCode)) throw unprocessable('INVALID_REASON_CODE');
    await this.assertCancellable(c);
    const keyId = await this.deps.challenges.keyFor(actor, c.buyerParticipantId);
    const request = { settlementId, reasonCode };
    const payload = encodeGoBytes(actionPayloadSpec(BeginCancellationSpec), { channelId: this.deps.config.DRUNIX_CHANNEL, action: 'BeginReservationCancellation', keyId, request });
    return this.deps.challenges.create(this.db, {
      actor, participantId: c.buyerParticipantId, keyId, domain: ASSET_ACTION_DOMAIN, payload, purpose: 'CANCELLATION', subjectType: 'Settlement', subjectId: settlementId,
      context: { request }, display: { settlementId, reasonCode, units: c.units.toString(), totalMinor: c.totalMinor.toString() },
    });
  }

  private async assertCancellable(c: SettlementCase) {
    if (!['RESERVED', 'TRANSFER_PENDING', 'CANCEL_REQUIRED'].includes(c.sagaState)) throw conflict('SETTLEMENT_NOT_CANCELLABLE', `Settlement is ${c.sagaState}`);
    // Never cancel while a transfer attempt may still commit (plan section 7.3).
    const inflight = await this.db.ledgerOperation.count({ where: { subjectId: c.settlementId, functionName: 'TransferReservedUnits', status: { in: ['INTENT', 'SUBMITTED', 'UNKNOWN'] } } });
    if (inflight > 0) throw conflict('TRANSFER_IN_FLIGHT', 'An ownership transfer is in progress; try again when it resolves');
  }

  async cancel(actor: Actor, settlementId: string, approval: Approval, requestId?: string) {
    const c = await this.loadSettlement(actor, settlementId, 'buyer');
    await this.assertCancellable(c);
    const { challenge, signatureBase64 } = await this.deps.challenges.verify(actor, approval, { subjectType: 'Settlement', subjectId: settlementId, purpose: 'CANCELLATION' });
    const { request } = challenge.context as { request: { settlementId: string; reasonCode: string } };
    const operationId = uuid();
    await this.db.$transaction(async (tx) => {
      await this.deps.challenges.consume(tx, challenge.id, signatureBase64);
      if (!(await this.move(tx, settlementId, ['RESERVED', 'TRANSFER_PENDING', 'CANCEL_REQUIRED'], 'CANCEL_PENDING', { cancelReasonCode: request.reasonCode }))) {
        throw conflict('SETTLEMENT_NOT_CANCELLABLE', 'The settlement moved on; reload it');
      }
      await this.deps.ledgerOps.enqueue(tx, {
        id: operationId,
        call: { identity: 'relay', ...settlementCalls.beginCancellation(request, { keyId: challenge.keyId, signatureBase64 }) },
        subjectType: 'Settlement', subjectId: settlementId, onCommit: 'settlement.cancellationStarted', onReject: 'settlement.cancellationRejected',
        context: { settlementId, previousSaga: c.sagaState, actorUserId: actor.userId, visibleTo: await this.visible(c) }, createdBy: actor.userId,
      });
      await recordTransition(tx, { actor: actor.userId, organizationId: actor.organizationId, action: 'REQUEST_CANCELLATION', resourceType: 'Settlement', resourceId: settlementId, previousState: c.sagaState, resultingState: 'CANCEL_PENDING', reasonCode: request.reasonCode, visibleTo: await this.visible(c), requestId });
    });
    return { operationId, status: 'PENDING', statusUrl: `/api/operations/${operationId}`, settlementUrl: `/api/settlements/${settlementId}` };
  }

  private async onCancellationStarted(tx: Tx, op: LedgerOperation) {
    const { settlementId } = op.context as { settlementId: string };
    await tx.settlementCase.update({ where: { settlementId }, data: { ledgerState: 'CANCELLATION_PENDING' } });
    await enqueueJob(tx, { jobType: PAYMENT_CANCEL, subjectId: settlementId, dedupeKey: `cancel:${settlementId}`, payload: { settlementId } });
  }

  async runCancel(settlementId: string) {
    const c = await this.db.settlementCase.findUnique({ where: { settlementId } });
    if (!c || c.sagaState !== 'CANCEL_PENDING') return { done: true as const };
    const result = await this.deps.payments.cancelHold({ ...this.terms(c, await this.consentDigest(settlementId)), holdRef: c.holdRef });
    if (result.status !== 'CANCELLED') {
      await this.move(this.db, settlementId, ['CANCEL_PENDING'], 'NEEDS_INVESTIGATION', { lastErrorCode: result.status });
      await this.db.discrepancy.create({ data: { kind: 'CANCEL_AFTER_RELEASE', subjectType: 'Settlement', subjectId: settlementId, details: { status: result.status } } });
      return { done: true as const };
    }
    const proofHash = sha256Hex(result.envelope);
    await this.db.$transaction(async (tx) => {
      await tx.settlementCase.update({ where: { settlementId }, data: { cancelReceipt: result.envelope } });
      await this.deps.ledgerOps.enqueue(tx, {
        id: uuid(),
        call: { identity: 'relay', ...settlementCalls.cancelReservation({ settlementId, proofHash }, result.envelope) },
        subjectType: 'Settlement', subjectId: settlementId, onCommit: 'settlement.cancelled', onReject: 'settlement.cancelRejected',
        context: { settlementId, visibleTo: await this.visible(c) }, createdBy: 'worker',
      });
    });
    return { done: true as const };
  }

  private async onCancelled(tx: Tx, op: LedgerOperation, settlement: LedgerSettlement) {
    const { settlementId, visibleTo } = op.context as { settlementId: string; visibleTo: string[] };
    const c = await tx.settlementCase.update({ where: { settlementId }, data: { sagaState: 'CANCELLED', ledgerState: settlement.state } });
    await tx.purchaseConsent.update({ where: { purchaseId: settlementId }, data: { status: 'CANCELLED' } });
    await this.deps.projections.queue(tx, { assetId: c.assetId, offeringIds: [c.offeringId], participantIds: [c.sellerParticipantId], settlementId }, `cancelled:${settlementId}`);
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: 'SETTLEMENT_CANCELLED', resourceType: 'Settlement', resourceId: settlementId, resultingState: 'CANCELLED', reasonCode: c.cancelReasonCode, visibleTo });
  }

  private async onSagaRejected(tx: Tx, op: LedgerOperation, code: string, next: string | null) {
    const { settlementId, visibleTo, previousSaga } = op.context as { settlementId: string; visibleTo: string[]; previousSaga?: string };
    const state = next ?? previousSaga ?? 'NEEDS_INVESTIGATION';
    await tx.settlementCase.update({ where: { settlementId }, data: { sagaState: state, lastErrorCode: code } });
    if (state === 'NEEDS_INVESTIGATION') {
      await tx.discrepancy.create({ data: { kind: 'SETTLEMENT_STEP_REJECTED', subjectType: 'Settlement', subjectId: settlementId, details: { operationId: op.id, function: op.functionName, code } } });
    }
    await recordTransition(tx, { actor: 'ledger', organizationId: visibleTo[0], action: op.functionName, resourceType: 'Settlement', resourceId: settlementId, resultingState: state, reasonCode: code, visibleTo, outcome: 'REJECTED' });
  }

  // ------------------------------------------------------------------ expiry (called by the scheduler)

  /** Expires unsigned consents and releases reservations whose consent expired before any hold. */
  async expire(now = new Date()): Promise<{ expiredConsents: number; releasedReservations: number }> {
    const expired = await this.db.purchaseConsent.updateMany({
      where: { status: { in: ['AWAITING_SIGNATURE', 'AWAITING_SELLER_APPROVAL'] }, expiresAt: { lte: now } },
      data: { status: 'EXPIRED', failureCode: 'PURCHASE_EXPIRED' },
    });
    const stale = await this.db.purchaseConsent.findMany({ where: { status: 'RESERVED', expiresAt: { lte: now } }, select: { purchaseId: true } });
    let released = 0;
    for (const { purchaseId } of stale) {
      const moved = await this.db.$transaction(async (tx) => {
        if (!(await this.move(tx, purchaseId, ['RESERVED'], 'CANCEL_PENDING', { cancelReasonCode: 'PURCHASE_EXPIRED' }))) return false;
        await enqueueJob(tx, { jobType: PAYMENT_CANCEL, subjectId: purchaseId, dedupeKey: `cancel:${purchaseId}`, payload: { settlementId: purchaseId } });
        return true;
      });
      if (moved) released += 1;
    }
    return { expiredConsents: expired.count, releasedReservations: released };
  }

  // ------------------------------------------------------------------ reads

  private async loadSettlement(actor: Actor, settlementId: string, as: 'buyer' | 'either'): Promise<SettlementCase> {
    const c = await this.db.settlementCase.findUnique({ where: { settlementId } });
    const p = actor.participantId;
    const ops = actor.permissions.includes('operations:settlements');
    const allowed = c && (c.buyerParticipantId === p || (as === 'either' && (c.sellerParticipantId === p || ops)));
    if (!c || !allowed) throw notFound('SETTLEMENT_NOT_FOUND');
    return c;
  }

  async settlementView(actor: Actor, settlementId: string) {
    const c = await this.loadSettlement(actor, settlementId, 'either');
    const ownership = c.sagaState === 'COMPLETED' || c.ledgerState === 'PAYMENT_RELEASE_PENDING' || c.ledgerState === 'COMPLETED' ? 'TRANSFERRED' : c.sagaState === 'CANCELLED' ? 'RETURNED_TO_OFFER' : 'RESERVED';
    const payment = { RESERVED: 'NOT_STARTED', HOLD_PENDING: 'HOLD_PENDING', TRANSFER_PENDING: 'HELD', RELEASE_PENDING: 'HELD', RELEASED_PENDING_CONFIRM: 'RELEASED', COMPLETED: 'RELEASED', CANCEL_PENDING: 'CANCELLING', CANCELLED: 'CANCELLED', CANCEL_REQUIRED: 'HELD', NEEDS_INVESTIGATION: 'UNDER_REVIEW' }[c.sagaState] ?? c.sagaState;
    const actions = c.buyerParticipantId === actor.participantId && ['RESERVED', 'TRANSFER_PENDING', 'CANCEL_REQUIRED'].includes(c.sagaState)
      ? [{ code: 'CANCEL', method: 'POST', href: `/api/settlements/${settlementId}/cancel-challenges` }]
      : [];
    return toHttp({
      id: settlementId, settlementId, purchaseId: settlementId, status: c.sagaState, revision: c.updatedAt.toISOString(), reasonCode: c.lastErrorCode ?? c.cancelReasonCode ?? undefined,
      assetId: c.assetId, offeringId: c.offeringId, buyerId: c.buyerParticipantId, sellerId: c.sellerParticipantId, units: c.units, totalMinor: c.totalMinor, currency: c.currency,
      reservationStatus: c.ledgerState, paymentStatus: payment, ownershipStatus: ownership, transferTxId: c.transferTxId, allowedActions: actions,
    });
  }

  async purchaseView(actor: Actor, purchaseId: string) {
    const consent = await this.loadConsent(actor, purchaseId, 'either');
    const settlement = await this.db.settlementCase.findUnique({ where: { settlementId: purchaseId } });
    const actions = [];
    if (consent.status === 'AWAITING_SIGNATURE' && consent.buyerParticipantId === actor.participantId) actions.push({ code: 'CONFIRM', method: 'POST', href: `/api/purchases/${purchaseId}/confirm` });
    if (consent.status === 'AWAITING_SELLER_APPROVAL' && consent.sellerParticipantId === actor.participantId) actions.push({ code: 'DECIDE_QUOTE', method: 'POST', href: `/api/quotes/${purchaseId}/decision` });
    return toHttp({
      id: purchaseId, purchaseId, status: consent.status, revision: consent.updatedAt.toISOString(), reasonCode: consent.failureCode ?? undefined,
      terms: JSON.parse(Buffer.from(consent.canonicalPayload).toString('utf8')), settlement: settlement ? { status: settlement.sagaState, url: `/api/settlements/${purchaseId}` } : null,
      allowedActions: actions,
    });
  }
}
