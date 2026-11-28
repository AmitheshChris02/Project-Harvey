// Signed owner actions on a registered asset (plan sections 7.2 and 8). One flow for all of them:
// challenge over the exact harvey.asset-action.v1 payload → approval → tracked ledger operation →
// projection. Covers payer and custodian gates, valuation, valuation decision, opening and closing
// offerings, and resale listings.
import { Prisma, type LedgerOperation, type SigningChallenge } from '@prisma/client';
import type { AppConfig } from '../config/env';
import { CUSTODIAN_PARTICIPANT_ID, definitionFor } from '../config/ledger-catalog';
import { freeUnits, previewOffering } from '../domain/offering.rules';
import { asset as assetCalls } from '../integrations/drunix/calls';
import type { LedgerAsset, LedgerHolding, WriteResult } from '../integrations/drunix/types';
import { encodeGoBytes, type Spec } from '../lib/canonical/go-json';
import * as specs from '../lib/canonical/specs';
import { toHttp, toJson, type Db, type Tx } from '../lib/db';
import { requireParticipant, requirePermission, type Actor } from '../lib/http/actor';
import { AppError, conflict, forbidden, notFound, unprocessable } from '../lib/http/errors';
import { uuid } from '../lib/ids';
import { isDigestHex, isRuleCode } from '../lib/ledger/patterns';
import { QuantityError, parseQuantity } from '../lib/money';
import { isRfc3339Seconds } from '../lib/time';
import { recordTransition } from '../repositories/workflow-event.repository';
import { query } from '../integrations/drunix/calls';
import type { Approval, ChallengeService } from './challenge.service';
import type { LedgerOperationService } from './ledger-operation.service';
import type { ProjectionService } from './projection.service';

export const ASSET_ACTION_DOMAIN = 'harvey.asset-action.v1';

export type ActionCode =
  | 'PAYER_DECISION'
  | 'CUSTODIAN_DECISION'
  | 'RECORD_VALUATION'
  | 'VALUATION_DECISION'
  | 'OPEN_OFFERING'
  | 'CLOSE_OFFERING'
  | 'CREATE_RESALE';

const ACTIONS: Record<ActionCode, { fn: string; spec: Spec }> = {
  PAYER_DECISION: { fn: 'RecordVerification', spec: specs.RecordVerificationSpec },
  CUSTODIAN_DECISION: { fn: 'RecordVerification', spec: specs.RecordVerificationSpec },
  RECORD_VALUATION: { fn: 'AnchorValuation', spec: specs.AnchorValuationSpec },
  VALUATION_DECISION: { fn: 'RecordValuationDecision', spec: specs.ValuationDecisionSpec },
  OPEN_OFFERING: { fn: 'OpenOffering', spec: specs.OpenOfferingSpec },
  CLOSE_OFFERING: { fn: 'CloseOffering', spec: specs.CloseOfferingSpec },
  CREATE_RESALE: { fn: 'CreateResaleListing', spec: specs.ResaleListingSpec },
};

const MARKETABLE = new Set(['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING']);

type Built = {
  owner: string;
  request: Record<string, unknown>;
  display: Record<string, unknown>;
  /** Extra data stored with the challenge for creating records at approval. */
  extra?: Record<string, unknown>;
};

type Deps = {
  db: Db;
  config: AppConfig;
  challenges: ChallengeService;
  ledgerOps: LedgerOperationService;
  projections: ProjectionService;
};

const strip = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== ''));

export class AssetActionService {
  constructor(private readonly deps: Deps) {
    deps.ledgerOps.onCommit('assetAction.committed', (tx, op, result) => this.onCommitted(tx, op, result as WriteResult));
    deps.ledgerOps.onReject('assetAction.rejected', (tx, op, code) => this.onRejected(tx, op, code));
  }

  private get db() {
    return this.deps.db;
  }

  /** Organization IDs that may see events for an asset (parties and custodian). */
  async visibleTo(assetId: string, extraParticipants: string[] = []): Promise<string[]> {
    const asset = await this.db.asset.findUnique({ where: { assetId } });
    const participants = [asset?.originatorParticipantId, asset?.counterpartyParticipantId, CUSTODIAN_PARTICIPANT_ID, ...extraParticipants].filter(Boolean) as string[];
    const orgs = await this.db.organization.findMany({ where: { ledgerParticipantId: { in: participants } }, select: { id: true } });
    return orgs.map((o) => o.id);
  }

