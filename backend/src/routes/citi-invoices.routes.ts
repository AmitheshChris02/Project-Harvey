import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { handle } from '../controllers/submission.controller';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { originatorScope, SubmissionError } from '../services/submission.service';
import { submitAssetAction } from '../services/asset-action.service';
import { AnchorValuationSpec, RecordVerificationSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import type { AuthenticatedUser } from '../types';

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
const valuation = version.extend({
  amountMinor: positive,
  minUnits: positive,
  maxUnits: positive,
  unitPriceMinor: positive,
}).strict();

async function citiInvoice(user: AuthenticatedUser, assetId: string, expectedVersion: string, state: string) {
  const scope = await originatorScope(user);
  if (scope.originatorParticipantId !== 'citi') throw new SubmissionError(403, 'NOT_CUSTODIAN', 'Citi Operations access is required');
  if (process.env.HARVEY_DEMO_SIGNING !== 'true' || process.env.NODE_ENV === 'production') {
    throw new SubmissionError(503, 'CUSTODIAN_SIGNING_UNAVAILABLE', 'The local Citi signer is disabled');
  }
  const asset = await prisma.asset.findFirst({
    where: { assetId, ledgerChannel: scope.channelId, assetTypeCode: 'INVOICE' },
    include: { attestations: true },
  });
  if (!asset) throw new SubmissionError(404, 'ASSET_NOT_FOUND', 'Invoice asset not found');
  if (asset.ledgerState !== state || asset.ledgerVersion !== expectedVersion) {
    throw new SubmissionError(409, 'STALE_ASSET', 'Reload the invoice and check its state and ledger version');
  }
  return asset;
}

router.use(authenticate, authorize('operations:verification'));

router.post<{ id: string }>('/:id/verification', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { expectedLedgerVersion, answers, reasonCode } = verification.parse(req.body);
    const asset = await citiInvoice(user, req.params.id, expectedLedgerVersion, 'AWAITING_CUSTODIAN_VERIFICATION');
    const operationId = randomUUID();
    const decision = Object.values(answers).every(Boolean) ? 'PASSED' : 'FAILED';
    const keyId = 'citi-custody';
    const terms = { answers, decision, ...(reasonCode ? { reasonCode } : {}) };
    await submitAssetAction({
      res, user, asset, participantId: 'citi', type: gateCode, fn: 'RecordVerification', spec: RecordVerificationSpec, keyId, terms,
      request: { operationId, assetId: asset.assetId, expectedLedgerVersion, gateCode, decision,
        documentHash: asset.documentHash, evidenceHash: sha256Hex(JSON.stringify(terms)), ...(reasonCode ? { reasonCode } : {}) },
      projection: (proofHash, ledgerTxId, recordedAt) => ({
        attestations: { create: { gateCode, operationId, decision, signerKeyId: keyId, proofHash, reasonCode, ledgerTxId, recordedAt } },
      }),
    });
  } catch (error) { handle(error, res, next); }
});

router.post<{ id: string }>('/:id/valuation', async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { expectedLedgerVersion, ...terms } = valuation.parse(req.body);
    const asset = await citiInvoice(user, req.params.id, expectedLedgerVersion, 'AWAITING_VALUATION');
    const amount = BigInt(terms.amountMinor);
    if (amount >= asset.faceValueMinor || BigInt(terms.minUnits) > BigInt(terms.maxUnits) ||
        BigInt(terms.maxUnits) * BigInt(terms.unitPriceMinor) > amount) {
      throw new SubmissionError(422, 'INVALID_VALUATION', 'Valuation must be below face value, minimum units must fit within maximum units, and maximum units at the unit price must fit within the valuation');
    }
    const verification = asset.attestations.find((item) => item.gateCode === gateCode && item.decision === 'PASSED');
    if (!verification) throw new SubmissionError(409, 'VERIFICATION_REQUIRED', 'A confirmed Citi verification is required');
    const operationId = randomUUID();
    const keyId = 'citi-valuation';
    const signedTerms = { ...terms, currency: asset.currency };
    await submitAssetAction({
      res, user, asset, participantId: 'citi', type: 'CUSTODIAN_VALUATION', fn: 'AnchorValuation', spec: AnchorValuationSpec, keyId, terms: signedTerms,
      request: { operationId, assetId: asset.assetId, expectedLedgerVersion, valuationId: operationId,
        custodianAttestationId: verification.operationId, ...signedTerms,
        calculationHash: sha256Hex(JSON.stringify(signedTerms)) },
      projection: (proofHash, ledgerTxId, recordedAt) => ({
        valuations: { create: { valuationId: operationId, amountMinor: amount, currency: asset.currency,
          minUnits: BigInt(terms.minUnits), maxUnits: BigInt(terms.maxUnits), unitPriceMinor: BigInt(terms.unitPriceMinor),
          signerKeyId: keyId, proofHash, ledgerTxId, recordedAt } },
      }),
    });
  } catch (error) { handle(error, res, next); }
});

export default router;
