import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { createAuditEvent } from '../utils/audit';
import { generateId } from '../utils';
import { buildBusinessTransactionRef } from '../utils/idempotency';
import type { AuthenticatedUser } from '../types';

// ---------------------------------------------------------------------------
// Transaction client type (mirrors the pattern used in audit.ts)
// ---------------------------------------------------------------------------

type TxClient = Parameters<Parameters<typeof prisma['$transaction']>[0]>[0];

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface InvoiceDetailData {
  invoiceNumber: string;
  supplierId: string;
  buyerId: string;
  deliveryReference: string;
  paymentTerms: number;
  acknowledgementStatus: string;
  disputeReason: string | null;
  purchaseStatus: string;
}

export interface InvoiceResponse {
  assetId: string;
  assetType: string;
  legalInstrumentType: string;
  faceValue: string;
  currency: string;
  issueDate: string;
  dueDateOrMaturity: string;
  verificationStatus: string;
  pledgeStatus: string;
  lifecycleStatus: string;
  ledgerState: string;
  ledgerTxId: string | null;
  issuerOrOriginatorId: string;
  obligorId: string;
  currentOwnerId: string | null;
  transferRestrictions: string[];
  invoiceDetails: InvoiceDetailData | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Params for repository functions
// ---------------------------------------------------------------------------

export interface CreateInvoiceInput {
  invoiceNumber: string;
  buyerId: string;
  supplierId: string;
  deliveryReference: string;
  paymentTerms: number;
  faceValue: number;
  currency: string;
  issueDate: Date;
  dueDateOrMaturity: Date;
}

export interface CreateInvoiceParams {
  input: CreateInvoiceInput;
  user: AuthenticatedUser;
  idempotencyKey: string;
}

export interface CreatePurchaseRequestParams {
  assetId: string;
  user: AuthenticatedUser;
  idempotencyKey: string;
  requestedFinancierOrgId?: string;
}

export interface CreateOfferParams {
  assetId: string;
  user: AuthenticatedUser;
  idempotencyKey: string;
  amount: number;
}

export interface AcceptOfferParams {
  assetId: string;
  user: AuthenticatedUser;
  idempotencyKey: string;
  businessTransactionId: string;
  financierOrgId: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type AssetWithInvoice = Prisma.AssetGetPayload<{
  include: { invoiceDetails: true };
}>;

function buildInvoiceResponse(asset: AssetWithInvoice): InvoiceResponse {
  return {
    assetId: asset.assetId,
    assetType: asset.assetType,
    legalInstrumentType: asset.legalInstrumentType,
    faceValue: asset.faceValue.toString(),
    currency: asset.currency,
    issueDate: asset.issueDate.toISOString(),
    dueDateOrMaturity: asset.dueDateOrMaturity.toISOString(),
    verificationStatus: asset.verificationStatus,
    pledgeStatus: asset.pledgeStatus,
    lifecycleStatus: asset.lifecycleStatus,
    ledgerState: asset.ledgerState,
    ledgerTxId: asset.ledgerTxId ?? null,
    issuerOrOriginatorId: asset.issuerOrOriginatorId,
    obligorId: asset.obligorId,
    currentOwnerId: asset.currentOwnerId ?? null,
    transferRestrictions: asset.transferRestrictions,
    invoiceDetails: asset.invoiceDetails
      ? {
          invoiceNumber: asset.invoiceDetails.invoiceNumber,
          supplierId: asset.invoiceDetails.supplierId,
          buyerId: asset.invoiceDetails.buyerId,
          deliveryReference: asset.invoiceDetails.deliveryReference,
          paymentTerms: asset.invoiceDetails.paymentTerms,
          acknowledgementStatus: asset.invoiceDetails.acknowledgementStatus,
          disputeReason: asset.invoiceDetails.disputeReason ?? null,
          purchaseStatus: asset.invoiceDetails.purchaseStatus,
        }
      : null,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// createInvoiceWithTransaction
// Requirements: 6.1, 6.2, 6.4, 6.5
// ---------------------------------------------------------------------------

/**
 * Opens a Prisma transaction and atomically creates:
 *   - Asset record (assetType INVOICE, lifecycleStatus ACTIVE)
 *   - InvoiceDetail record
 *   - BusinessTransaction record (type INVOICE_CREATION) with cachedResponse
 *   - BusinessTransactionEvent record
 *   - AuditEvent record
 *
 * Returns the serialised InvoiceResponse.
 */
export async function createInvoiceWithTransaction(
  params: CreateInvoiceParams,
): Promise<InvoiceResponse> {
  const { input, user, idempotencyKey } = params;
  const assetId = generateId();
  const bizTxId = generateId();
  const bizTxRef = buildBusinessTransactionRef();

  return prisma.$transaction(async (tx) => {
    // 1. Create the Asset record
    const asset = await tx.asset.create({
      data: {
        assetId,
        assetType: 'INVOICE',
        legalInstrumentType: 'INVOICE',
        faceValue: input.faceValue,
        currency: input.currency,
        issueDate: input.issueDate,
        dueDateOrMaturity: input.dueDateOrMaturity,
        obligorId: input.buyerId, // buyer is obligor for an invoice
        issuerOrOriginatorId: user.organizationId,
        verificationStatus: 'PENDING',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'ACTIVE',
        ledgerState: 'DRAFT',
        ledgerTxId: null,
        currentOwnerId: user.organizationId,
        transferRestrictions: [],
      },
    });

    // 2. Create the InvoiceDetail record
    await tx.invoiceDetail.create({
      data: {
        assetId,
        invoiceNumber: input.invoiceNumber,
        supplierId: input.supplierId,
        buyerId: input.buyerId,
        deliveryReference: input.deliveryReference,
        paymentTerms: input.paymentTerms,
        acknowledgementStatus: 'PENDING',
        purchaseStatus: 'NONE',
      },
    });

    // Fetch the asset with invoiceDetails for the response
    const assetWithDetails = await tx.asset.findUnique({
      where: { assetId },
      include: { invoiceDetails: true },
    });

    const response = buildInvoiceResponse(assetWithDetails!);

    // 3. BusinessTransaction — store cachedResponse for idempotency replay
    const bizTx = await tx.businessTransaction.create({
      data: {
        id: bizTxId,
        type: 'INVOICE_CREATION',
        assetId,
        reference: bizTxRef,
        counterparties: [user.organizationId, input.buyerId],
        idempotencyKey,
        workflowState: 'COMPLETED',
        cachedResponse: response as unknown as Prisma.InputJsonValue,
      },
    });

    // 4. BusinessTransactionEvent (append-only; never updated/deleted)
    await tx.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'INVOICE_CREATED',
        actor: user.id,
        note: `Invoice ${assetId} (${input.invoiceNumber}) created by ${user.email}`,
      },
    });

    // 5. AuditEvent
    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'CREATE_INVOICE',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
      note: `Invoice created: ${assetId}, invoiceNumber: ${input.invoiceNumber}`,
    });