  private async ledgerAsset(assetId: string): Promise<LedgerAsset> {
    const projection = await this.db.asset.findUnique({ where: { assetId } });
    if (!projection || projection.ledgerVersion == null) throw notFound('ASSET_NOT_FOUND');
    const fresh = await this.deps.projections.readAsset(assetId);
    if (!fresh) throw notFound('ASSET_NOT_FOUND');
    return fresh;
  }

  private base(asset: LedgerAsset) {
    return { operationId: uuid(), assetId: asset.assetId, expectedLedgerVersion: asset.ledgerVersion };
  }

  private requireState(asset: LedgerAsset, states: string[]) {
    if (!states.includes(asset.state)) throw conflict('ACTION_NOT_ALLOWED', `Not allowed while the asset is ${asset.state}`);
  }

  private requireReason(decision: string, failing: string[], reasonCode: unknown): string | undefined {
    if (failing.includes(decision)) {
      if (typeof reasonCode !== 'string' || !isRuleCode(reasonCode)) throw unprocessable('REASON_REQUIRED', 'A reasonCode (UPPER_SNAKE) is required');
      return reasonCode;
    }
    if (reasonCode !== undefined && (typeof reasonCode !== 'string' || !isRuleCode(reasonCode))) throw unprocessable('INVALID_REASON_CODE');
    return reasonCode as string | undefined;
  }

  private requireCloseTime(value: unknown): string {
    if (typeof value !== 'string' || !isRfc3339Seconds(value)) throw unprocessable('INVALID_CLOSE_TIME', 'closesAt must be RFC3339 UTC whole seconds');
    if (Date.parse(value) <= Date.now() + 60_000) throw unprocessable('INVALID_CLOSE_TIME', 'closesAt must be at least a minute in the future');
    return value;
  }

  private async requireInstitution(participantId: unknown, code: string): Promise<string> {
    if (typeof participantId !== 'string') throw unprocessable(code);
    const org = await this.db.organization.findUnique({ where: { ledgerParticipantId: participantId } });
    if (!org?.financialInstitution) throw unprocessable('INSTITUTION_REQUIRED', `${participantId} is not an admitted financial institution`);
    return participantId;
  }

