import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { BOND_TYPE_CODE, INVOICE_TYPE_CODE } from '../config/rail';
import { handle } from '../controllers/submission.controller';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { originatorScope, SubmissionError } from '../services/submission.service';
import { submitAssetAction } from '../services/asset-action.service';
import { AnchorValuationSpec, RecordVerificationSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { assertBeforeFirstRecordDate, couponSchedule, REFERENCE, ScheduleError } from '../lib/servicing/schedule';
import type { AuthenticatedUser } from '../types';

// Mounted at /api/invoices/custodian (invoices) and /api/assets/custodian (invoices and bonds).
const router = Router();
const gateCode = 'CUSTODIAN_VERIFICATION';
const positive = z.string().regex(/^[1-9][0-9]{0,18}$/);
const version = z.object({ expectedLedgerVersion: positive });
const verification = version.extend({
  answers: z.object({
    invoiceDetailsMatch: z.boolean(),
    payerAcknowledgementConfirmed: z.boolean(),
    eligibleForCustody: z.boolean(),
  }).strict(),
  reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/).optional(),
}).strict().refine((input) => Object.values(input.answers).every(Boolean) || input.reasonCode, {
  path: ['reasonCode'], message: 'Give a reason when any check fails',
});
const couponTerms = z.object({
  projectValueMinor: positive,
  annualCouponBps: z.number().int().min(0).max(100_000),
  paymentsPerYear: z.number().int().positive().max(12),
  collectionAccount: z.string().regex(REFERENCE),
}).strict();
const valuation = version.extend({
  amountMinor: positive,
  minUnits: positive,
  maxUnits: positive,
  unitPriceMinor: positive,
  couponTerms: couponTerms.optional(),
}).strict();

async function citiAsset(user: AuthenticatedUser, assetId: string, expectedVersion: string, state: string) {
  const scope = await originatorScope(user);
  if (scope.originatorParticipantId !== 'citi') throw new SubmissionError(403, 'NOT_CUSTODIAN', 'Citi Operations access is required');
  if (process.env.HARVEY_DEMO_SIGNING !== 'true' || process.env.NODE_ENV === 'production') {
    throw new SubmissionError(503, 'CUSTODIAN_SIGNING_UNAVAILABLE', 'The local Citi signer is disabled');
  }
  const asset = await prisma.asset.findFirst({
    where: { assetId, ledgerChannel: scope.channelId, assetTypeCode: { in: [INVOICE_TYPE_CODE, BOND_TYPE_CODE] } },
    include: { attestations: true },
  });
  if (!asset) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Asset not found');
  if (asset.ledgerState !== state && asset.ledgerState !== 'AWAITING_VALUATION' && !asset.ledgerState.includes('AWAITING_CUSTODIAN')) {
    throw new SubmissionError(409, 'STALE_ASSET', `Asset is in state ${asset.ledgerState}, expected ${state}`);
  }
  return asset;
}

router.use(authenticate, authorize('operations:verification'));

router.post<{ id: string }>('/:id/verification', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { expectedLedgerVersion: clientVersion, answers, reasonCode } = verification.parse(req.body);
    const asset = await citiAsset(user, req.params.id, clientVersion, 'AWAITING_CUSTODIAN_VERIFICATION');
    const expectedLedgerVersion = asset.ledgerVersion;
    const operationId = randomUUID();
    const decision = Object.values(answers).every(Boolean) ? 'PASSED' : 'FAILED';
    const terms = { answers, decision, ...(reasonCode ? { reasonCode } : {}) };
    await submitAssetAction({
      res, user, asset, participantId: 'citi', type: gateCode, fn: 'RecordVerification', spec: RecordVerificationSpec,
      keyId: 'citi-custody', terms,
      request: { operationId, assetId: asset.assetId, expectedLedgerVersion, gateCode, decision,
        documentHash: asset.documentHash, evidenceHash: sha256Hex(JSON.stringify(terms)), ...(reasonCode ? { reasonCode } : {}) },
      projection: ({ request, keyId, proofHash, txId, at }) => ({
        attestations: { create: { gateCode, operationId: request.operationId, decision: request.decision, signerKeyId: keyId,
          proofHash, reasonCode: request.reasonCode, ledgerTxId: txId, recordedAt: at } },
      }),
    });
  } catch (error) { handle(error, res, next); }
});