    return response;
  });
}

// ---------------------------------------------------------------------------
// findInvoiceById
// Requirements: 6.1, 7.1, 8.1, 9.1, 10.1, 11.1, 12.1
// ---------------------------------------------------------------------------

/**
 * Returns a single invoice asset with its invoiceDetails.
 * Throws NotFoundError when no asset matches the given assetId or is not an INVOICE.
 */
export async function findInvoiceById(assetId: string): Promise<InvoiceResponse> {
  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { invoiceDetails: true },
  });

  if (!asset || asset.assetType !== 'INVOICE') {
    throw new NotFoundError('Invoice', assetId);
  }

  return buildInvoiceResponse(asset);
}

// ---------------------------------------------------------------------------
// updateAcknowledgement
// Requirements: 7.1, 7.2, 7.3, 7.4
// ---------------------------------------------------------------------------

/**
 * Sets InvoiceDetail.acknowledgementStatus and appends a BusinessTransactionEvent.
 * Called by the service layer within an existing prisma.$transaction — does NOT
 * start a new transaction.
 */
export async function updateAcknowledgement(
  assetId: string,
  status: string,
  tx: TxClient,
): Promise<void> {
  // Update InvoiceDetail acknowledgement status
  await tx.invoiceDetail.update({
    where: { assetId },
    data: { acknowledgementStatus: status },
  });

  // Find the most recent BusinessTransaction for this asset to append an event
  const bizTx = await tx.businessTransaction.findFirst({
    where: { assetId },
    orderBy: { createdAt: 'desc' },
  });

  if (bizTx) {
    await tx.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: status === 'ACKNOWLEDGED' ? 'INVOICE_ACKNOWLEDGED' : `INVOICE_ACKNOWLEDGEMENT_${status}`,
        actor: 'system',
        note: `Invoice ${assetId} acknowledgement status updated to ${status}`,
      },
    });
  }
}

// ---------------------------------------------------------------------------
// updateAcknowledgementWithEvent
// Requirements: 7.1, 7.2, 7.3, 7.4
// ---------------------------------------------------------------------------

/**
 * Sets InvoiceDetail.acknowledgementStatus and appends a BusinessTransactionEvent,
 * also creating a new BusinessTransaction record with the provided idempotency key.
 * Called by the service layer within an existing prisma.$transaction.
 */