  private async build(actor: Actor, asset: LedgerAsset, action: ActionCode, terms: Record<string, unknown>): Promise<Built> {
    const participant = requireParticipant(actor);
    const definition = definitionFor(asset.assetTypeCode);
    if (!definition) throw unprocessable('UNSUPPORTED_ASSET_TYPE');
    switch (action) {
      case 'PAYER_DECISION': {
        requirePermission(actor, 'invoices:acknowledge');
        if (participant !== asset.counterpartyOrgId) throw forbidden('NOT_PAYER', 'Only the payer can acknowledge or dispute');
        this.requireState(asset, ['AWAITING_PAYER_ACKNOWLEDGEMENT']);
        const decision = String(terms.decision);
        if (!['ACKNOWLEDGED', 'DISPUTED'].includes(decision)) throw unprocessable('INVALID_DECISION');
        const reasonCode = this.requireReason(decision, ['DISPUTED'], terms.reasonCode);
        return {
          owner: participant,
          request: strip({ ...this.base(asset), gateCode: 'PAYER_ACKNOWLEDGEMENT', decision, documentHash: asset.documentHash, reasonCode }),
          display: { gate: 'Payer acknowledgement', decision, documentHash: asset.documentHash, faceValueMinor: asset.faceValueMinor },
        };
      }
      case 'CUSTODIAN_DECISION': {
        requirePermission(actor, 'operations:verification');
        if (participant !== definition.workflow.custodianOrgId) throw forbidden('NOT_CUSTODIAN');
        this.requireState(asset, ['AWAITING_CUSTODIAN_VERIFICATION']);
        const decision = String(terms.decision);
        if (!['PASSED', 'FAILED'].includes(decision)) throw unprocessable('INVALID_DECISION');
        const reasonCode = this.requireReason(decision, ['FAILED'], terms.reasonCode);
        if (terms.evidenceHash !== undefined && !(typeof terms.evidenceHash === 'string' && isDigestHex(terms.evidenceHash))) throw unprocessable('INVALID_EVIDENCE_HASH');
        return {
          owner: participant,
          request: strip({ ...this.base(asset), gateCode: 'CUSTODIAN_VERIFICATION', decision, documentHash: asset.documentHash, evidenceHash: terms.evidenceHash, reasonCode }),
          display: { gate: 'Custodian verification', decision, reasonCode },
        };
      }
      case 'RECORD_VALUATION': {
        requirePermission(actor, 'operations:valuation');
        if (participant !== definition.workflow.custodianOrgId) throw forbidden('NOT_CUSTODIAN');
        this.requireState(asset, ['AWAITING_VALUATION']);
        const amount = parseQuantity(String(terms.amountMinor ?? ''));
        if (terms.currency !== undefined && terms.currency !== asset.currency) throw unprocessable('CURRENCY_MISMATCH');
        if (terms.calculationHash !== undefined && !(typeof terms.calculationHash === 'string' && isDigestHex(terms.calculationHash))) throw unprocessable('INVALID_CALCULATION_HASH');
        const valuationId = uuid();
        return {
          owner: participant,
          request: strip({ ...this.base(asset), valuationId, custodianAttestationId: asset.custodianAttestationId, amountMinor: amount.toString(), currency: asset.currency, calculationHash: terms.calculationHash }),
          display: { valuationId, amountMinor: amount.toString(), currency: asset.currency, faceValueMinor: asset.faceValueMinor },
        };
      }
      case 'VALUATION_DECISION': {
        if (participant !== asset.originatorOrgId) throw forbidden('NOT_ORIGINATOR');
        this.requireState(asset, ['AWAITING_VALUATION_DECISION']);
        const decision = String(terms.decision);
        if (!['ACCEPTED', 'REJECTED'].includes(decision)) throw unprocessable('INVALID_DECISION');
        const reasonCode = this.requireReason(decision, [], terms.reasonCode);
        const valuation = await this.db.valuationRecord.findUnique({ where: { id: asset.valuationId ?? '' } });
        return {
          owner: participant,
          request: strip({ ...this.base(asset), valuationId: asset.valuationId, decision, reasonCode }),
          display: { decision, valuationId: asset.valuationId, amountMinor: valuation?.amountMinor.toString() ?? null },
        };
      }
      case 'OPEN_OFFERING': {
        requirePermission(actor, 'assets:offer');
        if (participant !== asset.originatorOrgId) throw forbidden('NOT_ORIGINATOR');
        this.requireState(asset, [...MARKETABLE]);
        if (asset.activeOfferingId) throw conflict('OFFERING_ALREADY_ACTIVE', 'Close the active offering first');
        const mode = String(terms.mode);
        if (mode !== 'PUBLIC' && mode !== 'SINGLE') throw unprocessable('UNSUPPORTED_OFFER_MODE');
        const closesAt = this.requireCloseTime(terms.closesAt);
        const totalUnits = String(terms.totalUnits ?? asset.fixedUnits ?? asset.totalUnits ?? '');
        const offeredUnits = String(terms.offeredUnits ?? totalUnits);
        let inviteeId: string | undefined;
        if (mode === 'SINGLE') {
          inviteeId = await this.requireInstitution(terms.inviteeId, 'INVITEE_REQUIRED');
          if (inviteeId === participant) throw unprocessable('INVALID_SINGLE_OFFER');
        } else if (terms.inviteeId !== undefined) throw unprocessable('INVALID_PUBLIC_OFFER');
        const valuation = asset.valuationId ? await this.db.valuationRecord.findUnique({ where: { id: asset.valuationId } }) : null;
        const preview = previewOffering({
          mode, totalUnits, offeredUnits, faceValueMinor: asset.faceValueMinor,
          minUnits: definition.workflow.minUnits, maxUnits: definition.workflow.maxUnits,
          fixedTotalUnits: asset.fixedUnits || asset.totalUnits || null,
          issueUnitPriceMinor: asset.issueUnitPriceMinor || null,
          valuationAmountMinor: valuation?.amountMinor.toString() ?? null,
        });
        const offeringId = uuid();
        return {
          owner: participant,
          request: strip({ ...this.base(asset), offeringId, valuationId: asset.valuationId, mode, totalUnits, offeredUnits, closesAt, inviteeId }),
          display: { offeringId, mode, closesAt, inviteeId: inviteeId ?? null, ...preview },
          extra: { preview, secondary: false },
        };
      }
      case 'CLOSE_OFFERING': {
        const offeringId = String(terms.offeringId ?? '');
        const offering = await this.db.offering.findUnique({ where: { id: offeringId } });
        if (!offering || offering.assetId !== asset.assetId) throw notFound('OFFERING_NOT_FOUND');
        if (offering.ownerParticipantId !== participant) throw forbidden('NOT_OFFERING_OWNER');
        if (offering.status !== 'OPEN') throw conflict('OFFERING_NOT_OPEN', `Offering is ${offering.status}`);
        return {
          owner: participant,
          request: { ...this.base(asset), offeringId },
          display: { offeringId, availableUnits: offering.availableUnits.toString(), reservedUnits: offering.reservedUnits.toString() },
        };
      }
      case 'CREATE_RESALE': {
        requirePermission(actor, 'marketplace:list');
        if (!MARKETABLE.has(asset.state) || !asset.totalUnits) throw conflict('ACTION_NOT_ALLOWED', 'The asset is not tradable');
        const mode = String(terms.mode);
        if (mode !== 'PUBLIC' && mode !== 'SINGLE') throw unprocessable('UNSUPPORTED_OFFER_MODE');
        const closesAt = this.requireCloseTime(terms.closesAt);
        const units = parseQuantity(String(terms.units ?? ''));
        const total = parseQuantity(asset.totalUnits);
        if (units > total) throw unprocessable('ERR_INVALID_SUPPLY');
        const holding = await this.deps.projections.read<LedgerHolding>(query.readHolding(asset.assetId, participant));
        const free = freeUnits(holding ? { ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits) } : null);
        if (units > free) throw conflict('ERR_INSUFFICIENT_FREE_UNITS', `Only ${free} units are free to list`);
        let unitPriceMinor: string | undefined;
        let dealTotalMinor: string | undefined;
        let inviteeId: string | undefined;
        if (mode === 'PUBLIC') {
          unitPriceMinor = parseQuantity(String(terms.unitPriceMinor ?? '')).toString();
          if (terms.dealTotalMinor !== undefined || terms.inviteeId !== undefined) throw unprocessable('INVALID_PUBLIC_OFFER');
        } else {
          if (units !== total) throw unprocessable('INVALID_SINGLE_OFFER', 'An institutional resale must cover the whole supply');
          dealTotalMinor = parseQuantity(String(terms.dealTotalMinor ?? '')).toString();
          await this.requireInstitution(participant, 'INSTITUTION_REQUIRED');
          inviteeId = await this.requireInstitution(terms.inviteeId, 'INVITEE_REQUIRED');
          if (inviteeId === participant) throw unprocessable('INVALID_SINGLE_OFFER');
        }
        const offeringId = uuid();
        const unitFace = parseQuantity(asset.faceValueMinor) / total;
        return {
          owner: participant,
          request: strip({ ...this.base(asset), offeringId, sellerId: participant, mode, units: units.toString(), unitPriceMinor, dealTotalMinor, inviteeId, closesAt }),
          display: { offeringId, mode, units: units.toString(), unitPriceMinor: unitPriceMinor ?? null, dealTotalMinor: dealTotalMinor ?? null, inviteeId: inviteeId ?? null, closesAt },
          extra: { preview: { totalUnits: total.toString(), offeredUnits: units.toString(), unitFaceMinor: unitFace.toString(), unitPriceMinor: unitPriceMinor ?? null }, secondary: true, dealTotalMinor },
        };
      }
      default:
        throw unprocessable('UNKNOWN_ACTION');
    }
  }

  async createChallenge(actor: Actor, assetId: string, action: ActionCode, terms: Record<string, unknown>) {
    if (!(action in ACTIONS)) throw unprocessable('UNKNOWN_ACTION');
    const asset = await this.ledgerAsset(assetId);
    let built: Built;
    try {
      built = await this.build(actor, asset, action, terms ?? {});
    } catch (error) {
      if (error instanceof QuantityError) throw unprocessable(error.code, 'Invalid quantity or split');
      throw error;
    }
    const keyId = await this.deps.challenges.keyFor(actor, built.owner);
    const { fn, spec } = ACTIONS[action];
    const payload = encodeGoBytes(specs.actionPayloadSpec(spec), { channelId: this.deps.config.DRUNIX_CHANNEL, action: fn, keyId, request: built.request });
    return this.deps.challenges.create(this.db, {
      actor, participantId: built.owner, keyId, domain: ASSET_ACTION_DOMAIN, payload, purpose: 'ASSET_ACTION', action,
      subjectType: 'Asset', subjectId: assetId, context: { request: built.request, extra: built.extra ?? {} }, display: { action, ...built.display },
    });
  }

  private callFor(action: ActionCode, request: Record<string, unknown>, signature: { keyId: string; signatureBase64: string }) {
    switch (action) {
      case 'PAYER_DECISION':
      case 'CUSTODIAN_DECISION':
        return assetCalls.recordVerification(request as never, signature);
      case 'RECORD_VALUATION':
        return assetCalls.anchorValuation(request as never, signature);
      case 'VALUATION_DECISION':
        return assetCalls.recordValuationDecision(request as never, signature);
      case 'OPEN_OFFERING':
        return assetCalls.openOffering(request as never, signature);
      case 'CLOSE_OFFERING':
        return assetCalls.closeOffering(request as never, signature);
      case 'CREATE_RESALE':
        return assetCalls.createResaleListing(request as never, signature);
    }
  }

  /** Accepts a signed approval for one of the allowed actions and queues the ledger operation. */
  async approve(actor: Actor, assetId: string, allowed: ActionCode[], approval: Approval, requestId?: string) {
    const { challenge, signatureBase64 } = await this.deps.challenges.verify(actor, approval, { subjectType: 'Asset', subjectId: assetId, purpose: 'ASSET_ACTION' });
    const action = challenge.action as ActionCode;
    if (!allowed.includes(action)) throw unprocessable('WRONG_ENDPOINT', `Challenge is for ${action}`);
    const { request, extra } = challenge.context as { request: Record<string, unknown>; extra: Record<string, unknown> };
    const projection = await this.db.asset.findUniqueOrThrow({ where: { assetId } });
    if (projection.ledgerVersion?.toString() !== request.expectedLedgerVersion) {
      throw conflict('STALE_ASSET', 'The asset changed since the challenge was created; request a new one');
    }
    const signature = { keyId: challenge.keyId, signatureBase64 };
    const operationId = String(request.operationId);
    const visibleTo = await this.visibleTo(assetId, [actor.participantId ?? '']);
    try {
      await this.db.$transaction(async (tx) => {
        await this.deps.challenges.consume(tx, challenge.id, signatureBase64);
        await this.createRecords(tx, actor, action, request, extra, challenge, signatureBase64, operationId);
        await this.deps.ledgerOps.enqueue(tx, {
          id: operationId,
          call: { identity: 'relay', ...this.callFor(action, request, signature) },
          subjectType: 'Asset',
          subjectId: assetId,
          onCommit: 'assetAction.committed',
          onReject: 'assetAction.rejected',
          context: { action, request, actorUserId: actor.userId, actorOrgId: actor.organizationId, visibleTo },
          createdBy: actor.userId,
        });
        await recordTransition(tx, {
          actor: actor.userId, organizationId: actor.organizationId, action: `${action}_SIGNED`, resourceType: 'Asset', resourceId: assetId,
          previousState: projection.chainState, resultingState: `${action}_PENDING`, visibleTo, requestId,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw conflict('OFFERING_ALREADY_ACTIVE', 'Another offering for this asset is already pending or open');
      }
      throw error;
    }
    return { operationId, status: 'PENDING', statusUrl: `/api/operations/${operationId}`, assetUrl: `/api/assets/${assetId}/ledger` };
  }

  private async createRecords(
    tx: Tx, actor: Actor, action: ActionCode, request: Record<string, unknown>, extra: Record<string, unknown>,
    challenge: SigningChallenge, signatureBase64: string, operationId: string,
  ) {
    const common = { signerKeyId: challenge.keyId, approvalPayload: Buffer.from(challenge.payload), signature: Buffer.from(signatureBase64, 'base64'), ledgerOperationId: operationId, createdBy: actor.userId, updatedBy: actor.userId };
    const assetId = String(request.assetId);
    switch (action) {
      case 'PAYER_DECISION':
      case 'CUSTODIAN_DECISION':
        await tx.assetAttestation.create({
          data: {
            assetId, gateCode: String(request.gateCode), decision: String(request.decision), documentHash: Buffer.from(String(request.documentHash), 'hex'),
            evidenceHash: request.evidenceHash ? Buffer.from(String(request.evidenceHash), 'hex') : null, reasonCode: (request.reasonCode as string) ?? null, ...common,
          },
        });
        return;
      case 'RECORD_VALUATION':
        await tx.valuationRecord.create({
          data: {
            id: String(request.valuationId), assetId, custodianAttestationId: String(request.custodianAttestationId), amountMinor: BigInt(String(request.amountMinor)),
            currency: String(request.currency), calculationHash: request.calculationHash ? Buffer.from(String(request.calculationHash), 'hex') : null, ...common,
          },
        });
        return;
      case 'VALUATION_DECISION':
        await tx.valuationDecision.create({
          data: { valuationId: String(request.valuationId), assetId, decision: String(request.decision), reasonCode: (request.reasonCode as string) ?? null, ...common },
        });
        return;
      case 'OPEN_OFFERING':
      case 'CREATE_RESALE': {
        const preview = extra.preview as { totalUnits: string; offeredUnits: string; unitFaceMinor: string; unitPriceMinor: string | null };
        await tx.offering.create({
          data: {
            id: String(request.offeringId), assetId, ownerParticipantId: String(request.sellerId ?? challenge.participantId),
            valuationId: (request.valuationId as string) ?? null, mode: String(request.mode), secondary: Boolean(extra.secondary), status: 'PENDING_OPEN',
            totalUnits: BigInt(preview.totalUnits), offeredUnits: BigInt(preview.offeredUnits), availableUnits: BigInt(preview.offeredUnits),
            unitFaceMinor: BigInt(preview.unitFaceMinor), unitPriceMinor: preview.unitPriceMinor ? BigInt(preview.unitPriceMinor) : null,
            dealTotalMinor: extra.dealTotalMinor ? BigInt(String(extra.dealTotalMinor)) : null, currency: 'INR',
            inviteeParticipantId: (request.inviteeId as string) ?? null, closesAt: new Date(String(request.closesAt)), ledgerOperationId: operationId,
            createdBy: actor.userId, updatedBy: actor.userId,
          },
        });
        return;
      }
      case 'CLOSE_OFFERING':
        await tx.offering.update({ where: { id: String(request.offeringId) }, data: { closeOperationId: operationId, updatedBy: actor.userId } });
    }
  }

  private async onCommitted(tx: Tx, op: LedgerOperation, result: WriteResult): Promise<void> {
    const { action, request, visibleTo } = op.context as { action: ActionCode; request: Record<string, string>; visibleTo: string[] };
    const assetId = request.assetId;
    const assetData: Prisma.AssetUpdateManyMutationInput = { chainState: result.state, ledgerVersion: BigInt(result.ledgerVersion) };
    switch (action) {
      case 'PAYER_DECISION':
      case 'CUSTODIAN_DECISION': {
        await tx.assetAttestation.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'COMMITTED' } });
        if (action === 'PAYER_DECISION') {
          await tx.invoiceDetail.updateMany({
            where: { assetId },
            data: { acknowledgementStatus: request.decision === 'ACKNOWLEDGED' ? 'ACKNOWLEDGED' : 'DISPUTED', disputeReason: request.reasonCode ?? null },
          });
        } else {
          assetData.verificationStatus = request.decision === 'PASSED' ? 'VERIFIED' : 'REJECTED';
          if (request.decision === 'PASSED') assetData.custodianAttestationId = request.operationId;
        }
        break;
      }
      case 'RECORD_VALUATION':
        await tx.valuationRecord.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'COMMITTED' } });
        assetData.currentValuationId = request.valuationId;
        break;
      case 'VALUATION_DECISION':
        await tx.valuationDecision.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'COMMITTED' } });
        assetData.lifecycleStatus = request.decision === 'ACCEPTED' ? 'VALUATION_ACCEPTED' : 'VALUATION_REJECTED';
        break;
      case 'OPEN_OFFERING':
        await tx.offering.update({ where: { id: request.offeringId }, data: { status: 'OPEN', ledgerVersion: BigInt(result.ledgerVersion) } });
        assetData.activeOfferingId = request.offeringId;
        assetData.totalUnits = BigInt(request.totalUnits);
        assetData.lifecycleStatus = 'OFFERED';
        break;
      case 'CREATE_RESALE':
        await tx.offering.update({ where: { id: request.offeringId }, data: { status: 'OPEN', ledgerVersion: BigInt(result.ledgerVersion) } });
        break;
      case 'CLOSE_OFFERING':
        break;
    }
    await tx.asset.updateMany({ where: { assetId }, data: assetData });
    if (['OPEN_OFFERING', 'CLOSE_OFFERING', 'CREATE_RESALE'].includes(action)) {
      const offering = await tx.offering.findUniqueOrThrow({ where: { id: request.offeringId } });
      await this.deps.projections.queue(tx, { assetId, offeringIds: [offering.id], participantIds: [offering.ownerParticipantId] }, `${op.id}`);
    }
    await recordTransition(tx, {
      actor: 'ledger', organizationId: (op.context as { actorOrgId: string }).actorOrgId, action, resourceType: 'Asset', resourceId: assetId,
      resultingState: result.state, visibleTo, revision: result.ledgerVersion, payload: { operationId: op.id, recordId: result.recordId },
    });
  }

  private async onRejected(tx: Tx, op: LedgerOperation, code: string): Promise<void> {
    const { action, request, visibleTo, actorOrgId } = op.context as { action: ActionCode; request: Record<string, string>; visibleTo: string[]; actorOrgId: string };
    if (action === 'PAYER_DECISION' || action === 'CUSTODIAN_DECISION') await tx.assetAttestation.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'REJECTED' } });
    if (action === 'RECORD_VALUATION') await tx.valuationRecord.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'REJECTED' } });
    if (action === 'VALUATION_DECISION') await tx.valuationDecision.updateMany({ where: { ledgerOperationId: op.id }, data: { status: 'REJECTED' } });
    if (action === 'OPEN_OFFERING' || action === 'CREATE_RESALE') await tx.offering.updateMany({ where: { id: request.offeringId }, data: { status: 'OPEN_FAILED' } });
    await recordTransition(tx, {
      actor: 'ledger', organizationId: actorOrgId, action, resourceType: 'Asset', resourceId: request.assetId, resultingState: `${action}_REJECTED`,
      reasonCode: code, visibleTo, outcome: 'REJECTED', payload: { operationId: op.id },
    });
  }

  // ------------------------------------------------------------------ reads

  async ledgerView(actor: Actor, assetId: string, fresh: boolean) {
    const asset = await this.db.asset.findUnique({ where: { assetId } });
    if (!asset || asset.ledgerVersion == null) throw notFound('ASSET_NOT_FOUND');
    const parties = await this.visibleTo(assetId);
    const holding = actor.participantId ? await this.db.holding.findUnique({ where: { assetId_participantId: { assetId, participantId: actor.participantId } } }) : null;
    const offerings = await this.db.offering.findMany({ where: { assetId, status: { in: ['OPEN', 'CLOSING', 'PENDING_OPEN'] } }, orderBy: { createdAt: 'asc' } });
    const isParty = parties.includes(actor.organizationId) || Boolean(holding && holding.ownedUnits > 0n);
    if (!isParty && offerings.filter((o) => o.status === 'OPEN').length === 0) throw notFound('ASSET_NOT_FOUND');
    const ledger = fresh ? await this.deps.projections.readAsset(assetId) : null;
    if (ledger) await this.deps.projections.refresh({ assetId });
    const valuation = asset.currentValuationId ? await this.db.valuationRecord.findUnique({ where: { id: asset.currentValuationId } }) : null;
    const schedule = await this.db.scheduledPaymentProjection.findMany({ where: { assetId }, orderBy: { dueDate: 'asc' } });
    return toHttp({
      id: asset.assetId,
      assetId: asset.assetId,
      assetTypeCode: asset.assetType,
      status: ledger?.state ?? asset.chainState,
      revision: (ledger?.ledgerVersion ?? asset.ledgerVersion).toString(),
      faceValueMinor: asset.faceValueMinor,
      currency: asset.currency,
      issueDate: asset.issueDate.toISOString().slice(0, 10),
      maturityDate: asset.dueDateOrMaturity.toISOString().slice(0, 10),
      originatorId: asset.originatorParticipantId,
      payerId: asset.counterpartyParticipantId || asset.originatorParticipantId,
      verifiedReference: isParty ? asset.verifiedReference : undefined,
      totalUnits: asset.totalUnits ?? asset.fixedUnits,
      activeOfferingId: asset.activeOfferingId,
      valuation: valuation ? { valuationId: valuation.id, amountMinor: valuation.amountMinor, currency: valuation.currency, status: valuation.status } : null,
      holding: holding ? { ownedUnits: holding.ownedUnits, lockedUnits: holding.lockedUnits } : null,
      offerings: offerings.map((o) => ({ offeringId: o.id, mode: o.mode, secondary: o.secondary, status: o.status, availableUnits: o.availableUnits, unitPriceMinor: o.unitPriceMinor, closesAt: o.closesAt })),
      schedule: schedule.map((p) => ({ paymentId: p.paymentId, kind: p.kind, recordDate: p.recordDate, dueDate: p.dueDate, amountMinor: p.amountMinor, status: p.status })),
      allowedActions: this.allowedActions(actor, asset.chainState ?? '', asset),
    });
  }

  allowedActions(actor: Actor, state: string, asset: { assetId: string; originatorParticipantId: string | null; counterpartyParticipantId: string | null; activeOfferingId: string | null }) {
    const href = `/api/assets/${asset.assetId}/challenges`;
    const action = (code: string) => ({ code, method: 'POST' as const, href });
    const p = actor.participantId;
    const out = [];
    if (state === 'AWAITING_PAYER_ACKNOWLEDGEMENT' && p === asset.counterpartyParticipantId) out.push(action('PAYER_DECISION'));
    if (state === 'AWAITING_CUSTODIAN_VERIFICATION' && p === CUSTODIAN_PARTICIPANT_ID && actor.permissions.includes('operations:verification')) out.push(action('CUSTODIAN_DECISION'));
    if (state === 'AWAITING_VALUATION' && p === CUSTODIAN_PARTICIPANT_ID && actor.permissions.includes('operations:valuation')) out.push(action('RECORD_VALUATION'));
    if (state === 'AWAITING_VALUATION_DECISION' && p === asset.originatorParticipantId) out.push(action('VALUATION_DECISION'));
    if (MARKETABLE.has(state) && p === asset.originatorParticipantId && !asset.activeOfferingId && actor.permissions.includes('assets:offer')) out.push(action('OPEN_OFFERING'));
    if (MARKETABLE.has(state) && actor.permissions.includes('marketplace:list')) out.push(action('CREATE_RESALE'));
    return out;
  }

  async preview(actor: Actor, assetId: string, input: { mode: string; totalUnits?: string; offeredUnits?: string }) {
    const asset = await this.ledgerAsset(assetId);
    const definition = definitionFor(asset.assetTypeCode)!;
    const valuation = asset.valuationId ? await this.db.valuationRecord.findUnique({ where: { id: asset.valuationId } }) : null;
    const totalUnits = input.totalUnits ?? asset.fixedUnits ?? asset.totalUnits ?? '';
    try {
      return previewOffering({
        mode: input.mode === 'SINGLE' ? 'SINGLE' : 'PUBLIC', totalUnits, offeredUnits: input.offeredUnits ?? totalUnits, faceValueMinor: asset.faceValueMinor,
        minUnits: definition.workflow.minUnits, maxUnits: definition.workflow.maxUnits, fixedTotalUnits: asset.fixedUnits || asset.totalUnits || null,
        issueUnitPriceMinor: asset.issueUnitPriceMinor || null, valuationAmountMinor: valuation?.amountMinor.toString() ?? null,
      });
    } catch (error) {
      if (error instanceof QuantityError) throw new AppError(error.code, 422, 'Invalid split for this asset');
      throw error;
    }
  }
}
