// Purchase settlement worker. Order: provider hold -> ReserveUnits -> TransferReservedUnits (hold
// receipt) -> provider release -> ConfirmPaymentReleased (release receipt). A rejected reservation
// cancels the unused hold; a rejected transfer is fenced with BeginReservationCancellation before
// the hold is cancelled and CancelReservation returns the units. Ledger UNKNOWN outcomes are
// resubmitted unchanged (the chaincode replays them) and never compensated.
import type { OutboxMessage, PurchaseConsent, SettlementWorkflow } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/prisma';
import { getPaymentAdapter } from '../integrations/payments/simulator.adapter';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { actionPayloadSpec, BeginCancellationSpec, EnvelopeSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import type { SettlementTerms } from '../ports/payment.port';
import { createAuditEvent } from '../utils/audit';
import { completeJob, enqueueJob, inMs, retryJob } from '../workers/jobs';
import { ASSET_ACTION_DOMAIN } from './asset-action.service';
import { evaluate, markCommitted, submitTracked } from './ledger-call.service';
import { signAsParticipant } from './participant-signer.service';
import { refreshAsset } from './servicing.service';

export const SETTLEMENT_JOB = 'SETTLEMENT_ADVANCE';
export const TERMINAL = ['COMPLETED', 'CANCELLED', 'FUNDS_HOLD_FAILED', 'NEEDS_INVESTIGATION'];
const RETRY_MS = 15_000;

type Purchase = PurchaseConsent & { settlement: SettlementWorkflow | null };
type Step = { next: string; failureCode?: string } | { retry: string };

export function queueSettlement(db: Parameters<typeof enqueueJob>[0], purchaseId: string) {
  return enqueueJob(db, { jobType: SETTLEMENT_JOB, dedupeKey: `settlement:${purchaseId}`, subjectId: purchaseId, payload: { purchaseId } });
}

const terms = (p: PurchaseConsent): SettlementTerms => ({
  settlementId: p.id, consentDigest: p.payloadHash, buyerId: p.buyerParticipantId, sellerId: p.sellerParticipantId,
  totalMinor: p.totalMinor.toString(), currency: p.currency,
});

async function ledgerStep(p: Purchase, step: string, fn: string, args: string[], transient: Record<string, Buffer>) {
  return submitTracked({
    operationId: `${step}:${p.id}`, type: `SETTLEMENT_${step.toUpperCase()}`, assetId: p.assetId,
    counterparties: [p.buyerParticipantId, p.sellerParticipantId], amountMinor: p.totalMinor, currency: p.currency,
    subjectType: 'PurchaseConsent', subjectId: p.id,
    call: { identity: 'relay', contract: 'AssetContract', fn, args, transient },
  });
}

/** Re-reads offering, holdings and asset version after a settlement write and projects them. */
async function projectInventory(p: Purchase) {
  const [offering, buyer, seller, asset] = await Promise.all([
    evaluate('QueryContract', 'ReadOffering', p.assetId, p.ledgerOfferingId),
    evaluate('QueryContract', 'ReadHolding', p.assetId, p.buyerParticipantId),
    evaluate('QueryContract', 'ReadHolding', p.assetId, p.sellerParticipantId),
    refreshAsset(p.assetId),
  ]);
  return { offering: offering.ok ? offering.value : null, holdings: [buyer, seller].flatMap((h) => (h.ok ? [h.value] : [])), asset };
}

async function applyInventory(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], p: Purchase, txId: string,
  view: Awaited<ReturnType<typeof projectInventory>>) {
  if (view.offering) {
    await tx.marketplaceListing.updateMany({ where: { assetId: p.assetId, ledgerOfferingId: p.ledgerOfferingId }, data: {
      availableUnits: BigInt(view.offering.availableUnits), reservedUnits: BigInt(view.offering.reservedUnits), status: view.offering.status,
    } });
  }
  for (const h of view.holdings) {
    const data = { ownedUnits: BigInt(h.ownedUnits), lockedUnits: BigInt(h.lockedUnits), ledgerTxId: txId };
    await tx.holding.upsert({ where: { assetId_holderParticipantId: { assetId: p.assetId, holderParticipantId: h.ownerId } },
      update: data, create: { assetId: p.assetId, holderParticipantId: h.ownerId, ...data } });
  }
  if (view.asset) await tx.asset.update({ where: { assetId: p.assetId }, data: view.asset });
}

async function receipt(kind: 'HOLD' | 'RELEASE' | 'CANCEL', p: Purchase) {
  const status = await getPaymentAdapter().getStatus(kind, p.id);
  return status.status === 'SUCCEEDED' ? status : null;
}