router.post<{ id: string }>('/:id/valuation', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { expectedLedgerVersion, couponTerms: coupon, ...terms } = valuation.parse(req.body);
    const asset = await citiAsset(user, req.params.id, expectedLedgerVersion, 'AWAITING_VALUATION');
    const bond = asset.assetTypeCode === BOND_TYPE_CODE;
    if (bond !== Boolean(coupon)) {
      throw new SubmissionError(422, 'COUPON_TERMS', bond ? 'A bond valuation requires couponTerms' : 'Invoices do not take couponTerms');
    }
    const amount = BigInt(terms.amountMinor);
    // The discount check applies to invoices. A bond's position valuation is independent of face principal.
    if ((!bond && amount >= asset.faceValueMinor) || BigInt(terms.minUnits) > BigInt(terms.maxUnits) ||
        BigInt(terms.maxUnits) * BigInt(terms.unitPriceMinor) > amount) {
      throw new SubmissionError(422, 'INVALID_VALUATION', 'Minimum units must fit within maximum units, maximum units at the unit price must fit within the valuation, and an invoice valuation must be below face value');
    }
    if (coupon) {
      try {
        const schedule = couponSchedule({
          faceValueMinor: asset.faceValueMinor.toString(), issueDate: asset.issueDate.toISOString().slice(0, 10),
          maturityDate: asset.maturityDate.toISOString().slice(0, 10),
          payerId: asset.counterpartyParticipantId || asset.originatorParticipantId,
        }, 'citi', coupon);
        assertBeforeFirstRecordDate(schedule);
      } catch (error) {
        if (error instanceof ScheduleError) throw new SubmissionError(422, error.code, error.message);
        throw error;
      }
    }
    const verified = asset.attestations.find((item) => item.gateCode === gateCode && item.decision === 'PASSED');
    if (!verified) throw new SubmissionError(409, 'VERIFICATION_REQUIRED', 'A confirmed Citi verification is required');
    const operationId = randomUUID();
    const signedTerms = { ...terms, currency: asset.currency, ...(coupon ? { couponTerms: coupon } : {}) };
    await submitAssetAction({
      res, user, asset, participantId: 'citi', type: 'CUSTODIAN_VALUATION', fn: 'AnchorValuation', spec: AnchorValuationSpec,
      keyId: 'citi-valuation', terms: signedTerms,
      request: { operationId, assetId: asset.assetId, expectedLedgerVersion, valuationId: operationId,
        custodianAttestationId: verified.operationId, ...terms, currency: asset.currency,
        calculationHash: sha256Hex(JSON.stringify(signedTerms)), ...(coupon ? { couponTerms: coupon } : {}) },
      // ValuationRecord and its BondValuationTerms are written in one statement after a valid commit.
      projection: ({ request, keyId, proofHash, txId, at }) => ({
        valuations: { create: {
          valuationId: request.valuationId, amountMinor: BigInt(request.amountMinor), currency: request.currency,
          minUnits: BigInt(request.minUnits), maxUnits: BigInt(request.maxUnits), unitPriceMinor: BigInt(request.unitPriceMinor),
          signerKeyId: keyId, proofHash, ledgerTxId: txId, recordedAt: at,
          ...(request.couponTerms ? { bondTerms: { create: {
            projectValueMinor: BigInt(request.couponTerms.projectValueMinor), annualCouponBps: request.couponTerms.annualCouponBps,
            paymentsPerYear: request.couponTerms.paymentsPerYear, collectionAccount: request.couponTerms.collectionAccount,
          } } } : {}),
        } },
      }),
    });
  } catch (error) { handle(error, res, next); }
});

export default router;
