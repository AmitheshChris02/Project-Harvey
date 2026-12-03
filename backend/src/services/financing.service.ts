// Post-valuation financing: one mandate per asset, on one of five routes.
//   PUBLIC            -> listed to every investor on the public marketplace.
//   CUSTODIAN         -> listed, but only Citi (the custodian) may buy.
//   DIRECT            -> listed, but only the one named financial institution may buy.
//   ALL_INSTITUTIONS  -> listed, but only admitted financial institutions may buy.
//   ALL               -> every channel at once: public investors on the marketplace, the
//                        custodian and every admitted institution in their own "Direct Offers"
//                        inbox — all drawing from the one shared pool of units.
// Every route opens the SAME kind of ledger offering (chaincode mode "PUBLIC" — the only mode
// that supports a per-unit price and partial fills; the chaincode's "SINGLE" mode is strictly
// whole-position and price-less, so it cannot do what any of this needs). The routes differ only
// in who is allowed to buy from the resulting listing — enforced here, before any ledger call —
// and in which inbox(es) it's surfaced in. Multiple buyers can each take a portion; whatever's
// left stays purchasable by anyone still eligible, exactly like the existing public marketplace
// already works for investors.
import { randomUUID } from 'node:crypto';
import { Prisma, type Asset, type FinancingRequest, type MarketplaceListing } from '@prisma/client';
import prisma from '../config/prisma';
import { assetTypeLabel } from '../config/rail';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { CloseOfferingSpec, OpenOfferingSpec, PurchaseInstructionSpec, ResaleListingSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';
import { executeAssetAction, type ActionResponse } from './asset-action.service';
import { evaluate } from './ledger-call.service';
import { participantKeyId, signAsParticipant } from './participant-signer.service';
import { queueSettlement } from './settlement.service';
import { originatorScope, SubmissionError } from './submission.service';

export const PUBLIC_PURCHASE_DOMAIN = 'harvey.public-purchase.v1';
const MARKETABLE = ['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING'];
const PURCHASE_TTL_MS = Number(process.env.PURCHASE_TTL_SECONDS ?? 900) * 1000;
const rfc3339 = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const wholeSeconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000);

export type Route = 'PUBLIC' | 'DIRECT' | 'ALL_INSTITUTIONS' | 'CUSTODIAN' | 'ALL';
export type Eligibility = 'PUBLIC' | 'SPECIFIC' | 'INSTITUTION' | 'CUSTODIAN' | 'ALL';
const ELIGIBILITY_BY_ROUTE: Record<Route, Eligibility> = {
  PUBLIC: 'PUBLIC', DIRECT: 'SPECIFIC', ALL_INSTITUTIONS: 'INSTITUTION', CUSTODIAN: 'CUSTODIAN', ALL: 'ALL',
};
const CUSTODIAN_PARTICIPANT_ID = 'citi';

export type RequestInput = {
  route: Route; expiresAt: string; expectedLedgerVersion: string;
  totalUnits?: string; offeredUnits?: string; institutionId?: string;
};