const proof = (envelope: Buffer, settlementId: string) => JSON.stringify({ settlementId, proofHash: sha256Hex(envelope) });

/** Runs one state transition. */
async function step(p: Purchase): Promise<Step> {
  const state = p.settlement!.state;
  const provider = getPaymentAdapter();
  switch (state) {
    case 'CREATED': {
      const hold = await provider.placeHold(terms(p));
      return hold.status === 'SUCCEEDED' ? { next: 'HELD' } : { next: 'FUNDS_HOLD_FAILED', failureCode: hold.code };
    }
    case 'HELD': {
      const envelope = encodeGoBytes(EnvelopeSpec, {
        payloadBase64: Buffer.from(p.payload).toString('base64'), signatureBase64: Buffer.from(p.buyerSignature).toString('base64'),
      });
      const transient: Record<string, Buffer> = { purchaseConsent: envelope };
      if (p.sellerSignature && p.sellerKeyId) {
        transient.sellerApproval = Buffer.from(JSON.stringify({ keyId: p.sellerKeyId, signatureBase64: Buffer.from(p.sellerSignature).toString('base64') }));
      }
      const outcome = await ledgerStep(p, 'reserve', 'ReserveUnits', [p.id], transient);
      if (outcome.outcome === 'UNKNOWN') return { retry: 'LEDGER_OUTCOME_UNKNOWN' };
      if (outcome.outcome === 'REJECTED') return { next: 'RESERVATION_REJECTED', failureCode: outcome.code };
      const view = await projectInventory(p);
      await prisma.$transaction(async (tx) => {
        await applyInventory(tx, p, outcome.txId, view);
        await tx.marketplaceOrder.updateMany({ where: { id: p.orderId ?? '' }, data: { status: 'RESERVED', ledgerReservationTxId: outcome.txId } });
        await markCommitted(tx, `reserve:${p.id}`, outcome.attemptId, outcome.txId);
      });
      return { next: 'RESERVED' };
    }
    case 'RESERVATION_REJECTED': {
      // Nothing was reserved on the ledger: release the unused hold (or certify none exists).
      const held = await receipt('HOLD', p);
      const cancel = await provider.cancelHold({ ...terms(p), holdRef: held?.holdRef ?? '' });
      return cancel.status === 'SUCCEEDED' ? { next: 'CANCELLED' } : { next: 'NEEDS_INVESTIGATION', failureCode: cancel.code };
    }
    case 'RESERVED': {
      const held = await receipt('HOLD', p);
      if (!held?.receipt) return { next: 'NEEDS_INVESTIGATION', failureCode: 'HOLD_RECEIPT_MISSING' };
      const outcome = await ledgerStep(p, 'transfer', 'TransferReservedUnits', [proof(held.receipt.envelope, p.id)], { paymentReceipt: held.receipt.envelope });
      if (outcome.outcome === 'UNKNOWN') return { retry: 'LEDGER_OUTCOME_UNKNOWN' };
      if (outcome.outcome === 'REJECTED') return { next: 'TRANSFER_REJECTED', failureCode: outcome.code };
      const view = await projectInventory(p);
      await prisma.$transaction(async (tx) => {
        await applyInventory(tx, p, outcome.txId, view);
        await tx.settlementWorkflow.update({ where: { id: p.id }, data: { ownershipTxId: (outcome.result as { transferTxId: string }).transferTxId } });
        await markCommitted(tx, `transfer:${p.id}`, outcome.attemptId, outcome.txId);
      });
      return { next: 'TRANSFERRED' };
    }
    case 'TRANSFER_REJECTED': {
      const request = { settlementId: p.id, reasonCode: 'TRANSFER_REJECTED' };
      const bytes = encodeGoBytes(actionPayloadSpec(BeginCancellationSpec), {
        channelId: p.channelId, action: 'BeginReservationCancellation', keyId: p.buyerKeyId, request,
      });
      const approval = await signAsParticipant(p.channelId, p.buyerParticipantId, ASSET_ACTION_DOMAIN, bytes, p.buyerKeyId);
      const outcome = await ledgerStep(p, 'fence', 'BeginReservationCancellation', [JSON.stringify(request)],
        { actionApproval: Buffer.from(JSON.stringify(approval)) });
      if (outcome.outcome === 'UNKNOWN') return { retry: 'LEDGER_OUTCOME_UNKNOWN' };
      if (outcome.outcome === 'REJECTED') return { next: 'NEEDS_INVESTIGATION', failureCode: outcome.code };
      await prisma.$transaction((tx) => markCommitted(tx, `fence:${p.id}`, outcome.attemptId, outcome.txId));
      return { next: 'CANCELLATION_PENDING' };
    }
    case 'CANCELLATION_PENDING': {
      const held = await receipt('HOLD', p);
      const cancel = await provider.cancelHold({ ...terms(p), holdRef: held?.holdRef ?? '' });
      if (cancel.status !== 'SUCCEEDED') return { next: 'NEEDS_INVESTIGATION', failureCode: cancel.code };
      const outcome = await ledgerStep(p, 'cancel', 'CancelReservation', [proof(cancel.receipt.envelope, p.id)], { paymentReceipt: cancel.receipt.envelope });
      if (outcome.outcome === 'UNKNOWN') return { retry: 'LEDGER_OUTCOME_UNKNOWN' };
      if (outcome.outcome === 'REJECTED') return { next: 'NEEDS_INVESTIGATION', failureCode: outcome.code };
      const view = await projectInventory(p);
      await prisma.$transaction(async (tx) => {
        await applyInventory(tx, p, outcome.txId, view);
        await markCommitted(tx, `cancel:${p.id}`, outcome.attemptId, outcome.txId);
      });
      return { next: 'CANCELLED' };
    }
    case 'TRANSFERRED': {
      const held = await receipt('HOLD', p);
      const transferTxId = p.settlement!.ownershipTxId;
      if (!held?.holdRef || !transferTxId) return { next: 'NEEDS_INVESTIGATION', failureCode: 'TRANSFER_REFERENCE_MISSING' };
      const release = await provider.releaseToSeller({ ...terms(p), holdRef: held.holdRef, transferTxId });
      return release.status === 'SUCCEEDED' ? { next: 'RELEASED' } : { retry: release.code };
    }
    case 'RELEASED': {
      const released = await receipt('RELEASE', p);
      if (!released?.receipt) return { next: 'NEEDS_INVESTIGATION', failureCode: 'RELEASE_RECEIPT_MISSING' };
      const outcome = await ledgerStep(p, 'confirm', 'ConfirmPaymentReleased', [proof(released.receipt.envelope, p.id)], { paymentReceipt: released.receipt.envelope });
      if (outcome.outcome === 'UNKNOWN') return { retry: 'LEDGER_OUTCOME_UNKNOWN' };
      if (outcome.outcome === 'REJECTED') return { next: 'NEEDS_INVESTIGATION', failureCode: outcome.code };
      await prisma.$transaction(async (tx) => {
        await tx.settlementWorkflow.update({ where: { id: p.id }, data: { releaseTxId: outcome.txId } });
        await markCommitted(tx, `confirm:${p.id}`, outcome.attemptId, outcome.txId);
      });
      return { next: 'COMPLETED' };
    }
    default:
      return { next: state };
  }
}

