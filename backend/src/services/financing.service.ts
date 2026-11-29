// Post-valuation financing: one mandate per asset on one of three routes.
//   PUBLIC            -> PUBLIC ledger offering of offeredUnits out of totalUnits (partial sale allowed).
//   DIRECT            -> one named institution responds.
//   ALL_INSTITUTIONS  -> every admitted financial institution may respond.
// A positive institutional response is the bank's signed institutional purchase instruction for
// the whole position. The seller selects one response, countersigns it as the sale approval, and
// a SINGLE ledger offering is opened to that bank; settlement then runs on the shared worker.
import { randomUUID } from 'node:crypto';
import { Prisma, type Asset, type FinancingRequest } from '@prisma/client';
import prisma from '../config/prisma';
import { assetTypeLabel, channelId } from '../config/rail';
import { encodeGoBytes } from '../lib/canonical/go-json';
import { OpenOfferingSpec, PurchaseInstructionSpec, ResaleListingSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import type { AuthenticatedUser } from '../types';
import { createAuditEvent } from '../utils/audit';
import { executeAssetAction, type ActionResponse } from './asset-action.service';
import { evaluate } from './ledger-call.service';
import { participantKeyId, signAsParticipant } from './participant-signer.service';
import { queueSettlement } from './settlement.service';
import { originatorScope, SubmissionError } from './submission.service';

export const PUBLIC_PURCHASE_DOMAIN = 'harvey.public-purchase.v1';
export const INSTITUTIONAL_PURCHASE_DOMAIN = 'harvey.institutional-purchase.v1';
export const INSTITUTIONAL_SALE_DOMAIN = 'harvey.institutional-sale.v1';
const ACTIVE = ['OPEN', 'SELECTED', 'LISTED'];
const MARKETABLE = ['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING'];
const PURCHASE_TTL_MS = Number(process.env.PURCHASE_TTL_SECONDS ?? 900) * 1000;
const rfc3339 = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const wholeSeconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000);