async function participantOf(user: AuthenticatedUser) {
  const channelId = process.env.DRUNIX_CHANNEL ?? 'harvey';
  const participants = await prisma.ledgerParticipant.findMany({
    where: { channelId, organizationId: user.organizationId, admitted: true },
    take: 2,
  });
  if (participants.length === 1) {
    return participants[0];
  }
  // For individual investors or users whose organization isn't mapped to a ledger participant yet,
  // fallback to a pseudo participant representation based on user id / org id.
  const participantId = user.role === 'PUBLIC_INVESTOR' ? 'investor' : user.organizationId;
  const found = await prisma.ledgerParticipant.findFirst({
    where: { channelId, participantId },
  });
  if (found) return found;

  return {
    channelId,
    participantId,
    organizationId: user.organizationId,
    registrarIdentity: '',
    admitted: true,
    financialInstitution: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

async function institution(user: AuthenticatedUser) {
  const participant = await participantOf(user);
  if (!participant.financialInstitution) throw new SubmissionError(403, 'INSTITUTION_REQUIRED', 'An admitted financial institution is required');
  return participant;
}

/** Marks lapsed mandates EXPIRED so they release the one-active-mandate constraint. */
export async function expireRequests() {
  await prisma.financingRequest.updateMany({ where: { status: 'OPEN', expiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' } });
}

async function acceptedValuation(assetId: string) {
  const valuation = await prisma.valuationRecord.findFirst({
    where: { assetId, decision: { decision: 'ACCEPTED' } }, orderBy: { recordedAt: 'desc' },
  });
  if (!valuation?.minUnits || !valuation.maxUnits || !valuation.unitPriceMinor) {
    throw new SubmissionError(409, 'VALUATION_NOT_ACCEPTED', 'Only an accepted valuation enables financing');
  }
  return valuation;
}

/** Every admitted financial institution, for the seller's "pick a specific institution" picker. */
export async function listInstitutions(channelId: string, excludeParticipantId?: string) {
  const rows = await prisma.ledgerParticipant.findMany({
    where: { channelId, admitted: true, financialInstitution: true, ...(excludeParticipantId ? { participantId: { not: excludeParticipantId } } : {}) },
    orderBy: { participantId: 'asc' },
  });
  return rows.map((r) => ({ participantId: r.participantId }));
}

// ------------------------------------------------------------------ seller chooses a route

export async function createFinancingRequest(user: AuthenticatedUser, assetId: string, input: RequestInput, idempotencyKey?: string) {
  const seller = await participantOf(user);
  await expireRequests();
  // Retries with the same Idempotency-Key replay the original request. Without a key, duplicates
  // are still prevented by the one-active-mandate constraint.
  const key = idempotencyKey ? `${seller.participantId}:${idempotencyKey}` : randomUUID();
  const replay = idempotencyKey ? await prisma.financingRequest.findUnique({ where: { idempotencyKey: key } }) : null;
  if (replay) return requestView(replay);

  const asset = await prisma.asset.findFirst({ where: { assetId, ledgerChannel: seller.channelId } });
  if (!asset || asset.originatorParticipantId !== seller.participantId) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Asset not found');
  if (!MARKETABLE.includes(asset.ledgerState)) throw new SubmissionError(409, 'FINANCING_NOT_ALLOWED', 'Only an accepted valuation enables financing');
  if (asset.ledgerVersion !== input.expectedLedgerVersion) throw new SubmissionError(409, 'STALE_ASSET', 'Reload the asset and its ledger version');
  const valuation = await acceptedValuation(assetId);
  const expiresAt = new Date(input.expiresAt);
  if (!(expiresAt.getTime() > Date.now() + 60_000) || input.expiresAt.slice(0, 10) >= asset.maturityDate.toISOString().slice(0, 10)) {
    throw new SubmissionError(422, 'INVALID_EXPIRY', 'Expiry must be in the future and before maturity');
  }
  const face = asset.faceValueMinor;
  let total: bigint;
  let offered: bigint;
  let directInstitutionId: string | null = null;
  if (input.route === 'PUBLIC') {
    total = BigInt(input.totalUnits ?? '0');
    offered = BigInt(input.offeredUnits ?? '0');
    if (total <= 0n || offered <= 0n || offered > total || (asset.totalUnits !== null && asset.totalUnits !== total)) {
      throw new SubmissionError(422, 'INVALID_SUPPLY', 'Offered units must fit within total units and match any issued supply');
    }
  } else {
    // Every other route opens a position out of the custodian's valued supply — whatever a buyer
    // doesn't take stays available to the next eligible buyer, same as the public marketplace.
    // Never collapse an already-issued supply: use it as is; otherwise use the custodian's own
    // maximum divisible units, not an arbitrary single unit.
    total = asset.totalUnits ?? valuation.maxUnits!;
    if (asset.totalUnits !== null) {
      // The position size was already fixed by an earlier offering (possibly on a different
      // route, now closed) — re-offering only covers whatever the seller still holds free, not
      // the original full position again, since some may already belong to other holders.
      const holding = await prisma.holding.findUnique({ where: { assetId_holderParticipantId: { assetId, holderParticipantId: seller.participantId } } });
      offered = holding ? holding.ownedUnits - holding.lockedUnits : 0n;
      if (offered <= 0n) throw new SubmissionError(409, 'INSUFFICIENT_FREE_UNITS', 'The seller does not hold enough free units');
    } else {
      offered = total;
    }
    if (input.route === 'DIRECT') {
      if (!input.institutionId) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'Name an admitted financial institution');
      if (input.institutionId === seller.participantId) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'The seller cannot finance itself');
      const bank = await prisma.ledgerParticipant.findUnique({ where: { channelId_participantId: { channelId: seller.channelId, participantId: input.institutionId } } });
      if (!bank?.admitted || !bank.financialInstitution) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'Name an admitted financial institution');
      directInstitutionId = input.institutionId;
    } else if (input.route === 'CUSTODIAN') {
      if (seller.participantId === CUSTODIAN_PARTICIPANT_ID) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'The seller cannot finance itself');
      const custodian = await prisma.ledgerParticipant.findUnique({ where: { channelId_participantId: { channelId: seller.channelId, participantId: CUSTODIAN_PARTICIPANT_ID } } });
      if (!custodian?.admitted || !custodian.financialInstitution) throw new SubmissionError(500, 'CUSTODIAN_UNAVAILABLE', 'The custodian is not configured as a financial institution');
      directInstitutionId = CUSTODIAN_PARTICIPANT_ID;
    }
  }
  if (total < valuation.minUnits! || total > valuation.maxUnits! || face % total !== 0n) {
    throw new SubmissionError(422, input.route === 'PUBLIC' ? 'INVALID_SUPPLY' : 'INSTITUTIONAL_SUPPLY_NOT_ELIGIBLE',
      `Total units must lie within Citi's valuation bounds (${valuation.minUnits}-${valuation.maxUnits}) and divide face value exactly`);
  }
  if (asset.totalUnits !== null) {
    const holding = await prisma.holding.findUnique({ where: { assetId_holderParticipantId: { assetId, holderParticipantId: seller.participantId } } });
    if (!holding || holding.ownedUnits - holding.lockedUnits < offered) {
      throw new SubmissionError(409, 'INSUFFICIENT_FREE_UNITS', 'The seller does not hold enough free units');
    }
  }

  const id = randomUUID();
  let request: FinancingRequest;
  try {
    request = await prisma.$transaction(async (tx) => {
      const row = await tx.financingRequest.create({ data: {
        id, assetId, sellerParticipantId: seller.participantId, route: input.route, totalUnits: total, offeredUnits: offered,
        directInstitutionId, currency: asset.currency, expiresAt,
        expectedLedgerVersion: input.expectedLedgerVersion, ledgerOfferingId: `offer-${id}`, idempotencyKey: key, createdBy: user.id,
        status: 'SELECTED', operationId: randomUUID(),
      } });
      await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'FINANCING_REQUESTED',
        resourceType: 'FinancingRequest', resourceId: id, outcome: input.route });
      return row;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new SubmissionError(409, 'ACTIVE_MANDATE_EXISTS', 'This asset already has an active financing mandate');
    }
    throw error;
  }
  // Every route opens the ledger offering immediately — there is no longer a separate
  // "institution accepts, seller selects a winner" step to wait on.
  const opened = await openOffering(user, request);
  if (opened.status >= 400) await releaseMandate(id);
  return opened.status === 200 ? requestView(await prisma.financingRequest.findUniqueOrThrow({ where: { id } }), opened.body) : opened;
}