const ORDER_STATUS: Record<string, string> = {
  COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED', FUNDS_HOLD_FAILED: 'FAILED', NEEDS_INVESTIGATION: 'UNDER_REVIEW',
};

export async function runSettlement(job: OutboxMessage) {
  const { purchaseId } = z.object({ purchaseId: z.string() }).parse(job.payload);
  for (let i = 0; i < 12; i += 1) {
    const purchase = await prisma.purchaseConsent.findUnique({ where: { id: purchaseId }, include: { settlement: true } });
    if (!purchase?.settlement || TERMINAL.includes(purchase.settlement.state)) return completeJob(prisma, job);
    const from = purchase.settlement.state;
    const result = await step(purchase);
    if ('retry' in result) return retryJob(prisma, job, result.retry, inMs(RETRY_MS));
    await prisma.$transaction(async (tx) => {
      const moved = await tx.settlementWorkflow.updateMany({ where: { id: purchaseId, state: from },
        data: { state: result.next, paymentProvider: getPaymentAdapter().providerId, ...(result.failureCode ? { failureCode: result.failureCode } : {}) } });
      if (!moved.count) return;
      if (ORDER_STATUS[result.next] && purchase.orderId) {
        await tx.marketplaceOrder.update({ where: { id: purchase.orderId }, data: { status: ORDER_STATUS[result.next] } });
      }
      if (result.next === 'COMPLETED' || result.next === 'CANCELLED' || result.next === 'FUNDS_HOLD_FAILED') {
        await tx.financingRequest.updateMany({ where: { selectedResponseId: purchaseId, status: 'LISTED' },
          data: { status: result.next === 'COMPLETED' ? 'CLOSED' : 'FAILED' } });
      }
      await createAuditEvent(tx, { actor: 'settlement-worker', organizationId: purchase.buyerParticipantId,
        action: `SETTLEMENT_${result.next}`, resourceType: 'SettlementWorkflow', resourceId: purchaseId, outcome: result.next,
        note: result.failureCode });
    });
  }
  await retryJob(prisma, job, 'CONTINUE', new Date());
}
