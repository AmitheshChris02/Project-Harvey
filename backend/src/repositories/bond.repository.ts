import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { NotFoundError, ConflictError } from '../utils/errors';
import { createAuditEvent } from '../utils/audit';
import { generateId } from '../utils';
import { buildBusinessTransactionRef } from '../utils/idempotency';
import type { AuthenticatedUser } from '../types';

// ---------------------------------------------------------------------------
// The transaction client type Prisma passes into $transaction callbacks
// ---------------------------------------------------------------------------

type PrismaTransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface BondResponse {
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
  bondDetails: BondDetailResponse | null;
  createdAt: string;
  updatedAt: string;
}

export interface BondDetailResponse {
  assetId: string;
  issuerId: string;
  projectReference: string;
  totalUnits: number;
  unitValue: string;
  couponRate: string;
  couponFrequency: string;
  maturityDate: string;
  distributionStatus: string;
  unitsIssued: number;
}

export interface BondHoldingResponse {
  id: string;
  assetId: string;
  holderId: string;
  units: number;
  acquiredAt: string;
  updatedAt: string;
}

export interface BondHoldingsResult {
  assetId: string;
  totalUnits: number;
  unitsIssued: number;
  availableUnits: number;
  holdings: BondHoldingResponse[];
}

// ---------------------------------------------------------------------------
// Params for repository functions
// ---------------------------------------------------------------------------

export interface CreateBondInput {
  projectReference: string;
  totalUnits: number;
  unitValue: number | string;
  couponRate: number | string;
  couponFrequency: string;
  maturityDate: Date | string;
  faceValue: number | string;
  currency: string;
  issueDate: Date | string;
  obligorId: string;
}

export interface CreateBondParams {
  input: CreateBondInput;
  user: AuthenticatedUser;
  idempotencyKey: string;
}

export interface IssueBondParams {
  assetId: string;
  user: AuthenticatedUser;
  idempotencyKey: string;
}

