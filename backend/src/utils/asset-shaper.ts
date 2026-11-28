/**
 * asset-shaper.ts
 *
 * Converts the flat Prisma Asset + related records into the nested shape
 * that the frontend's Asset type expects. This keeps the DB schema clean
 * while giving the UI what it needs without a separate BFF layer.
 */

import prisma from '../config/prisma';
import { Prisma } from '@prisma/client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FrontendAsset {
  assetId: string;
  assetType: string;
  legalInstrumentType: string;
  title: string;
  issuerOrOriginator: { id: string; name: string };
  obligor: { id: string; name: string };
  currentOwner: { id: string; name: string } | null;
  faceValue: number;
  currency: string;
  issueDate: string;
  dueDateOrMaturity: string;
  verificationStatus: string;
  pledgeStatus: string;
  lifecycleStatus: string;
  transferRestrictions: string[];
  documents: FrontendDocument[];
  ledger: { state: string; transactionId: string | null };
  createdAt: string;
  updatedAt: string;
  invoice?: FrontendInvoice;
  bond?: FrontendBond;
}

export interface FrontendDocument {
  id: string;
  name: string;
  hash: string;
  uploadedAt: string;
  uploader: string;
}

export interface FrontendInvoice {
  invoiceNumber: string;
  supplier: string;
  buyer: string;
  deliveryReference: string;
  goodsDescription: string;
  paymentTerms: number;
  acknowledgementStatus: string;
  disputeReason?: string;
  purchaseStatus: string;
}

export interface FrontendBond {
  issuer: string;
  projectReference: string;
  totalUnits: number;
  unitValue: number;
  couponRate: number;
  couponFrequency: string;
  maturityDate: string;
  unitsIssued: number;
  unitsAvailable: number;
  distributionStatus: number;
}

// ---------------------------------------------------------------------------
// Org name cache (per request, cheap since orgs are few)
// ---------------------------------------------------------------------------

const orgCache = new Map<string, string>();

async function orgName(id: string): Promise<string> {
  if (orgCache.has(id)) return orgCache.get(id)!;
  const org = await prisma.organization.findUnique({ where: { id }, select: { name: true } });
  const name = org?.name ?? id;
  orgCache.set(id, name);
  return name;
}

function buildTitle(
  assetType: string,
  assetId: string,
  issuerName: string,
  obligorName: string,
): string {
  if (assetType === 'INVOICE') {
    return `${issuerName} — ${obligorName} | Invoice ${assetId}`;
  }
  return `${issuerName} Bond ${assetId}`;
}

// ---------------------------------------------------------------------------
// Full asset shape builder (for GET /assets and GET /assets/:id)
// ---------------------------------------------------------------------------

type PrismaAssetFull = Prisma.AssetGetPayload<{
  include: {
    invoiceDetails: true;
    bondDetails: { include: { holdings: true } };
    documents: true;
  };
}>;

export async function shapeAsset(asset: PrismaAssetFull): Promise<FrontendAsset> {
  const [issuerName, obligorName, ownerName] = await Promise.all([
    orgName(asset.issuerOrOriginatorId),
    orgName(asset.obligorId),
    asset.currentOwnerId ? orgName(asset.currentOwnerId) : Promise.resolve(null),
  ]);

  const title = buildTitle(asset.assetType, asset.assetId, issuerName, obligorName);

  const documents: FrontendDocument[] = asset.documents.map((d) => ({
    id: d.id,
    name: d.name,
    hash: d.hash,
    uploadedAt: d.uploadedAt.toISOString(),
    uploader: d.uploader,
  }));

  const result: FrontendAsset = {
    assetId: asset.assetId,
    assetType: asset.assetType,
    legalInstrumentType: asset.legalInstrumentType,
    title,
    issuerOrOriginator: { id: asset.issuerOrOriginatorId, name: issuerName },
    obligor: { id: asset.obligorId, name: obligorName },
    currentOwner: asset.currentOwnerId
      ? { id: asset.currentOwnerId, name: ownerName! }
      : null,
    faceValue: Number(asset.faceValue),
    currency: asset.currency,
    issueDate: asset.issueDate.toISOString(),
    dueDateOrMaturity: asset.dueDateOrMaturity.toISOString(),
    verificationStatus: asset.verificationStatus,
    pledgeStatus: asset.pledgeStatus,
    lifecycleStatus: asset.lifecycleStatus,
    transferRestrictions: asset.transferRestrictions,
    documents,
    ledger: {
      state: asset.ledgerState,
      transactionId: asset.ledgerTxId ?? null,
    },
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };

  // ── Invoice details ───────────────────────────────────────────────────────
  if (asset.invoiceDetails) {
    const d = asset.invoiceDetails;
    // supplierId and buyerId are org IDs in the DB
    const [supplierName, buyerName] = await Promise.all([
      orgName(d.supplierId),
      orgName(d.buyerId),
    ]);
    result.invoice = {
      invoiceNumber: d.invoiceNumber,
      supplier: supplierName,
      buyer: buyerName,
      deliveryReference: d.deliveryReference,
      goodsDescription: 'Automotive components and assemblies',
      paymentTerms: d.paymentTerms,
      acknowledgementStatus: d.acknowledgementStatus,
      disputeReason: d.disputeReason ?? undefined,
      purchaseStatus: d.purchaseStatus,
    };
    // Use the business-facing invoice number, never the internal UUID, in UI titles.
    result.title = `${issuerName} — ${obligorName} | Invoice ${d.invoiceNumber}`;
  }

  // ── Bond details ──────────────────────────────────────────────────────────
  if (asset.bondDetails) {
    const b = asset.bondDetails;
    const issuerOrgName = await orgName(b.issuerId);
    const unitsAvailable = b.totalUnits - b.unitsIssued;
    const distributionPct = b.totalUnits > 0
      ? (b.unitsIssued / b.totalUnits) * 100
      : 0;
    result.bond = {
      issuer: issuerOrgName,
      projectReference: b.projectReference,
      totalUnits: b.totalUnits,
      unitValue: Number(b.unitValue),
      couponRate: Number(b.couponRate),
      couponFrequency: b.couponFrequency,
      maturityDate: b.maturityDate.toISOString(),
      unitsIssued: b.unitsIssued,
      unitsAvailable,
      distributionStatus: distributionPct,
    };
  }

  return result;
}

export async function shapeAssets(assets: PrismaAssetFull[]): Promise<FrontendAsset[]> {
  return Promise.all(assets.map(shapeAsset));
}