export async function updateAcknowledgementWithEvent(
  assetId: string,
  status: string,
  actor: string,
  actorOrgId: string,
  idempotencyKey: string,
  tx: TxClient,
): Promise<void> {
  // Update InvoiceDetail acknowledgement status
  await tx.invoiceDetail.update({
    where: { assetId },
    data: { acknowledgementStatus: status },
  });

  const bizTxRef = buildBusinessTransactionRef();
  const action = status === 'ACKNOWLEDGED' ? 'INVOICE_ACKNOWLEDGED' : `INVOICE_ACKNOWLEDGEMENT_${status}`;

  // Create a new BusinessTransaction for this operation
  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_ACKNOWLEDGEMENT',
      assetId,
      reference: bizTxRef,
      counterparties: [actorOrgId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action,
      actor,
      note: `Invoice ${assetId} acknowledgement status updated to ${status}`,
    },
  });
}

// ---------------------------------------------------------------------------
// updateDispute
// Requirements: 8.1, 8.2, 8.3, 8.4
// ---------------------------------------------------------------------------

/**
 * Sets InvoiceDetail.acknowledgementStatus to DISPUTED, sets disputeReason,
 * sets Asset.verificationStatus to DISPUTED, and appends a BusinessTransactionEvent.
 * Called by the service layer within an existing prisma.$transaction.
 */
export async function updateDispute(
  assetId: string,
  reason: string,
  actor: string,
  actorOrgId: string,
  idempotencyKey: string,
  tx: TxClient,
): Promise<void> {
  // Update InvoiceDetail
  await tx.invoiceDetail.update({
    where: { assetId },
    data: {
      acknowledgementStatus: 'DISPUTED',
      disputeReason: reason,
    },
  });

  // Update Asset verificationStatus
  await tx.asset.update({
    where: { assetId },
    data: { verificationStatus: 'DISPUTED' },
  });

  const bizTxRef = buildBusinessTransactionRef();

  // Create a new BusinessTransaction for this operation
  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_DISPUTE',
      assetId,
      reference: bizTxRef,
      counterparties: [actorOrgId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'INVOICE_DISPUTED',
      actor,
      note: `Invoice ${assetId} disputed. Reason: ${reason}`,
    },
  });
}

// ---------------------------------------------------------------------------
// updateVerification
// Requirements: 9.1, 9.2, 9.3, 9.4
// ---------------------------------------------------------------------------

/**
 * Sets Asset.verificationStatus to the given outcome and appends a
 * BusinessTransactionEvent. Called by the service layer within an existing
 * prisma.$transaction.
 */
export async function updateVerification(
  assetId: string,
  outcome: string,
  reason: string | undefined,
  actor: string,
  actorOrgId: string,
  idempotencyKey: string,
  tx: TxClient,
): Promise<void> {
  // Update Asset verificationStatus
  await tx.asset.update({
    where: { assetId },
    data: { verificationStatus: outcome },
  });

  const bizTxRef = buildBusinessTransactionRef();

  // Create a new BusinessTransaction for this operation
  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_VERIFICATION',
      assetId,
      reference: bizTxRef,
      counterparties: [actorOrgId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: outcome === 'VERIFIED' ? 'INVOICE_VERIFIED' : 'INVOICE_REJECTED',
      actor,
      note: reason
        ? `Invoice ${assetId} verification outcome: ${outcome}. Reason: ${reason}`
        : `Invoice ${assetId} verification outcome: ${outcome}`,
    },
  });
}

// ---------------------------------------------------------------------------
// createPurchaseRequest
// Requirements: 10.1, 10.2, 10.3, 10.4
// ---------------------------------------------------------------------------

/**
 * Creates a BusinessTransaction (type INVOICE_PURCHASE_REQUEST) and sets
 * InvoiceDetail.purchaseStatus to REQUESTED.
 * Called by the service layer within an existing prisma.$transaction.
 */
export async function createPurchaseRequest(
  params: CreatePurchaseRequestParams,
  tx: TxClient,
): Promise<void> {
  const { assetId, user, idempotencyKey, requestedFinancierOrgId } = params;

  // Update purchaseStatus
  await tx.invoiceDetail.update({
    where: { assetId },
    data: { purchaseStatus: 'REQUESTED' },
  });

  const bizTxRef = buildBusinessTransactionRef();
  const counterparties = [user.organizationId];
  if (requestedFinancierOrgId) counterparties.push(requestedFinancierOrgId);

  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_PURCHASE_REQUEST',
      assetId,
      reference: bizTxRef,
      counterparties,
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'PURCHASE_REQUESTED',
      actor: user.id,
      note: requestedFinancierOrgId
        ? `Purchase request for invoice ${assetId} targeting financier ${requestedFinancierOrgId}`
        : `Purchase request for invoice ${assetId}`,
    },
  });

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'REQUEST_PURCHASE',
    resourceType: 'Asset',
    resourceId: assetId,
    outcome: 'SUCCESS',
    note: `Purchase requested for invoice ${assetId}`,
  });
}

