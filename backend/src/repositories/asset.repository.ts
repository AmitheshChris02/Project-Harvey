import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { createAuditEvent } from '../utils/audit';
import { generateId } from '../utils';
import { buildBusinessTransactionRef } from '../utils/idempotency';
import type { CreateAssetInput, ListAssetsQuery, UploadDocumentInput } from '../validators/asset.validator';
import type { AuthenticatedUser } from '../types';

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface AssetResponse {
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
  invoiceDetails: object | null;
  bondDetails: object | null;
  documents: DocumentResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentResponse {
  id: string;
  assetId: string;
  name: string;
  hash: string;
  storageKey: string;
  uploader: string;
  uploadedAt: string;
}

export interface AssetHistoryEntry {
  type: 'transaction_event' | 'audit_event';
  id: string;
  action: string;
  actor: string;
  note: string | null;
  at: string;
}

export interface AssetListResult {
  items: AssetResponse[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Params for repository functions
// ---------------------------------------------------------------------------

export interface CreateAssetParams {
  input: CreateAssetInput;
  user: AuthenticatedUser;
  idempotencyKey: string;
}

export interface CreateDocumentParams {
  input: UploadDocumentInput;
  user: AuthenticatedUser;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildAssetResponse(
  asset: Prisma.AssetGetPayload<{
    include: { invoiceDetails: true; bondDetails: true; documents: true };
  }>,
): AssetResponse {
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
    invoiceDetails: asset.invoiceDetails ?? null,
    bondDetails: asset.bondDetails ?? null,
    documents: asset.documents.map((d) => ({
      id: d.id,
      assetId: d.assetId,
      name: d.name,
      hash: d.hash,
      storageKey: d.storageKey,
      uploader: d.uploader,
      uploadedAt: d.uploadedAt.toISOString(),
    })),
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// createAssetWithTransaction
// Requirements: 1.1, 1.2, 1.4, 1.6
// ---------------------------------------------------------------------------

/**
 * Opens a Prisma transaction and atomically creates:
 *   - Asset record
 *   - BusinessTransaction record (type ASSET_CREATION) with cachedResponse
 *   - BusinessTransactionEvent record
 *   - AuditEvent record
 *
 * Returns the serialised AssetResponse.
 */
export async function createAssetWithTransaction(
  params: CreateAssetParams,
): Promise<AssetResponse> {
  const { input, user, idempotencyKey } = params;
  const assetId = generateId();
  const bizTxId = generateId();
  const bizTxRef = buildBusinessTransactionRef();

  return prisma.$transaction(async (tx) => {
    // 1. Create the Asset record
    const asset = await tx.asset.create({
      data: {
        assetId,
        assetType: input.assetType,
        legalInstrumentType: input.legalInstrumentType,
        faceValue: input.faceValue,
        currency: input.currency,
        issueDate: input.issueDate,
        dueDateOrMaturity: input.dueDateOrMaturity,
        obligorId: input.obligorId,
        issuerOrOriginatorId: user.organizationId,
        // system-set defaults — do not accept from caller
        verificationStatus: 'PENDING',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'DRAFT',
        ledgerState: 'DRAFT',
        ledgerTxId: null,
        currentOwnerId: user.organizationId,
        transferRestrictions: [],
      },
      include: { invoiceDetails: true, bondDetails: true, documents: true },
    });

    const response = buildAssetResponse(asset);

    // 2. BusinessTransaction — store cachedResponse for idempotency replay
    const bizTx = await tx.businessTransaction.create({
      data: {
        id: bizTxId,
        type: 'ASSET_CREATION',
        assetId,
        reference: bizTxRef,
        counterparties: [user.organizationId],
        idempotencyKey,
        workflowState: 'COMPLETED',
        cachedResponse: response as unknown as Prisma.InputJsonValue,
      },
    });

    // 3. BusinessTransactionEvent (append-only; never updated/deleted)
    await tx.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'ASSET_CREATED',
        actor: user.id,
        note: `Asset ${assetId} of type ${input.assetType} created by ${user.email}`,
      },
    });

    // 4. AuditEvent
    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'CREATE_ASSET',
      resourceType: 'Asset',
      resourceId: assetId,
      outcome: 'SUCCESS',
      note: `Asset created: ${assetId}`,
    });

    return response;
  });
}

// ---------------------------------------------------------------------------
// findAssets
// Requirements: 2.1, 2.2
// ---------------------------------------------------------------------------

/**
 * Returns a paginated, filtered list of assets plus a total count.
 */