/** A definitive ledger rejection ends the mandate so the asset can be offered again. */
async function releaseMandate(id: string) {
  await prisma.financingRequest.updateMany({ where: { id, status: 'SELECTED' }, data: { status: 'FAILED' } });
}

/** Opens the ledger offering for a financing request, on whichever route. Resumable. */
export async function openOffering(user: AuthenticatedUser, request: FinancingRequest): Promise<ActionResponse> {
  const asset = await prisma.asset.findUniqueOrThrow({ where: { assetId: request.assetId } });
  const valuation = await acceptedValuation(asset.assetId);
  const eligibility = ELIGIBILITY_BY_ROUTE[request.route as Route] ?? 'PUBLIC';
  const offering = {
    operationId: request.operationId!, assetId: asset.assetId, expectedLedgerVersion: asset.ledgerVersion,
    offeringId: request.ledgerOfferingId, valuationId: valuation.valuationId, mode: 'PUBLIC',
    totalUnits: request.totalUnits.toString(), offeredUnits: request.offeredUnits.toString(), closesAt: rfc3339(request.expiresAt),
    // Eligibility (who may buy) is enforced by this backend before any ledger call, never by the
    // chaincode's own offer record — PUBLIC-mode offers must not carry an invitee at all.
  };
  const result = await executeAssetAction({
    user, asset, participantId: request.sellerParticipantId, type: 'OPEN_OFFERING', fn: 'OpenOffering', spec: OpenOfferingSpec,
    request: offering, terms: { requestId: request.id, route: request.route, eligibility },
    projection: ({ request: r }) => ({ totalUnits: BigInt(r.totalUnits) }),
    prepare: async () => {
      const holding = await evaluate('QueryContract', 'ReadHolding', asset.assetId, request.sellerParticipantId);
      return holding.ok ? holding.value : null;
    },
    afterCommit: async (tx, ctx, holding: any) => {
      const r = ctx.request;
      await tx.marketplaceListing.upsert({
        where: { assetId_ledgerOfferingId: { assetId: asset.assetId, ledgerOfferingId: r.offeringId } }, update: {},
        create: {
          assetId: asset.assetId, ledgerOfferingId: r.offeringId, saleRoute: request.route, sellerParticipantId: request.sellerParticipantId,
          eligibility, inviteeParticipantId: request.directInstitutionId ?? null,
          listedUnits: BigInt(r.offeredUnits), availableUnits: BigInt(r.offeredUnits),
          reservedUnits: 0n, unitPriceMinor: valuation.unitPriceMinor, dealTotalMinor: null,
          currency: asset.currency, status: 'OPEN', expiresAt: request.expiresAt, ledgerTxId: ctx.txId,
        },
      });
      if (holding) {
        const data = { ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits), ledgerTxId: ctx.txId };
        await tx.holding.upsert({ where: { assetId_holderParticipantId: { assetId: asset.assetId, holderParticipantId: request.sellerParticipantId } },
          update: data, create: { assetId: asset.assetId, holderParticipantId: request.sellerParticipantId, ...data } });
      }
      await tx.financingRequest.update({ where: { id: request.id }, data: { status: 'LISTED' } });
    },
    extraBody: (ctx) => ({ offeringId: ctx.request.offeringId }),
  });
  return result;
}

/**
 * Closes the seller's own open offering early, releasing whatever units weren't bought back to
 * their free holding. The chaincode allows only one active offering per asset at a time — this
 * is how the seller frees that slot to immediately open a new financing request on a different
 * route for the units that are left, without waiting for the original one to expire.
 */