export interface BuyUnitsParams {
  assetId: string;
  units: number;
  buyer: AuthenticatedUser;
  idempotencyKey: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type AssetWithBond = Prisma.AssetGetPayload<{ include: { bondDetails: { include: { holdings: true } } } }>;

function buildBondDetailResponse(detail: Prisma.BondDetailGetPayload<Record<string, never>>): BondDetailResponse {
  return {
    assetId: detail.assetId,
    issuerId: detail.issuerId,
    projectReference: detail.projectReference,
    totalUnits: detail.totalUnits,
    unitValue: detail.unitValue.toString(),
    couponRate: detail.couponRate.toString(),
    couponFrequency: detail.couponFrequency,
    maturityDate: detail.maturityDate.toISOString(),
    distributionStatus: detail.distributionStatus,
    unitsIssued: detail.unitsIssued,
  };
}

function buildBondResponse(asset: AssetWithBond): BondResponse {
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
    bondDetails: asset.bondDetails ? buildBondDetailResponse(asset.bondDetails) : null,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// createBondWithTransaction
// Requirements: 13.1, 13.2, 13.4
// ---------------------------------------------------------------------------

/**
 * Opens a Prisma transaction and atomically creates:
 *   - Asset record (assetType MUNICIPAL_BOND, lifecycleStatus DRAFT)
 *   - BondDetail record
 *   - BusinessTransaction record (type BOND_CREATION) with cachedResponse
 *   - BusinessTransactionEvent record
 *   - AuditEvent record
 *
 * Returns the serialised BondResponse.
 */
export async function createBondWithTransaction(params: CreateBondParams): Promise<BondResponse> {
  const { input, user, idempotencyKey } = params;
  const assetId = generateId();
  const bizTxId = generateId();
  const bizTxRef = buildBusinessTransactionRef();

  return prisma.$transaction(async (tx) => {
    // 1. Create the Asset record
    const asset = await tx.asset.create({
      data: {
        assetId,
        assetType: 'MUNICIPAL_BOND',
        legalInstrumentType: 'MUNICIPAL_BOND',
        faceValue: input.faceValue,
        currency: input.currency,
        issueDate: new Date(input.issueDate),
        dueDateOrMaturity: new Date(input.maturityDate),
        obligorId: input.obligorId,
        issuerOrOriginatorId: user.organizationId,
        verificationStatus: 'PENDING',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'DRAFT',
        ledgerState: 'DRAFT',
        ledgerTxId: null,
        currentOwnerId: user.organizationId,
        transferRestrictions: [],
      },
      include: { bondDetails: { include: { holdings: true } } },
    });

    // 2. Create BondDetail record
    await tx.bondDetail.create({
      data: {
        assetId,
        issuerId: user.organizationId,
        projectReference: input.projectReference,
        totalUnits: input.totalUnits,
        unitValue: input.unitValue,
        couponRate: input.couponRate,
        couponFrequency: input.couponFrequency,
        maturityDate: new Date(input.maturityDate),
        distributionStatus: 'PENDING',
        unitsIssued: 0,
      },
    });

    // Reload asset with bondDetails included
    const assetWithBond = await tx.asset.findUnique({
      where: { assetId },
      include: { bondDetails: { include: { holdings: true } } },
    });

    if (!assetWithBond) {
      throw new Error(`Asset ${assetId} not found after creation`);
    }

    const response = buildBondResponse(assetWithBond);

    // 3. BusinessTransaction — store cachedResponse for idempotency replay
    const bizTx = await tx.businessTransaction.create({
      data: {
        id: bizTxId,
        type: 'BOND_CREATION',
        assetId,
        reference: bizTxRef,
        counterparties: [user.organizationId],
        idempotencyKey,
        workflowState: 'COMPLETED',
        cachedResponse: response as unknown as Prisma.InputJsonValue,
      },
    });

    // 4. BusinessTransactionEvent (append-only; never updated/deleted)
    await tx.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'BOND_CREATED',
        actor: user.id,
        note: `Bond ${assetId} (project: ${input.projectReference}) created by ${user.email}`,
      },
    });

    // 5. AuditEvent
    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'CREATE_BOND',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
      note: `Bond created: ${assetId}`,
    });

    return response;
  });
}

// ---------------------------------------------------------------------------
// findBondById
// Requirements: 14.1, 15.1
// ---------------------------------------------------------------------------

/**
 * Returns a single bond asset with its bondDetails.
 * Throws NotFoundError when no asset matches the given assetId or the asset
 * is not a MUNICIPAL_BOND.
 */
export async function findBondById(assetId: string): Promise<BondResponse> {
  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { bondDetails: { include: { holdings: true } } },
  });

  if (!asset || asset.assetType !== 'MUNICIPAL_BOND') {
    throw new NotFoundError('Bond', assetId);
  }

  return buildBondResponse(asset);
}

// ---------------------------------------------------------------------------
// issueBond
// Requirements: 14.1, 14.2, 14.3
// ---------------------------------------------------------------------------

/**
 * Called from an existing prisma.$transaction (tx is provided by the caller).
 * Sets distributionStatus to DISTRIBUTING and lifecycleStatus to ACTIVE,
 * creates a BOND_ISSUANCE BusinessTransaction and event, and writes an AuditEvent.
 *
 * Does NOT open its own transaction — participates in the caller's transaction.
 */