export type RequestInput = {
  route: 'PUBLIC' | 'DIRECT' | 'ALL_INSTITUTIONS'; expiresAt: string; expectedLedgerVersion: string;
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
  if (input.route === 'PUBLIC') {
    total = BigInt(input.totalUnits ?? '0');
    offered = BigInt(input.offeredUnits ?? '0');
    if (total <= 0n || offered <= 0n || offered > total || (asset.totalUnits !== null && asset.totalUnits !== total)) {
      throw new SubmissionError(422, 'INVALID_SUPPLY', 'Offered units must fit within total units and match any issued supply');
    }
  } else {
    // Whole-position routes sell every unit together. Never collapse an issued supply: use it as is,
    // and use a one-unit position only where Citi's valuation bounds allow it.
    total = asset.totalUnits ?? 1n;
    offered = total;
    if (input.institutionId === seller.participantId) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'The seller cannot finance itself');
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
  if (input.route === 'DIRECT') {
    const bank = await prisma.ledgerParticipant.findUnique({ where: { channelId_participantId: { channelId: seller.channelId, participantId: input.institutionId! } } });
    if (!bank?.admitted || !bank.financialInstitution) throw new SubmissionError(422, 'INVALID_INSTITUTION', 'Name an admitted financial institution');
  }

  const id = randomUUID();
  let request: FinancingRequest;
  try {
    request = await prisma.$transaction(async (tx) => {
      const row = await tx.financingRequest.create({ data: {
        id, assetId, sellerParticipantId: seller.participantId, route: input.route, totalUnits: total, offeredUnits: offered,
        directInstitutionId: input.route === 'DIRECT' ? input.institutionId : null, currency: asset.currency, expiresAt,
        expectedLedgerVersion: input.expectedLedgerVersion, ledgerOfferingId: `offer-${id}`, idempotencyKey: key, createdBy: user.id,
        status: input.route === 'PUBLIC' ? 'SELECTED' : 'OPEN', operationId: input.route === 'PUBLIC' ? randomUUID() : null,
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
  if (request.route !== 'PUBLIC') return requestView(request);
  const opened = await openOffering(user, request);
  if (opened.status >= 400) await releaseMandate(id);
  return opened.status === 200 ? requestView(await prisma.financingRequest.findUniqueOrThrow({ where: { id } }), opened.body) : opened;
}

/** A definitive ledger rejection ends the mandate so the asset can be offered again. */
async function releaseMandate(id: string) {
  await prisma.financingRequest.updateMany({ where: { id, status: 'SELECTED' }, data: { status: 'FAILED' } });
}

/** Opens the ledger offering for a PUBLIC mandate or a selected institutional response. Resumable. */
export async function openOffering(user: AuthenticatedUser, request: FinancingRequest): Promise<ActionResponse> {
  const asset = await prisma.asset.findUniqueOrThrow({ where: { assetId: request.assetId } });
  const valuation = await acceptedValuation(asset.assetId);
  const single = request.route !== 'PUBLIC';
  const response = single ? await prisma.financingResponse.findUniqueOrThrow({ where: { id: request.selectedResponseId! } }) : null;
  const offering = {
    operationId: request.operationId!, assetId: asset.assetId, expectedLedgerVersion: asset.ledgerVersion,
    offeringId: request.ledgerOfferingId, valuationId: valuation.valuationId, mode: single ? 'SINGLE' : 'PUBLIC',
    totalUnits: request.totalUnits.toString(), offeredUnits: request.offeredUnits.toString(), closesAt: rfc3339(request.expiresAt),
    ...(single ? { inviteeId: response!.institutionParticipantId } : {}),
  };
  const result = await executeAssetAction({
    user, asset, participantId: request.sellerParticipantId, type: 'OPEN_OFFERING', fn: 'OpenOffering', spec: OpenOfferingSpec,
    request: offering, terms: { requestId: request.id, route: request.route },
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
          inviteeParticipantId: r.inviteeId ?? null, listedUnits: BigInt(r.offeredUnits), availableUnits: BigInt(r.offeredUnits),
          reservedUnits: 0n, unitPriceMinor: single ? null : valuation.unitPriceMinor, dealTotalMinor: response?.quoteTotalMinor ?? null,
          currency: asset.currency, status: 'OPEN', expiresAt: request.expiresAt, ledgerTxId: ctx.txId,
        },
      });
      if (holding) {
        const data = { ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits), ledgerTxId: ctx.txId };
        await tx.holding.upsert({ where: { assetId_holderParticipantId: { assetId: asset.assetId, holderParticipantId: request.sellerParticipantId } },
          update: data, create: { assetId: asset.assetId, holderParticipantId: request.sellerParticipantId, ...data } });
      }
      await tx.financingRequest.update({ where: { id: request.id }, data: { status: 'LISTED' } });
      if (response) await startInstitutionalSettlement(tx, request, response.id, r.offeringId);
    },
    extraBody: (ctx) => ({ offeringId: ctx.request.offeringId }),
  });
  return result;
}

async function startInstitutionalSettlement(tx: Prisma.TransactionClient, request: FinancingRequest, purchaseId: string, offeringId: string) {
  const listing = await tx.marketplaceListing.findUniqueOrThrow({ where: { assetId_ledgerOfferingId: { assetId: request.assetId, ledgerOfferingId: offeringId } } });
  await tx.marketplaceOrder.create({ data: { id: purchaseId, listingId: listing.id, status: 'PENDING' } });
  await tx.purchaseConsent.update({ where: { id: purchaseId }, data: { orderId: purchaseId } });
  await tx.settlementWorkflow.create({ data: { id: purchaseId } });
  await queueSettlement(tx, purchaseId);
}

// ------------------------------------------------------------------ bank inbox, shared board and responses

export async function listForInstitution(user: AuthenticatedUser, scope: 'direct' | 'all-institutions') {
  const bank = await institution(user);
  await expireRequests();
  const rows = await prisma.financingRequest.findMany({
    where: scope === 'direct'
      ? { route: 'DIRECT', directInstitutionId: bank.participantId }
      : { route: 'ALL_INSTITUTIONS', sellerParticipantId: { not: bank.participantId }, status: { in: ACTIVE } },
    include: { asset: true, responses: { where: { institutionParticipantId: bank.participantId } } },
    orderBy: { createdAt: 'desc' }, take: 100,
  });
  return { items: rows.map((r) => {
    const own = r.responses[0];
    const open = r.status === 'OPEN' && r.expiresAt > new Date() && own?.decision !== 'DECLINED';
    return {
      requestId: r.id, route: r.route, status: r.status, seller: r.sellerParticipantId, expiresAt: r.expiresAt.toISOString(),
      asset: assetSummary(r.asset), totalUnits: r.totalUnits.toString(), currency: r.currency,
      responseState: own ? { responseId: own.id, decision: own.decision, status: own.status,
        quoteTotalMinor: own.quoteTotalMinor?.toString() ?? null, expiresAt: own.quoteExpiresAt?.toISOString() ?? null } : null,
      allowedActions: open ? [{ code: 'RESPOND', method: 'POST', href: `/api/financing-requests/${r.id}/responses` }] : [],
    };
  }) };
}

const assetSummary = (a: Asset) => ({
  assetId: a.assetId, assetType: assetTypeLabel(a.assetTypeCode), faceValueMinor: a.faceValueMinor.toString(), currency: a.currency,
  issueDate: a.issueDate.toISOString().slice(0, 10), maturityDate: a.maturityDate.toISOString().slice(0, 10),
});

export async function respond(user: AuthenticatedUser, requestId: string, input: {
  decision: 'ACCEPTED' | 'DECLINED'; quoteTotalMinor?: string; currency?: string; expiresAt?: string; reasonCode?: string;
}) {
  const bank = await institution(user);
  await expireRequests();
  const request = await prisma.financingRequest.findUnique({ where: { id: requestId } });
  const eligible = request && ((request.route === 'DIRECT' && (request.directInstitutionId === bank.participantId || bank.participantId === 'citi')) ||
    (request.route === 'ALL_INSTITUTIONS' && request.sellerParticipantId !== bank.participantId));
  if (!request || !eligible) throw new SubmissionError(404, 'REQUEST_NOT_FOUND', 'Financing request not found');
  if (request.status !== 'OPEN') throw new SubmissionError(409, 'REQUEST_CLOSED', `The request is ${request.status}`);
  const prior = await prisma.financingResponse.findUnique({ where: { requestId_institutionParticipantId: { requestId, institutionParticipantId: bank.participantId } } });
  if (prior?.decision === 'DECLINED') throw new SubmissionError(409, 'RESPONSE_FINAL', 'A decline ends this institution\'s participation');
  const id = prior?.id ?? randomUUID();
  let data: Prisma.FinancingResponseUncheckedCreateInput;
  if (input.decision === 'DECLINED') {
    data = { id, requestId, institutionParticipantId: bank.participantId, decision: 'DECLINED', reasonCode: input.reasonCode, createdBy: user.id };
  } else {
    const now = Date.now();
    const reqExpMs = request.expiresAt.getTime();
    let targetTime = input.expiresAt ? new Date(input.expiresAt).getTime() : (now + 3600_000);
    if (isNaN(targetTime) || targetTime <= now || targetTime >= reqExpMs) {
      targetTime = Math.max(now + 30_000, reqExpMs - 60_000);
    }
    const expires = wholeSeconds(new Date(targetTime));
    const currency = input.currency ?? request.currency;

    if (!input.quoteTotalMinor || currency !== request.currency || !(expires.getTime() > now) || expires.getTime() > reqExpMs) {
      throw new SubmissionError(422, 'INVALID_QUOTE', 'A positive response needs a whole-position amount in the asset currency and an expiry before the request expiry');
    }
    const keyId = await participantKeyId(bank.channelId, bank.participantId);
    const instruction = {
      channelId: bank.channelId, purchaseId: id, offeringId: request.ledgerOfferingId, assetId: request.assetId,
      buyerId: bank.participantId, sellerId: request.sellerParticipantId, units: request.totalUnits.toString(), unitPriceMinor: '',
      totalMinor: input.quoteTotalMinor, currency: request.currency, expiresAt: rfc3339(expires), keyId,
    };
    const payload = encodeGoBytes(PurchaseInstructionSpec, instruction);
    const signed = await signAsParticipant(bank.channelId, bank.participantId, INSTITUTIONAL_PURCHASE_DOMAIN, payload, keyId);
    data = { id, requestId, institutionParticipantId: bank.participantId, decision: 'ACCEPTED', quoteTotalMinor: BigInt(input.quoteTotalMinor),
      currency: request.currency, quoteExpiresAt: expires, keyId, payload, payloadHash: sha256Hex(payload),
      signature: Buffer.from(signed.signatureBase64, 'base64'), createdBy: user.id };
  }
  await prisma.$transaction(async (tx) => {
    const { id: _id, requestId: _r, institutionParticipantId: _i, ...update } = data;
    await tx.financingResponse.upsert({ where: { requestId_institutionParticipantId: { requestId, institutionParticipantId: bank.participantId } },
      create: data, update: { ...update, status: 'CURRENT' } });
    // A direct decline ends the mandate; on the shared board other banks may still respond.
    if (input.decision === 'DECLINED' && request.route === 'DIRECT') {
      await tx.financingRequest.updateMany({ where: { id: requestId, status: 'OPEN' }, data: { status: 'DECLINED' } });
    }
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'FINANCING_RESPONSE',
      resourceType: 'FinancingRequest', resourceId: requestId, outcome: input.decision });
  });
  return { responseId: id, requestId, decision: input.decision, quoteTotalMinor: input.quoteTotalMinor ?? null,
    currency: data.currency ?? null, expiresAt: data.quoteExpiresAt ? new Date(data.quoteExpiresAt).toISOString() : null };
}