export async function closeOffering(user: AuthenticatedUser, assetId: string, offeringId: string): Promise<ActionResponse> {
  const seller = await participantOf(user);
  const asset = await prisma.asset.findUniqueOrThrow({ where: { assetId } });
  const listing = await prisma.marketplaceListing.findUnique({ where: { assetId_ledgerOfferingId: { assetId, ledgerOfferingId: offeringId } } });
  if (!listing) throw new SubmissionError(404, 'OFFERING_NOT_FOUND', 'Offering not found');
  if (listing.sellerParticipantId !== seller.participantId) throw new SubmissionError(403, 'FORBIDDEN', 'Only the seller can close this offering');
  if (listing.status !== 'OPEN') throw new SubmissionError(409, 'OFFERING_NOT_OPEN', 'The offering is already closed');
  const request = { operationId: randomUUID(), assetId, expectedLedgerVersion: asset.ledgerVersion, offeringId };
  return executeAssetAction({
    user, asset, participantId: seller.participantId, type: `CLOSE_OFFERING:${offeringId}`, fn: 'CloseOffering', spec: CloseOfferingSpec,
    request, terms: {}, projection: () => ({}),
    prepare: async () => {
      const holding = await evaluate('QueryContract', 'ReadHolding', assetId, seller.participantId);
      return holding.ok ? holding.value : null;
    },
    afterCommit: async (tx, ctx, holding: any) => {
      if (holding) {
        await tx.holding.update({ where: { assetId_holderParticipantId: { assetId, holderParticipantId: seller.participantId } },
          data: { ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits), ledgerTxId: ctx.txId } });
      }
      await tx.marketplaceListing.update({ where: { id: listing.id }, data: { status: 'CLOSED', availableUnits: 0n } });
      await tx.financingRequest.updateMany({ where: { assetId, ledgerOfferingId: offeringId }, data: { status: 'CLOSED' } });
    },
  });
}

function requestView(r: FinancingRequest, ledger?: Record<string, unknown>): ActionResponse {
  return { status: ledger || r.status !== 'SELECTED' ? 200 : 201, body: {
    requestId: r.id, assetId: r.assetId, route: r.route, status: r.status, totalUnits: r.totalUnits.toString(),
    offeredUnits: r.offeredUnits.toString(), expiresAt: r.expiresAt.toISOString(), offeringId: r.ledgerOfferingId,
    operationId: r.operationId, directInstitutionId: r.directInstitutionId,
    ...(ledger ? { ledgerTxId: ledger.ledgerTxId, ledgerVersion: ledger.ledgerVersion, state: ledger.state } : {}),
  } };
}

const assetSummary = (a: Asset) => ({
  assetId: a.assetId, assetType: assetTypeLabel(a.assetTypeCode), faceValueMinor: a.faceValueMinor.toString(), currency: a.currency,
  issueDate: a.issueDate.toISOString().slice(0, 10), maturityDate: a.maturityDate.toISOString().slice(0, 10),
});

// `listedUnits - availableUnits` is NOT how many actually sold once a listing has been closed
// early (see closeOffering): both our DB and the chaincode itself zero availableUnits on close,
// which would otherwise make "sold" look like the full listedUnits even when most were returned
// to the seller unsold. The only reliable number is the sum of units from purchases that actually
// settled (ownership transferred), so this batch-fetches that per listing.
const TRANSFERRED_STATES = ['TRANSFERRED', 'RELEASED', 'COMPLETED'];
async function soldUnitsByListing(listingIds: string[]): Promise<Map<string, bigint>> {
  if (!listingIds.length) return new Map();
  const orders = await prisma.marketplaceOrder.findMany({
    where: { listingId: { in: listingIds } },
    include: { purchaseConsent: { include: { settlement: true } } },
  });
  const sums = new Map<string, bigint>();
  for (const o of orders) {
    const state = o.purchaseConsent?.settlement?.state;
    if (!state || !TRANSFERRED_STATES.includes(state)) continue;
    sums.set(o.listingId, (sums.get(o.listingId) ?? 0n) + (o.purchaseConsent?.units ?? 0n));
  }
  return sums;
}

/** Per-buyer breakdown of a listing's settled purchases — who bought how many units, at what cost. */
async function buyersByListing(listingIds: string[]): Promise<Map<string, Array<{ participantId: string; units: string; totalMinor: string }>>> {
  if (!listingIds.length) return new Map();
  const orders = await prisma.marketplaceOrder.findMany({
    where: { listingId: { in: listingIds } },
    include: { purchaseConsent: { include: { settlement: true } } },
  });
  const byListing = new Map<string, Array<{ participantId: string; units: string; totalMinor: string }>>();
  for (const o of orders) {
    const consent = o.purchaseConsent;
    if (!consent || !consent.settlement || !TRANSFERRED_STATES.includes(consent.settlement.state)) continue;
    const rows = byListing.get(o.listingId) ?? [];
    rows.push({ participantId: consent.buyerParticipantId, units: consent.units.toString(), totalMinor: consent.totalMinor.toString() });
    byListing.set(o.listingId, rows);
  }
  return byListing;
}

const listingView = (l: MarketplaceListing, soldUnits: bigint, buyers: Array<{ participantId: string; units: string; totalMinor: string }> = []) => ({
  offeringId: l.ledgerOfferingId, status: l.status, eligibility: l.eligibility,
  listedUnits: l.listedUnits.toString(), availableUnits: l.availableUnits.toString(),
  soldUnits: soldUnits.toString(), unitPriceMinor: l.unitPriceMinor?.toString() ?? null,
  currency: l.currency, expiresAt: l.expiresAt.toISOString(), buyers,
});