export async function findAssets(
  filters: Partial<ListAssetsQuery>,
  pagination: { limit: number; offset: number },
): Promise<AssetListResult> {
  const where: Prisma.AssetWhereInput = {};

  if (filters.assetType) where.assetType = filters.assetType;
  if (filters.verificationStatus) where.verificationStatus = filters.verificationStatus;
  if (filters.lifecycleStatus) where.lifecycleStatus = filters.lifecycleStatus;
  if (filters.pledgeStatus) where.pledgeStatus = filters.pledgeStatus;
  if (filters.issuerOrOriginatorId) where.issuerOrOriginatorId = filters.issuerOrOriginatorId;

  const [assets, total] = await prisma.$transaction([
    prisma.asset.findMany({
      where,
      include: { invoiceDetails: true, bondDetails: true, documents: true },
      orderBy: { createdAt: 'desc' },
      take: pagination.limit,
      skip: pagination.offset,
    }),
    prisma.asset.count({ where }),
  ]);

  return {
    items: assets.map(buildAssetResponse),
    total,
    limit: pagination.limit,
    offset: pagination.offset,
  };
}

// ---------------------------------------------------------------------------
// findAssetById
// Requirements: 3.1, 3.2
// ---------------------------------------------------------------------------

/**
 * Returns a single asset with its invoiceDetails, bondDetails, and documents.
 * Throws NotFoundError when no asset matches the given assetId.
 */
export async function findAssetById(assetId: string): Promise<AssetResponse> {
  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { invoiceDetails: true, bondDetails: true, documents: true },
  });

  if (!asset) {
    throw new NotFoundError('Asset', assetId);
  }

  return buildAssetResponse(asset);
}

// ---------------------------------------------------------------------------
// findAssetHistory
// Requirements: 4.1
// ---------------------------------------------------------------------------

/**
 * Returns the full audit trail for an asset as a chronological list of
 * BusinessTransactionEvent and AuditEvent entries ordered by timestamp ascending.
 *
 * Throws NotFoundError when the asset does not exist.
 */
export async function findAssetHistory(assetId: string): Promise<AssetHistoryEntry[]> {
  // Verify the asset exists first
  const exists = await prisma.asset.findUnique({ where: { assetId }, select: { assetId: true } });
  if (!exists) {
    throw new NotFoundError('Asset', assetId);
  }

  // Fetch all BusinessTransactions for this asset, with their events
  const bizTxs = await prisma.businessTransaction.findMany({
    where: { assetId },
    include: {
      events: { orderBy: { at: 'asc' } },
    },
    orderBy: { createdAt: 'asc' },
  });

  // Fetch all AuditEvents for this asset
  const auditEvents = await prisma.auditEvent.findMany({
    where: { resourceType: 'Asset', resourceId: assetId },
    orderBy: { at: 'asc' },
  });

  // Flatten BusinessTransactionEvents
  const txEntries: AssetHistoryEntry[] = bizTxs.flatMap((bTx) =>
    bTx.events.map((ev) => ({
      type: 'transaction_event' as const,
      id: ev.id,
      action: ev.action,
      actor: ev.actor,
      note: ev.note ?? null,
      at: ev.at.toISOString(),
    })),
  );

  // Map AuditEvents
  const auditEntries: AssetHistoryEntry[] = auditEvents.map((ev) => ({
    type: 'audit_event' as const,
    id: ev.id,
    action: ev.action,
    actor: ev.actor,
    note: ev.note ?? null,
    at: ev.at.toISOString(),
  }));

  // Merge and sort chronologically
  const all = [...txEntries, ...auditEntries];
  all.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  return all;
}

// ---------------------------------------------------------------------------
// createDocumentWithAudit
// Requirements: 5.1, 5.3
// ---------------------------------------------------------------------------

/**
 * Atomically creates an AssetDocument and writes an AuditEvent.
 * Does not check for idempotency — the caller (service layer) handles that.
 */
export async function createDocumentWithAudit(
  params: CreateDocumentParams,
): Promise<DocumentResponse> {
  const { input, user } = params;

  return prisma.$transaction(async (tx) => {
    const doc = await tx.assetDocument.create({
      data: {
        assetId: input.assetId,
        name: input.name,
        hash: input.hash,
        storageKey: input.storageKey,
        uploader: user.id,
      },
    });

    await createAuditEvent(tx, {
      actor: user.id,
      organizationId: user.organizationId,
      action: 'UPLOAD_DOCUMENT',
      resourceType: 'Asset',
      resourceId: input.assetId,
      outcome: 'SUCCESS',
      note: `Document "${input.name}" uploaded for asset ${input.assetId}`,
    });

    return {
      id: doc.id,
      assetId: doc.assetId,
      name: doc.name,
      hash: doc.hash,
      storageKey: doc.storageKey,
      uploader: doc.uploader,
      uploadedAt: doc.uploadedAt.toISOString(),
    };
  });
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
