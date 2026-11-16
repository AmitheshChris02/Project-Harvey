import prisma from '../config/prisma';
import * as invoiceRepository from '../repositories/invoice.repository';
import { checkIdempotency } from '../utils/idempotency';
import { ConflictError, NotFoundError } from '../utils/errors';
import { createAuditEvent } from '../utils/audit';
import { buildBusinessTransactionRef } from '../utils/idempotency';
import type { CreateInvoiceInput, DisputeInvoiceInput, VerifyInvoiceInput, RequestPurchaseInput, MakeOfferInput, AcceptOfferInput } from '../validators/invoice.validator';
import type { AuthenticatedUser } from '../types';
import type { InvoiceResponse } from '../repositories/invoice.repository';

// ---------------------------------------------------------------------------
// createInvoice
// Requirements: 6.1–6.5
// ---------------------------------------------------------------------------
export async function createInvoice(
  input: CreateInvoiceInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  return invoiceRepository.createInvoiceWithTransaction({ input, user, idempotencyKey });
}

// ---------------------------------------------------------------------------
// acknowledgeInvoice
// Requirements: 7.1–7.4
// ---------------------------------------------------------------------------
export async function acknowledgeInvoice(
  assetId: string,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  const invoice = await invoiceRepository.findInvoiceById(assetId);

  if (invoice.invoiceDetails?.acknowledgementStatus === 'DISPUTED') {
    throw new ConflictError('Invoice is disputed and cannot be acknowledged');
  }

  return prisma.$transaction(async (tx) => {
    await invoiceRepository.updateAcknowledgementWithEvent(
      assetId, 'ACKNOWLEDGED', user.id, user.organizationId, idempotencyKey, tx,
    );

    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'ACKNOWLEDGE_INVOICE',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
    });

    const updated = await tx.asset.findUnique({
      where: { assetId },
      include: { invoiceDetails: true },
    });

    return updated as unknown as InvoiceResponse;
  });
}

// ---------------------------------------------------------------------------
// disputeInvoice
// Requirements: 8.1–8.4
// ---------------------------------------------------------------------------
export async function disputeInvoice(
  assetId: string,
  input: DisputeInvoiceInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  await invoiceRepository.findInvoiceById(assetId);

  return prisma.$transaction(async (tx) => {
    await invoiceRepository.updateDispute(
      assetId, input.disputeReason, user.id, user.organizationId, idempotencyKey, tx,
    );

    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'DISPUTE_INVOICE',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
    });

    const updated = await tx.asset.findUnique({
      where: { assetId },
      include: { invoiceDetails: true },
    });

    return updated as unknown as InvoiceResponse;
  });
}

// ---------------------------------------------------------------------------
// verifyInvoice
// Requirements: 9.1–9.4
// ---------------------------------------------------------------------------
export async function verifyInvoice(
  assetId: string,
  input: VerifyInvoiceInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  const invoice = await invoiceRepository.findInvoiceById(assetId);

  if (invoice.verificationStatus === 'VERIFIED' || invoice.verificationStatus === 'REJECTED') {
    throw new ConflictError(`Invoice verification is already final: ${invoice.verificationStatus}`);
  }

  return prisma.$transaction(async (tx) => {
    await invoiceRepository.updateVerification(
      assetId, input.outcome, input.reason, user.id, user.organizationId, idempotencyKey, tx,
    );

    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'VERIFY_INVOICE',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
    });

    const updated = await tx.asset.findUnique({
      where: { assetId },
      include: { invoiceDetails: true },
    });

    return updated as unknown as InvoiceResponse;
  });
}

// ---------------------------------------------------------------------------
// requestPurchase
// Requirements: 10.1–10.4
// ---------------------------------------------------------------------------
export async function requestPurchase(
  assetId: string,
  input: RequestPurchaseInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  const invoice = await invoiceRepository.findInvoiceById(assetId);
  const purchaseStatus = invoice.invoiceDetails?.purchaseStatus;

  if (purchaseStatus === 'REQUESTED' || purchaseStatus === 'OFFERED' || purchaseStatus === 'FINANCED') {
    throw new ConflictError(`A purchase is already in progress: ${purchaseStatus}`);
  }

  return prisma.$transaction(async (tx) => {
    await invoiceRepository.createPurchaseRequest(
      { assetId, user, idempotencyKey, requestedFinancierOrgId: input.requestedFinancierOrgId },
      tx,
    );

    const updated = await tx.asset.findUnique({
      where: { assetId },
      include: { invoiceDetails: true },
    });

    return updated as unknown as InvoiceResponse;
  });
}

// ---------------------------------------------------------------------------
// makeOffer
// Requirements: 11.1–11.5
// ---------------------------------------------------------------------------
export async function makeOffer(
  assetId: string,
  input: MakeOfferInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<{ businessTransactionId: string }> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as { businessTransactionId: string };

  const invoice = await invoiceRepository.findInvoiceById(assetId);

  if (invoice.verificationStatus !== 'VERIFIED') {
    throw new ConflictError(`Invoice is not verified: ${invoice.verificationStatus}`);
  }

  if (invoice.invoiceDetails?.acknowledgementStatus !== 'ACKNOWLEDGED') {
    throw new ConflictError('Invoice has not been acknowledged by the obligor');
  }

  if (invoice.invoiceDetails?.purchaseStatus === 'FINANCED') {
    throw new ConflictError('Invoice is already financed');
  }

  return prisma.$transaction(async (tx) => {
    return invoiceRepository.createOffer({ assetId, user, idempotencyKey, amount: input.amount }, tx);
  });
}

// ---------------------------------------------------------------------------
// acceptOffer
// Requirements: 12.1–12.5
// ---------------------------------------------------------------------------
export async function acceptOffer(
  assetId: string,
  input: AcceptOfferInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<InvoiceResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as InvoiceResponse;

  const invoice = await invoiceRepository.findInvoiceById(assetId);

  if (invoice.invoiceDetails?.purchaseStatus === 'FINANCED') {
    throw new ConflictError('Invoice is already financed');
  }

  if (invoice.invoiceDetails?.purchaseStatus !== 'OFFERED') {
    throw new ConflictError('No pending offer to accept');
  }

  if (invoice.verificationStatus !== 'VERIFIED') {
    throw new ConflictError('Invoice must be verified before accepting an offer');
  }

  if (invoice.pledgeStatus !== 'FREE') {
    throw new ConflictError('Invoice is pledged and cannot be transferred');
  }

  const offer = await invoiceRepository.findPendingOffer(assetId);
  if (!offer) {
    throw new NotFoundError('Offer', assetId);
  }

  const financierOrgId = offer.counterparties[0] ?? user.organizationId;

  return prisma.$transaction(async (tx) => {
    // Create SettlementWorkflow
    const offerAmount = offer.amount ? Number(offer.amount) : 0;
    await tx.settlementWorkflow.create({
      data: {
        assetId,
        buyerId: financierOrgId,
        sellerId: user.organizationId,
        amount: offerAmount,
        currency: 'INR',
        state: 'COMPLETED',
        expiresAt: new Date(Date.now() + 1000),
        completedAt: new Date(),
      },
    });

    return invoiceRepository.acceptOffer(
      { assetId, user, idempotencyKey, businessTransactionId: input.businessTransactionId, financierOrgId },
      tx,
    );
  });
}