/**
 * Every financing round this asset has ever been offered on — most recent first. The seller can
 * close one round early to open another on a different route (see closeOffering), so an asset
 * commonly has several: each one is its own card of "how much sold, on which channel, at what
 * price", not just whatever is open right now.
 */
export async function assetFinancingHistory(assetId: string) {
  const requests = await prisma.financingRequest.findMany({ where: { assetId }, orderBy: { createdAt: 'desc' } });
  if (!requests.length) return [];
  const listings = await prisma.marketplaceListing.findMany({
    where: { assetId, ledgerOfferingId: { in: requests.map((r) => r.ledgerOfferingId) } },
  });
  const listingByOfferingId = new Map(listings.map((l) => [l.ledgerOfferingId, l]));
  const soldByListingId = await soldUnitsByListing(listings.map((l) => l.id));
  const buyersByListingId = await buyersByListing(listings.map((l) => l.id));
  return requests.map((request) => {
    const listing = listingByOfferingId.get(request.ledgerOfferingId);
    return {
      requestId: request.id, route: request.route, status: request.status,
      offeringId: request.ledgerOfferingId, operationId: request.operationId,
      totalUnits: request.totalUnits.toString(), expiresAt: request.expiresAt.toISOString(),
      directInstitutionId: request.directInstitutionId,
      listing: listing ? listingView(listing, soldByListingId.get(listing.id) ?? 0n, buyersByListingId.get(listing.id) ?? []) : null,
    };
  });
}

/** The most recent round only — kept for callers that just need "what's happening right now". */
export async function assetFinancingSummary(assetId: string) {
  const [latest] = await assetFinancingHistory(assetId);
  return latest ?? null;
}

/** The seller's own financing requests across every asset, for their "Direct Offers" page. */
export async function listMine(user: AuthenticatedUser) {
  const seller = await participantOf(user);
  await expireRequests();
  const rows = await prisma.financingRequest.findMany({
    where: { sellerParticipantId: seller.participantId },
    include: { asset: true },
    orderBy: { createdAt: 'desc' }, take: 100,
  });
  const listings = await prisma.marketplaceListing.findMany({
    where: { assetId: { in: rows.map((r) => r.assetId) }, ledgerOfferingId: { in: rows.map((r) => r.ledgerOfferingId) } },
  });
  const listingByOfferingId = new Map(listings.map((l) => [l.ledgerOfferingId, l]));
  const soldByListingId = await soldUnitsByListing(listings.map((l) => l.id));
  const buyersByListingId = await buyersByListing(listings.map((l) => l.id));
  return { items: rows.map((r) => {
    const listing = listingByOfferingId.get(r.ledgerOfferingId);
    return {
      requestId: r.id, assetId: r.assetId, route: r.route, status: r.status, asset: assetSummary(r.asset),
      directInstitutionId: r.directInstitutionId, expiresAt: r.expiresAt.toISOString(),
      listing: listing ? listingView(listing, soldByListingId.get(listing.id) ?? 0n, buyersByListingId.get(listing.id) ?? []) : null,
    };
  }) };
}

// ------------------------------------------------------------------ institution inbox

/** Listings an institution is eligible to buy from but that aren't on the open public page. */
export async function listForInstitution(user: AuthenticatedUser, scope: 'direct' | 'all-institutions') {
  const bank = await institution(user);
  const listings = await prisma.marketplaceListing.findMany({
    where: {
      sellerParticipantId: { not: bank.participantId },
      // An "ALL" (multi-channel) listing is open to every channel at once — it belongs in both
      // the custodian/direct inbox and the all-institutions board, on top of the public page.
      OR: scope === 'direct'
        ? [{ eligibility: { in: ['SPECIFIC', 'CUSTODIAN'] }, inviteeParticipantId: bank.participantId }, { eligibility: 'ALL' }]
        : [{ eligibility: 'INSTITUTION' }, { eligibility: 'ALL' }],
    },
    include: { asset: true },
    orderBy: { createdAt: 'desc' }, take: 100,
  });
  const requests = await prisma.financingRequest.findMany({
    where: { assetId: { in: listings.map((l) => l.assetId) }, ledgerOfferingId: { in: listings.map((l) => l.ledgerOfferingId) } },
  });
  const requestByOfferingId = new Map(requests.map((r) => [r.ledgerOfferingId, r]));
  const soldByListingId = await soldUnitsByListing(listings.map((l) => l.id));
  const buyersByListingId = await buyersByListing(listings.map((l) => l.id));
  return { items: listings.map((l) => ({
    requestId: requestByOfferingId.get(l.ledgerOfferingId)?.id ?? null,
    route: l.saleRoute, seller: l.sellerParticipantId, asset: assetSummary(l.asset),
    ...listingView(l, soldByListingId.get(l.id) ?? 0n, buyersByListingId.get(l.id) ?? []),
  })) };
}

// ------------------------------------------------------------------ public marketplace and purchases