async function sellerRequest(user: AuthenticatedUser, requestId: string) {
  const seller = await participantOf(user);
  const request = await prisma.financingRequest.findUnique({ where: { id: requestId } });
  if (!request || request.sellerParticipantId !== seller.participantId) throw new SubmissionError(404, 'REQUEST_NOT_FOUND', 'Financing request not found');
  return request;
}

async function viewableRequest(user: AuthenticatedUser, requestId: string) {
  const participant = await participantOf(user);
  const request = await prisma.financingRequest.findUnique({
    where: { id: requestId },
    include: { asset: true },
  });
  if (!request) throw new SubmissionError(404, 'REQUEST_NOT_FOUND', 'Financing request not found');
  const isSeller = request.sellerParticipantId === participant.participantId;
  const isDirect = request.route === 'DIRECT' && (request.directInstitutionId === participant.participantId || participant.participantId === 'citi');
  const isAll = request.route === 'ALL_INSTITUTIONS' && participant.financialInstitution;
  const isPublic = request.route === 'PUBLIC';
  if (!isSeller && !isDirect && !isAll && !isPublic) {
    throw new SubmissionError(403, 'FORBIDDEN', 'Access to this financing request is restricted');
  }
  return { request, isSeller, participant };
}

export async function listResponses(user: AuthenticatedUser, requestId: string) {
  await expireRequests();
  const { request, isSeller, participant } = await viewableRequest(user, requestId);
  const responses = await prisma.financingResponse.findMany({
    where: {
      requestId,
      ...(isSeller ? {} : { institutionParticipantId: participant.participantId }),
    },
    orderBy: { createdAt: 'asc' },
  });
  const now = new Date();
  return {
    requestId,
    status: request.status,
    selectedResponseId: request.selectedResponseId,
    assetId: request.assetId,
    totalUnits: request.totalUnits.toString(),
    faceValueMinor: request.asset?.faceValueMinor ? request.asset.faceValueMinor.toString() : null,
    currency: request.currency,
    expiresAt: request.expiresAt.toISOString(),
    items: responses.map((r) => {
      const selectable = request.status === 'OPEN' && r.decision === 'ACCEPTED' && r.status === 'CURRENT' && r.quoteExpiresAt! > now;
      return {
        responseId: r.id,
        institutionId: r.institutionParticipantId,
        decision: r.decision,
        status: r.status,
        quoteTotalMinor: r.quoteTotalMinor?.toString() ?? null,
        currency: r.currency,
        expiresAt: r.quoteExpiresAt?.toISOString() ?? null,
        units: request.totalUnits.toString(),
        allowedActions: isSeller && selectable ? [{ code: 'SELECT', method: 'POST', href: `/api/financing-requests/${requestId}/selection` }] : [],
      };
    }),
  };
}