// ---------------------------------------------------------------------------
// createOffer
// Requirements: 11.1, 11.2, 11.3, 11.4, 11.5
// ---------------------------------------------------------------------------

/**
 * Creates a BusinessTransaction (type INVOICE_PURCHASE_OFFER) and sets
 * InvoiceDetail.purchaseStatus to OFFERED.
 * Called by the service layer within an existing prisma.$transaction.
 */
export async function createOffer(
  params: CreateOfferParams,
  tx: TxClient,
): Promise<{ businessTransactionId: string }> {
  const { assetId, user, idempotencyKey, amount } = params;

  // Update purchaseStatus
  await tx.invoiceDetail.update({
    where: { assetId },
    data: { purchaseStatus: 'OFFERED' },
  });

  const bizTxRef = buildBusinessTransactionRef();

  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_PURCHASE_OFFER',
      assetId,
      reference: bizTxRef,
      amount,
      counterparties: [user.organizationId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'OFFER_MADE',
      actor: user.id,
      note: `Offer of ${amount} made by ${user.organizationId} for invoice ${assetId}`,
    },
  });

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'MAKE_OFFER',
    resourceType: 'Asset',
    resourceId: assetId,
    outcome: 'SUCCESS',
    note: `Offer made for invoice ${assetId}, amount: ${amount}`,
  });

  return { businessTransactionId: bizTx.id };
}

// ---------------------------------------------------------------------------
// findPendingOffer
// Requirements: 11.1, 12.1
// ---------------------------------------------------------------------------

/**
 * Finds the most recent INVOICE_PURCHASE_OFFER BusinessTransaction for the asset.
 * Returns null when no offer exists.
 */
export async function findPendingOffer(
  assetId: string,
): Promise<{ id: string; amount: Prisma.Decimal | null; counterparties: string[] } | null> {
  return prisma.businessTransaction.findFirst({
    where: {
      assetId,
      type: 'INVOICE_PURCHASE_OFFER',
    },
    select: {
      id: true,
      amount: true,
      counterparties: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

// ---------------------------------------------------------------------------
// acceptOffer
// Requirements: 12.1, 12.2, 12.3, 12.4, 12.5
// ---------------------------------------------------------------------------

/**
 * Accepts an outstanding offer:
 *   - Sets InvoiceDetail.purchaseStatus to FINANCED
 *   - Sets Asset.lifecycleStatus to SETTLED
 *   - Sets Asset.currentOwnerId to the financier org
 *   - Creates a INVOICE_PURCHASE BusinessTransaction and events
 *   - Creates an AuditEvent
 *
 * Called by the service layer within an existing prisma.$transaction.
 * The settlement (SettlementWorkflow creation + ownership transfer) is
 * handled by settlementService — this function only records the business
 * transaction trail.
 */
export async function acceptOffer(
  params: AcceptOfferParams,
  tx: TxClient,
): Promise<InvoiceResponse> {
  const { assetId, user, idempotencyKey, financierOrgId } = params;

  // Update InvoiceDetail purchaseStatus
  await tx.invoiceDetail.update({
    where: { assetId },
    data: { purchaseStatus: 'FINANCED' },
  });

  // Update Asset lifecycleStatus and currentOwnerId
  await tx.asset.update({
    where: { assetId },
    data: {
      lifecycleStatus: 'SETTLED',
      currentOwnerId: financierOrgId,
    },
  });

  const bizTxRef = buildBusinessTransactionRef();

  const bizTx = await tx.businessTransaction.create({
    data: {
      type: 'INVOICE_PURCHASE',
      assetId,
      reference: bizTxRef,
      counterparties: [user.organizationId, financierOrgId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'OFFER_ACCEPTED',
      actor: user.id,
      note: `Offer accepted for invoice ${assetId}. Ownership transferred to ${financierOrgId}`,
    },
  });

  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'ACCEPT_OFFER',
    resourceType: 'Asset',
    resourceId: assetId,
    outcome: 'SUCCESS',
    note: `Invoice ${assetId} offer accepted. New owner: ${financierOrgId}`,
  });

  // Fetch and return the updated invoice
  const updatedAsset = await tx.asset.findUnique({
    where: { assetId },
    include: { invoiceDetails: true },
  });

  return buildInvoiceResponse(updatedAsset!);
}

// ---------------------------------------------------------------------------
// findBusinessTransactionByKey
// Requirements: 21.1, 21.3
// ---------------------------------------------------------------------------

/**
 * Looks up a BusinessTransaction by its idempotency key.
 * Returns the full record (including cachedResponse) or null when not found.
 */
export async function findBusinessTransactionByKey(
  idempotencyKey: string,
): Promise<{ id: string; cachedResponse: Prisma.JsonValue | null } | null> {
  return prisma.businessTransaction.findUnique({
    where: { idempotencyKey },
    select: { id: true, cachedResponse: true },
  });
}
