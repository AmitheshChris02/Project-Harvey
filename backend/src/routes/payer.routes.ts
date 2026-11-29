import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { handle } from '../controllers/submission.controller';
import { originatorScope } from '../services/submission.service';
import { RecordVerificationSpec } from '../lib/canonical/specs';

import { submitAssetAction } from '../services/asset-action.service';

const router = Router();
router.use(authenticate, authorize('invoices:acknowledge'));

const decisionInput = z.object({
  decision: z.enum(['ACKNOWLEDGED', 'DISPUTED']),
  expectedLedgerVersion: z.string().regex(/^[1-9][0-9]*$/),
  reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/).optional(),
}).strict().refine((input) => input.decision !== 'DISPUTED' || input.reasonCode, {
  path: ['reasonCode'], message: 'A dispute requires a reason code',
});
const gateCode = 'PAYER_ACKNOWLEDGEMENT';
// Accept both states: REGISTERED (freshly minted, Drunix sets this) and the
// explicit AWAITING_PAYER_ACKNOWLEDGEMENT state that the ledger transitions to
// once it has set the counterparty.  Either requires Tata's acknowledgement.
const PAYER_ACK_STATES = ['AWAITING_PAYER_ACKNOWLEDGEMENT', 'REGISTERED'] as const;

router.get('/', async (req, res, next) => {
  try {
    const scope = await originatorScope((req as any).user);
    const items = await prisma.asset.findMany({
      where: { ledgerChannel: scope.channelId, counterpartyParticipantId: scope.originatorParticipantId, assetTypeCode: 'INVOICE' },
      select: { assetId: true, ledgerState: true, ledgerVersion: true, documentHash: true, faceValueMinor: true,
        currency: true, maturityDate: true, originatorParticipantId: true, attestations: true },
      orderBy: { registeredAt: 'desc' },
    });
    res.json({ items: items.map((asset) => ({ ...asset, faceValueMinor: asset.faceValueMinor?.toString() })) });
  } catch (error) { handle(error, res, next); }
});

router.post('/:id/decision', async (req, res, next) => {
  try {
    const user = (req as any).user;
    const scope = await originatorScope(user);
    const input = decisionInput.parse(req.body);
    const asset = await prisma.asset.findFirst({ where: { assetId: req.params.id, ledgerChannel: scope.channelId,
      counterpartyParticipantId: scope.originatorParticipantId, assetTypeCode: 'INVOICE' } });
    if (!asset) { res.status(404).json({ error: { code: 'ASSET_NOT_FOUND' } }); return; }
    if (!PAYER_ACK_STATES.includes(asset.ledgerState as any) || asset.ledgerVersion !== input.expectedLedgerVersion) {
      res.status(409).json({ error: { code: 'STALE_ASSET' } }); return;
    }
    if (scope.originatorParticipantId !== 'tata' || process.env.HARVEY_DEMO_SIGNING !== 'true' || process.env.NODE_ENV === 'production') {
      res.status(503).json({ error: { code: 'PAYER_DEMO_SIGNING_UNAVAILABLE' } }); return;
    }
    const operationId = randomUUID();
    const keyId = 'tata-signing';
    await submitAssetAction({
      res, user, asset, participantId: scope.originatorParticipantId, type: 'PAYER_DECISION',
      fn: 'RecordVerification', spec: RecordVerificationSpec, keyId, terms: input,
      request: { operationId, assetId: asset.assetId, gateCode, documentHash: asset.documentHash, ...input },
      projection: ({ request, keyId: signerKeyId, proofHash, txId, at }) => ({
        attestations: { create: { gateCode, operationId: request.operationId, decision: request.decision, signerKeyId,
          proofHash, reasonCode: request.reasonCode, ledgerTxId: txId, recordedAt: at } },
      }),
    });
  } catch (error) { handle(error, res, next); }
});

export default router;