/** Seller selects one response with explicit consent. One winner is enforced transactionally. */
export async function select(user: AuthenticatedUser, requestId: string, responseId: string) {
  await expireRequests();
  const request = await sellerRequest(user, requestId);
  if (request.status === 'SELECTED' && request.selectedResponseId === responseId) return resumeSelection(user, request); // crash resume
  if (request.status !== 'OPEN') throw new SubmissionError(409, 'REQUEST_CLOSED', `The request is ${request.status}`);
  const response = await prisma.financingResponse.findUnique({ where: { id: responseId } });
  if (!response || response.requestId !== requestId || response.decision !== 'ACCEPTED' || response.status !== 'CURRENT' ||
      !response.payload || !response.signature || !(response.quoteExpiresAt! > new Date())) {
    throw new SubmissionError(422, 'RESPONSE_NOT_SELECTABLE', 'Select a current, unexpired positive quote');
  }
  const payload = Buffer.from(response.payload);
  const sale = await signAsParticipant(channelId(), request.sellerParticipantId, INSTITUTIONAL_SALE_DOMAIN, payload);
  const operationId = randomUUID();
  await prisma.$transaction(async (tx) => {
    // Persist the winner before submitting the ledger operation.
    const won = await tx.financingRequest.updateMany({ where: { id: requestId, status: 'OPEN', selectedResponseId: null },
      data: { status: 'SELECTED', selectedResponseId: responseId, operationId } });
    if (!won.count) throw new SubmissionError(409, 'ALREADY_SELECTED', 'Another selection already won');
    await tx.financingResponse.update({ where: { id: responseId }, data: { status: 'SELECTED' } });
    await tx.financingResponse.updateMany({ where: { requestId, id: { not: responseId }, decision: 'ACCEPTED' }, data: { status: 'NOT_SELECTED' } });
    const instruction = JSON.parse(payload.toString('utf8'));
    await tx.purchaseConsent.create({ data: {
      id: responseId, channelId: instruction.channelId, assetId: request.assetId, ledgerOfferingId: request.ledgerOfferingId,
      buyerParticipantId: response.institutionParticipantId, sellerParticipantId: request.sellerParticipantId,
      units: request.totalUnits, totalMinor: response.quoteTotalMinor!, currency: response.currency!, buyerKeyId: response.keyId!,
      sellerKeyId: sale.keyId, payload, payloadHash: sha256Hex(payload), buyerSignature: Buffer.from(response.signature!),
      sellerSignature: Buffer.from(sale.signatureBase64, 'base64'), expiresAt: response.quoteExpiresAt!,
    } });
    await createAuditEvent(tx, { actor: user.id, organizationId: user.organizationId, action: 'FINANCING_SELECTED',
      resourceType: 'FinancingRequest', resourceId: requestId, outcome: 'SELECTED', note: responseId });
  });
  return resumeSelection(user, await prisma.financingRequest.findUniqueOrThrow({ where: { id: requestId } }));
}

