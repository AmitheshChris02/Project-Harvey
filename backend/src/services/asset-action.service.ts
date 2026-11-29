import type { Response } from 'express';
import type { Asset, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { getGatewayConnection } from '../integrations/drunix/gateway';
import { loadDemoSigner } from '../integrations/signing/demo-pem.adapter';
import { encodeGoBytes, type Spec } from '../lib/canonical/go-json';
import { actionPayloadSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { z } from 'zod';
import type { AuthenticatedUser } from '../types';

export async function submitAssetAction(options: {
  res: Response; user: AuthenticatedUser; asset: Asset; participantId: string;
  type: string; fn: string; spec: Spec; keyId: Parameters<typeof loadDemoSigner>[0];
  request: { operationId: string } & Prisma.InputJsonObject; terms: Prisma.InputJsonObject;
  projection: (proofHash: string, txId: string, date: Date) => Prisma.AssetUpdateInput;
}) {
  const { res, user, asset, participantId, type, fn, spec, keyId, request, terms, projection } = options;
  const { operationId } = request;
  const ledger = await getGatewayConnection();
  if (ledger.channelId !== asset.ledgerChannel) throw new Error('Mismatched ledger channel');
  const signer = await loadDemoSigner(keyId);
  const bytes = encodeGoBytes(actionPayloadSpec(spec), {
    channelId: ledger.channelId, action: fn, keyId, request,
  });
  const approval = { keyId, signatureBase64: signer.sign('harvey.asset-action.v1', bytes) };
  const proof = Buffer.from(JSON.stringify(approval));
  const idempotencyKey = `${type}:${asset.assetId}:${asset.ledgerVersion}`;
  const operation = await prisma.businessTransaction.upsert({
    where: { idempotencyKey }, update: {},
    create: { id: operationId, type, reference: operationId, assetId: asset.assetId,
      idempotencyKey, counterparties: [participantId, asset.originatorParticipantId],
      currency: asset.currency, workflowState: 'PENDING', cachedResponse: { request, approval, terms } },
  });
  if (operation.id !== operationId) {
    res.status(409).json({ error: { code: 'ASSET_ACTION_EXISTS', operationId: operation.id } }); return;
  }
  const attempt = await prisma.ledgerTransaction.create({ data: {
    businessTransactionId: operationId, assetId: asset.assetId, transactionFunction: `AssetContract:${fn}`,
    channelId: ledger.channelId, chaincodeName: process.env.DRUNIX_CHAINCODE ?? 'trusted-asset',
    submittingOrg: user.organizationId, submittedByUserId: user.id, attempt: 1,
    idempotencyKey: operationId, submissionStatus: 'IN_FLIGHT', submittedAt: new Date(),
  } });
  const outcome = await ledger.submit({ identity: 'relay', contract: 'AssetContract', fn,
    args: [JSON.stringify(request)], transient: { actionApproval: proof },
    beforeSubmit: async (txId) => { await prisma.ledgerTransaction.update({ where: { id: attempt.id }, data: { ledgerTransactionId: txId } }); },
  });
  if (outcome.outcome !== 'VALID') {
    const unknown = outcome.outcome === 'UNKNOWN';
    await prisma.$transaction([
      prisma.ledgerTransaction.update({ where: { id: attempt.id }, data: {
        ledgerTransactionId: outcome.txId, commitStatus: outcome.outcome, errorMessage: outcome.message,
        validationCode: unknown ? undefined : outcome.code,
      } }),
      prisma.businessTransaction.update({ where: { id: operationId }, data: { workflowState: unknown ? 'PENDING' : 'REJECTED' } }),
    ]);
    res.status(unknown ? 202 : 409).json({ operationId, status: outcome.outcome, message: outcome.message }); return;
  }
  const result = z.object({ assetId: z.literal(asset.assetId), ledgerVersion: z.string(), state: z.string() })
    .parse(JSON.parse(outcome.payload.toString('utf8')));
  const confirmedAt = new Date();
  await prisma.$transaction([
    prisma.asset.update({ where: { assetId: asset.assetId }, data: {
      ledgerState: result.state, ledgerVersion: result.ledgerVersion, ledgerTxId: outcome.txId,
      ...projection(sha256Hex(proof), outcome.txId, confirmedAt),
    } }),
    prisma.ledgerTransaction.update({ where: { id: attempt.id }, data: {
      ledgerTransactionId: outcome.txId, submissionStatus: 'SUBMITTED', commitStatus: 'VALID', committedAt: confirmedAt,
    } }),
    prisma.businessTransaction.update({ where: { id: operationId }, data: { workflowState: 'COMPLETED',
      events: { create: { action: type, actor: user.id } } } }),
  ]);
  res.json({ ...result, operationId, ledgerTxId: outcome.txId, terms });
}