export async function publicListings(filter: { assetTypeCode?: string; cursor?: string; limit: number }) {
  const now = new Date();
  const rows = await prisma.marketplaceListing.findMany({
    where: { status: 'OPEN', eligibility: { in: ['PUBLIC', 'ALL'] }, expiresAt: { gt: now }, availableUnits: { gt: 0n },
      ...(filter.assetTypeCode ? { asset: { assetTypeCode: filter.assetTypeCode } } : {}) },
    include: { asset: { include: { scheduledPayments: { where: { recordDate: { gte: new Date(now.toISOString().slice(0, 10)) } }, orderBy: { recordDate: 'asc' }, take: 1 } } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: filter.limit + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, filter.limit);
  return {
    items: page.map((l) => {
      const freeze = l.asset.scheduledPayments[0]?.recordDate;
      const cutoff = freeze && freeze < l.expiresAt ? freeze : l.expiresAt;
      return {
        assetType: assetTypeLabel(l.asset.assetTypeCode), assetId: l.assetId, offeringId: l.ledgerOfferingId,
        sellerParticipantId: l.sellerParticipantId,
        unitPriceMinor: l.unitPriceMinor?.toString() ?? null, currency: l.currency, availableUnits: l.availableUnits.toString(),
        listedUnits: l.listedUnits.toString(),
        // The asset's fixed total position size — NOT this listing's own listedUnits, which is
        // only however many units happen to be in this particular (possibly re-listed, partial)
        // batch. faceValueMinor / totalUnits is what one unit redeems for at maturity; the
        // frontend multiplies that by however many units a buyer is considering.
        totalUnits: l.asset.totalUnits?.toString() ?? l.listedUnits.toString(),
        faceValueMinor: l.asset.faceValueMinor.toString(),
        maturityDate: l.asset.maturityDate.toISOString().slice(0, 10), closesAt: l.expiresAt.toISOString(), cutoff: cutoff.toISOString(),
      };
    }),
    nextCursor: rows.length > filter.limit ? page[page.length - 1].id : null,
  };
}

function checkEligible(listing: MarketplaceListing, buyerParticipantId: string, buyerIsInstitution: boolean) {
  switch (listing.eligibility) {
    case 'PUBLIC': return;
    case 'CUSTODIAN':
      if (buyerParticipantId !== listing.inviteeParticipantId) throw new SubmissionError(403, 'NOT_ELIGIBLE', 'Only the custodian may buy this offering');
      return;
    case 'SPECIFIC':
      if (buyerParticipantId !== listing.inviteeParticipantId) throw new SubmissionError(403, 'NOT_ELIGIBLE', 'This offering was sent to a different institution');
      return;
    case 'INSTITUTION':
      if (!buyerIsInstitution) throw new SubmissionError(403, 'NOT_ELIGIBLE', 'Only admitted financial institutions may buy this offering');
      return;
    default:
      return;
  }
}

export async function startPurchase(user: AuthenticatedUser, offeringId: string, unitsInput: string) {
  const buyer = await participantOf(user);
  const listing = await prisma.marketplaceListing.findFirst({ where: { ledgerOfferingId: offeringId } });
  if (!listing) throw new SubmissionError(404, 'OFFERING_NOT_FOUND', 'Offering not found');
  if (listing.status !== 'OPEN' || listing.expiresAt.getTime() <= Date.now() + 2000) throw new SubmissionError(409, 'OFFERING_NOT_OPEN', 'The offering is closed');
  if (listing.sellerParticipantId === buyer.participantId) throw new SubmissionError(422, 'BUYER_IS_SELLER', 'You cannot buy your own offering');
  checkEligible(listing, buyer.participantId, buyer.financialInstitution);
  const units = BigInt(unitsInput);
  if (units <= 0n) throw new SubmissionError(422, 'INVALID_UNITS', 'Choose at least 1 unit');
  if (units > listing.availableUnits) throw new SubmissionError(409, 'INSUFFICIENT_UNITS', `Only ${listing.availableUnits} units are available`);
  const total = units * listing.unitPriceMinor!;
  const purchaseId = randomUUID();
  const expires = wholeSeconds(new Date(Math.min(Date.now() + PURCHASE_TTL_MS, listing.expiresAt.getTime() - 1000)));
  const keyId = await participantKeyId(buyer.channelId, buyer.participantId);
  const instruction = {
    channelId: buyer.channelId, purchaseId, offeringId, assetId: listing.assetId, buyerId: buyer.participantId,
    sellerId: listing.sellerParticipantId, units: units.toString(), unitPriceMinor: listing.unitPriceMinor!.toString(),
    totalMinor: total.toString(), currency: listing.currency, expiresAt: rfc3339(expires), keyId,
  };
  // Buyer approval binds units, amount, currency, seller, offering and expiry. Every offering on
  // this rail is opened in the chaincode's "PUBLIC" mode (see the module note above), so every
  // buyer — investor or institution — signs under the same public-purchase domain.
  const payload = encodeGoBytes(PurchaseInstructionSpec, instruction);
  const signed = await signAsParticipant(buyer.channelId, buyer.participantId, PUBLIC_PURCHASE_DOMAIN, payload, keyId);
  await prisma.$transaction(async (tx) => {
    await tx.marketplaceOrder.create({ data: { id: purchaseId, listingId: listing.id, status: 'PENDING' } });
    await tx.purchaseConsent.create({ data: {
      id: purchaseId, orderId: purchaseId, channelId: buyer.channelId, assetId: listing.assetId, ledgerOfferingId: offeringId,
      buyerParticipantId: buyer.participantId, sellerParticipantId: listing.sellerParticipantId, units, unitPriceMinor: listing.unitPriceMinor,
      totalMinor: total, currency: listing.currency, buyerKeyId: keyId, payload, payloadHash: sha256Hex(payload),
      buyerSignature: Buffer.from(signed.signatureBase64, 'base64'), expiresAt: expires,
    } });
    await tx.settlementWorkflow.create({ data: { id: purchaseId } });
    await queueSettlement(tx, purchaseId);
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'PURCHASE_CONSENTED',
      resourceType: 'PurchaseConsent', resourceId: purchaseId, outcome: 'ACCEPTED' });
  });
  return { purchaseId, status: 'CREATED', statusUrl: `/api/purchases/${purchaseId}`, terms: instruction };
}

const PAYMENT_STATUS: Record<string, string> = {
  CREATED: 'NOT_STARTED', HELD: 'HELD', RESERVED: 'HELD', TRANSFERRED: 'HELD', RELEASED: 'RELEASED', COMPLETED: 'RELEASED',
  RESERVATION_REJECTED: 'CANCELLING', TRANSFER_REJECTED: 'HELD', CANCELLATION_PENDING: 'CANCELLING', CANCELLED: 'CANCELLED',
  FUNDS_HOLD_FAILED: 'FAILED', NEEDS_INVESTIGATION: 'UNDER_REVIEW',
};
const RESERVATION_STATUS: Record<string, string> = {
  CREATED: 'NOT_STARTED', HELD: 'PENDING', RESERVED: 'RESERVED', TRANSFERRED: 'CONSUMED', RELEASED: 'CONSUMED', COMPLETED: 'CONSUMED',
  RESERVATION_REJECTED: 'REJECTED', TRANSFER_REJECTED: 'RESERVED', CANCELLATION_PENDING: 'CANCELLING', CANCELLED: 'RELEASED',
  FUNDS_HOLD_FAILED: 'NOT_STARTED', NEEDS_INVESTIGATION: 'UNDER_REVIEW',
};

export async function purchaseView(user: AuthenticatedUser, purchaseId: string) {
  const participant = await participantOf(user);
  const p = await prisma.purchaseConsent.findUnique({ where: { id: purchaseId }, include: { settlement: true } });
  if (!p || ![p.buyerParticipantId, p.sellerParticipantId].includes(participant.participantId)) {
    throw new SubmissionError(404, 'PURCHASE_NOT_FOUND', 'Purchase not found');
  }
  const state = p.settlement?.state ?? 'CREATED';
  const transferred = ['TRANSFERRED', 'RELEASED', 'COMPLETED'].includes(state);
  return {
    purchaseId, assetId: p.assetId, offeringId: p.ledgerOfferingId, buyerId: p.buyerParticipantId, sellerId: p.sellerParticipantId,
    units: p.units.toString(), totalMinor: p.totalMinor.toString(), currency: p.currency, expiresAt: p.expiresAt.toISOString(),
    status: state, paymentStatus: PAYMENT_STATUS[state] ?? state, reservationStatus: RESERVATION_STATUS[state] ?? state,
    transferStatus: transferred ? 'TRANSFERRED' : 'NOT_TRANSFERRED', ownershipTxId: p.settlement?.ownershipTxId ?? null,
    // Completion shows only after both the provider release and the ledger confirmation.
    completed: state === 'COMPLETED', failureCode: p.settlement?.failureCode ?? null,
  };
}

export async function myHoldings(user: AuthenticatedUser) {
  try {
    const participant = await participantOf(user);
    const rows = await prisma.holding.findMany({
      where: {
        holderParticipantId: { in: [participant.participantId, user.id] },
        ownedUnits: { gt: 0n }
      },
      include: { asset: true },
      orderBy: { updatedAt: 'desc' },
    });
    // Each holder's share of principal/coupon payments is proportional to the units they own out
    // of the asset's total — the same way real payout entitlements are computed at a record date.
    const payments = await prisma.scheduledPayment.findMany({
      where: { assetId: { in: rows.map((h) => h.assetId) } },
      select: { assetId: true, kind: true, amountMinor: true },
    });
    const byAsset = new Map<string, { principal: bigint; coupon: bigint }>();
    for (const p of payments) {
      const entry = byAsset.get(p.assetId) ?? { principal: 0n, coupon: 0n };
      if (p.kind === 'PRINCIPAL') entry.principal += p.amountMinor; else entry.coupon += p.amountMinor;
      byAsset.set(p.assetId, entry);
    }
    return {
      items: rows.map((h) => {
        const totalUnits = h.asset.totalUnits;
        const totals = byAsset.get(h.assetId);
        // A formal payment schedule is optional for an invoice (it's a separate custodian-payout
        // step) and may not exist yet even once units are already held — but the principal
        // redemption is already fixed by face value, so fall back to that rather than show "—".
        const share = !totalUnits || totalUnits <= 0n ? { maturityPayoutMinor: null, totalCouponMinor: null }
          : totals && totals.principal > 0n
          ? { maturityPayoutMinor: ((totals.principal * h.ownedUnits) / totalUnits).toString(),
              totalCouponMinor: ((totals.coupon * h.ownedUnits) / totalUnits).toString() }
          : { maturityPayoutMinor: ((h.asset.faceValueMinor * h.ownedUnits) / totalUnits).toString(),
              totalCouponMinor: (totals?.coupon ?? 0n) > 0n ? (((totals?.coupon ?? 0n) * h.ownedUnits) / totalUnits).toString() : null };
        return {
          assetId: h.assetId,
          assetType: assetTypeLabel(h.asset.assetTypeCode),
          ownedUnits: h.ownedUnits.toString(),
          lockedUnits: h.lockedUnits.toString(),
          freeUnits: (h.ownedUnits - h.lockedUnits).toString(),
          totalUnits: totalUnits?.toString() ?? null,
          currency: h.asset.currency,
          assetState: h.asset.ledgerState,
          ledgerVersion: h.asset.ledgerVersion,
          maturityDate: h.asset.maturityDate.toISOString().slice(0, 10),
          ledgerTxId: h.ledgerTxId,
          ...share,
        };
      }),
    };
  } catch (err) {
    return { items: [] };
  }
}

export async function sellHolding(user: AuthenticatedUser, assetId: string, input: {
  units: string; unitPriceMinor: string; expiresAt: string; expectedLedgerVersion: string;
}) {
  const seller = await participantOf(user);
  const holding = await prisma.holding.findFirst({ where: { assetId, holderParticipantId: seller.participantId,
    asset: { ledgerChannel: seller.channelId } }, include: { asset: true } });
  if (!holding) throw new SubmissionError(404, 'HOLDING_NOT_FOUND', 'Holding not found');
  const asset = holding.asset;
  if (asset.ledgerVersion !== input.expectedLedgerVersion) throw new SubmissionError(409, 'STALE_ASSET', 'Reload your holding');
  if (BigInt(input.units) > holding.ownedUnits - holding.lockedUnits) throw new SubmissionError(409, 'INSUFFICIENT_FREE_UNITS', 'Units already sold or locked');
  const expiry = new Date(input.expiresAt);
  if (expiry.getTime() <= Date.now() || expiry >= asset.maturityDate) throw new SubmissionError(422, 'INVALID_EXPIRY', 'Choose a future expiry before maturity');
  const operationId = randomUUID();
  const request = { operationId, assetId, expectedLedgerVersion: input.expectedLedgerVersion,
    offeringId: `resale-${operationId}`, sellerId: seller.participantId, mode: 'PUBLIC',
    units: input.units, unitPriceMinor: input.unitPriceMinor, closesAt: rfc3339(expiry) };
  return executeAssetAction({
    user, asset, participantId: seller.participantId, type: `RESALE:${seller.participantId}`, fn: 'CreateResaleListing',
    spec: ResaleListingSpec, request, terms: input, projection: () => ({}),
    prepare: async () => {
      const result = await evaluate('QueryContract', 'ReadHolding', assetId, seller.participantId);
      if (!result.ok) throw new Error('Unable to refresh committed holding');
      return result.value;
    },
    afterCommit: async (tx, ctx, current) => {
      const r = ctx.request;
      await tx.holding.update({ where: { assetId_holderParticipantId: { assetId, holderParticipantId: seller.participantId } },
        data: { ownedUnits: BigInt(current.ownedUnits), lockedUnits: BigInt(current.lockedUnits), ledgerTxId: ctx.txId } });
      await tx.marketplaceListing.create({ data: { assetId, ledgerOfferingId: r.offeringId, sellerParticipantId: seller.participantId,
        saleRoute: 'PUBLIC', eligibility: 'PUBLIC', currency: asset.currency, listedUnits: BigInt(r.units), availableUnits: BigInt(r.units), reservedUnits: 0n,
        unitPriceMinor: BigInt(r.unitPriceMinor), status: 'OPEN', expiresAt: new Date(r.closesAt), ledgerTxId: ctx.txId } });
    },
    extraBody: (ctx) => ({ offeringId: ctx.request.offeringId }),
  });
}

export async function myOrders(user: AuthenticatedUser) {
  const { participantId, channelId } = await participantOf(user);
  const [listings, purchases] = await Promise.all([
    prisma.marketplaceListing.findMany({ where: { sellerParticipantId: participantId, asset: { ledgerChannel: channelId } }, orderBy: { createdAt: 'desc' } }),
    prisma.purchaseConsent.findMany({ where: { channelId, OR: [{ buyerParticipantId: participantId }, { sellerParticipantId: participantId }] },
      include: { settlement: true }, orderBy: { createdAt: 'desc' } }),
  ]);
  return {
    sellOrders: listings.map(l => ({ offeringId: l.ledgerOfferingId, assetId: l.assetId, status: l.status, route: l.saleRoute,
      units: String(l.listedUnits), availableUnits: String(l.availableUnits), reservedUnits: String(l.reservedUnits),
      unitPriceMinor: l.unitPriceMinor?.toString() ?? null, currency: l.currency, expiresAt: l.expiresAt })),
    trades: purchases.map(p => ({ purchaseId: p.id, assetId: p.assetId, offeringId: p.ledgerOfferingId,
      side: p.buyerParticipantId === participantId ? 'BUY' : 'SELL', units: String(p.units), totalMinor: String(p.totalMinor),
      currency: p.currency, status: p.settlement?.state ?? 'CREATED', statusUrl: `/api/purchases/${p.id}` })),
  };
}