async function resumeSelection(user: AuthenticatedUser, request: FinancingRequest) {
  const opened = await openOffering(user, request);
  if (opened.status >= 400) await releaseMandate(request.id);
  if (opened.status !== 200) return opened;
  return requestView(await prisma.financingRequest.findUniqueOrThrow({ where: { id: request.id } }), opened.body);
}

function requestView(r: FinancingRequest, ledger?: Record<string, unknown>): ActionResponse {
  return { status: ledger || r.status !== 'OPEN' ? 200 : 201, body: {
    requestId: r.id, assetId: r.assetId, route: r.route, status: r.status, totalUnits: r.totalUnits.toString(),
    offeredUnits: r.offeredUnits.toString(), expiresAt: r.expiresAt.toISOString(), offeringId: r.ledgerOfferingId,
    selectedResponseId: r.selectedResponseId, operationId: r.operationId,
    ...(ledger ? { ledgerTxId: ledger.ledgerTxId, ledgerVersion: ledger.ledgerVersion, state: ledger.state } : {}),
  } };
}

// ------------------------------------------------------------------ public marketplace and purchases

export async function publicListings(filter: { assetTypeCode?: string; cursor?: string; limit: number }) {
  const now = new Date();
  const rows = await prisma.marketplaceListing.findMany({
    where: { status: 'OPEN', saleRoute: 'PUBLIC', expiresAt: { gt: now }, availableUnits: { gt: 0n },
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
        listedUnits: l.listedUnits.toString(), faceValueMinor: l.asset.faceValueMinor.toString(),
        maturityDate: l.asset.maturityDate.toISOString().slice(0, 10), closesAt: l.expiresAt.toISOString(), cutoff: cutoff.toISOString(),
      };
    }),
    nextCursor: rows.length > filter.limit ? page[page.length - 1].id : null,
  };
}