export async function issueBond(
  assetId: string,
  user: AuthenticatedUser,
  idempotencyKey: string,
  tx: PrismaTransactionClient,
): Promise<BondResponse> {
  const bizTxId = generateId();
  const bizTxRef = buildBusinessTransactionRef();

  // Update lifecycleStatus and distributionStatus
  await tx.asset.update({
    where: { assetId },
    data: { lifecycleStatus: 'ACTIVE' },
  });

  await tx.bondDetail.update({
    where: { assetId },
    data: { distributionStatus: 'DISTRIBUTING' },
  });

  // Create BOND_ISSUANCE BusinessTransaction
  const bizTx = await tx.businessTransaction.create({
    data: {
      id: bizTxId,
      type: 'BOND_ISSUANCE',
      assetId,
      reference: bizTxRef,
      counterparties: [user.organizationId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  // BusinessTransactionEvent
  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'BOND_ISSUED',
      actor: user.id,
      note: `Bond ${assetId} issued and set to DISTRIBUTING by ${user.email}`,
    },
  });

  // AuditEvent
  await createAuditEvent(tx, {
    actor: user.id,
    organizationId: user.organizationId,
    action: 'ISSUE_BOND',
    resourceType: 'Asset',
    resourceId: assetId,
    outcome: 'SUCCESS',
    note: `Bond issued: ${assetId}`,
  });

  // Return the updated bond state
  const updated = await tx.asset.findUnique({
    where: { assetId },
    include: { bondDetails: { include: { holdings: true } } },
  });

  if (!updated) {
    throw new NotFoundError('Bond', assetId);
  }

  return buildBondResponse(updated);
}

// ---------------------------------------------------------------------------
// findBondHoldings
// Requirements: 15.1, 15.2
// ---------------------------------------------------------------------------

/**
 * Returns all BondHolding records for the given assetId along with totals
 * derived from BondDetail (totalUnits, unitsIssued, availableUnits).
 *
 * Throws NotFoundError when the bond does not exist.
 */
export async function findBondHoldings(assetId: string): Promise<BondHoldingsResult> {
  const bondDetail = await prisma.bondDetail.findUnique({
    where: { assetId },
    include: { holdings: { orderBy: { acquiredAt: 'asc' } } },
  });

  if (!bondDetail) {
    throw new NotFoundError('Bond', assetId);
  }

  const holdings: BondHoldingResponse[] = bondDetail.holdings.map((h) => ({
    id: h.id,
    assetId: h.assetId,
    holderId: h.holderId,
    units: h.units,
    acquiredAt: h.acquiredAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
  }));

  return {
    assetId,
    totalUnits: bondDetail.totalUnits,
    unitsIssued: bondDetail.unitsIssued,
    availableUnits: bondDetail.totalUnits - bondDetail.unitsIssued,
    holdings,
  };
}

// ---------------------------------------------------------------------------
// buyUnits
// Requirements: 16.1–16.8
// ---------------------------------------------------------------------------

/**
 * Called from an existing prisma.$transaction (tx is provided by the caller).
 *
 * Atomically:
 *   1. Validates that unitsIssued + units <= totalUnits (throws ConflictError otherwise).
 *   2. Upserts BondHolding for the buyer (creates or increments units).
 *   3. Increments BondDetail.unitsIssued.
 *   4. Sets distributionStatus to FULLY_SUBSCRIBED when unitsIssued === totalUnits.
 *   5. Creates a BOND_PURCHASE BusinessTransaction and event.
 *   6. Creates a completed SettlementWorkflow.
 *   7. Writes an AuditEvent.
 *
 * Does NOT open its own transaction — participates in the caller's transaction.
 */
export async function buyUnits(
  params: BuyUnitsParams,
  tx: PrismaTransactionClient,
): Promise<BondHoldingsResult> {
  const { assetId, units, buyer, idempotencyKey } = params;
  const bizTxId = generateId();
  const bizTxRef = buildBusinessTransactionRef();

  // 1. Fetch current bond state inside the transaction for consistency
  const bondDetail = await tx.bondDetail.findUnique({
    where: { assetId },
    include: { holdings: true },
  });

  if (!bondDetail) {
    throw new NotFoundError('Bond', assetId);
  }

  // 2. Supply invariant check (Requirement 16.4, 16.6, 16.7)
  const newUnitsIssued = bondDetail.unitsIssued + units;
  if (newUnitsIssued > bondDetail.totalUnits) {
    throw new ConflictError(
      `Insufficient units available. Requested: ${units}, Available: ${bondDetail.totalUnits - bondDetail.unitsIssued}`,
    );
  }

  // 3. Upsert BondHolding for buyer (create or increment)
  const existingHolding = bondDetail.holdings.find((h) => h.holderId === buyer.organizationId);

  if (existingHolding) {
    await tx.bondHolding.update({
      where: { id: existingHolding.id },
      data: { units: { increment: units } },
    });
  } else {
    await tx.bondHolding.create({
      data: {
        assetId,
        holderId: buyer.organizationId,
        units,
      },
    });
  }

  // 4. Increment unitsIssued; set FULLY_SUBSCRIBED if all units are sold
  const newDistributionStatus =
    newUnitsIssued === bondDetail.totalUnits ? 'FULLY_SUBSCRIBED' : bondDetail.distributionStatus;

  await tx.bondDetail.update({
    where: { assetId },
    data: {
      unitsIssued: newUnitsIssued,
      distributionStatus: newDistributionStatus,
    },
  });

  // 5. Fetch the asset to get faceValue/currency for SettlementWorkflow amount
  const asset = await tx.asset.findUnique({
    where: { assetId },
    select: { issuerOrOriginatorId: true, faceValue: true, currency: true },
  });

  if (!asset) {
    throw new NotFoundError('Asset', assetId);
  }

  // 6. Create BOND_PURCHASE BusinessTransaction
  const purchaseAmount = Number(bondDetail.unitValue) * units;

  const bizTx = await tx.businessTransaction.create({
    data: {
      id: bizTxId,
      type: 'BOND_PURCHASE',
      assetId,
      reference: bizTxRef,
      amount: purchaseAmount,
      currency: 'INR',
      counterparties: [asset.issuerOrOriginatorId, buyer.organizationId],
      idempotencyKey,
      workflowState: 'COMPLETED',
    },
  });

  // 7. BusinessTransactionEvent
  await tx.businessTransactionEvent.create({
    data: {
      businessTransactionId: bizTx.id,
      action: 'BOND_UNITS_PURCHASED',
      actor: buyer.id,
      note: `${units} unit(s) of bond ${assetId} purchased by ${buyer.email}`,
      amount: purchaseAmount,
      currency: 'INR',
    },
  });

  // 8. SettlementWorkflow — completed immediately (Simulated_Settlement)
  const settlementExpiresAt = new Date(Date.now() + 1000); // effectively immediate
  await tx.settlementWorkflow.create({
    data: {
      assetId,
      buyerId: buyer.organizationId,
      sellerId: asset.issuerOrOriginatorId,
      amount: purchaseAmount,
      currency: 'INR',
      state: 'COMPLETED',
      expiresAt: settlementExpiresAt,
      completedAt: new Date(),
    },
  });

  // 9. AuditEvent
  await createAuditEvent(tx, {
    actor: buyer.id,
    organizationId: buyer.organizationId,
    action: 'BUY_BOND_UNITS',
    resourceType: 'Asset',
    resourceId: assetId,
    outcome: 'SUCCESS',
    note: `${units} unit(s) purchased for bond ${assetId}`,
  });

  // 10. Return updated holdings
  const updatedDetail = await tx.bondDetail.findUnique({
    where: { assetId },
    include: { holdings: { orderBy: { acquiredAt: 'asc' } } },
  });

  if (!updatedDetail) {
    throw new NotFoundError('Bond', assetId);
  }

  const holdings: BondHoldingResponse[] = updatedDetail.holdings.map((h) => ({
    id: h.id,
    assetId: h.assetId,
    holderId: h.holderId,
    units: h.units,
    acquiredAt: h.acquiredAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
  }));

  return {
    assetId,
    totalUnits: updatedDetail.totalUnits,
    unitsIssued: updatedDetail.unitsIssued,
    availableUnits: updatedDetail.totalUnits - updatedDetail.unitsIssued,
    holdings,
  };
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