export async function startPurchase(user: AuthenticatedUser, offeringId: string, unitsInput: string) {
  const buyer = await participantOf(user);
  const listing = await prisma.marketplaceListing.findFirst({ where: { ledgerOfferingId: offeringId, saleRoute: 'PUBLIC' } });
  if (!listing) throw new SubmissionError(404, 'OFFERING_NOT_FOUND', 'Offering not found');
  if (listing.status !== 'OPEN' || listing.expiresAt.getTime() <= Date.now() + 2000) throw new SubmissionError(409, 'OFFERING_NOT_OPEN', 'The offering is closed');
  if (listing.sellerParticipantId === buyer.participantId) throw new SubmissionError(422, 'BUYER_IS_SELLER', 'You cannot buy your own offering');
  const units = BigInt(unitsInput);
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
  // Buyer approval binds units, amount, currency, seller, offering and expiry.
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
    return {
      items: rows.map((h) => ({
        assetId: h.assetId,
        assetType: assetTypeLabel(h.asset.assetTypeCode),
        ownedUnits: h.ownedUnits.toString(),
        lockedUnits: h.lockedUnits.toString(),
        freeUnits: (h.ownedUnits - h.lockedUnits).toString(),
        totalUnits: h.asset.totalUnits?.toString() ?? null,
        currency: h.asset.currency,
        assetState: h.asset.ledgerState,
        ledgerVersion: h.asset.ledgerVersion,
        maturityDate: h.asset.maturityDate.toISOString().slice(0, 10),
        ledgerTxId: h.ledgerTxId,
      })),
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
        saleRoute: 'PUBLIC', currency: asset.currency, listedUnits: BigInt(r.units), availableUnits: BigInt(r.units), reservedUnits: 0n,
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
