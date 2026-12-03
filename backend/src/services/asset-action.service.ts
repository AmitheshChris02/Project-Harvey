import type { Response } from 'express';
import { Prisma, type Asset } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../config/prisma';
import { getGatewayConnection } from '../integrations/drunix/gateway';
import { encodeGoBytes, type Spec } from '../lib/canonical/go-json';
import { actionPayloadSpec } from '../lib/canonical/specs';
import { sha256Hex } from '../lib/crypto/digest';
import { ledgerErrorStatus } from '../lib/ledger/errors';
import type { AuthenticatedUser } from '../types';
import { markCommitted, statusUrl, submitTracked } from './ledger-call.service';
import { participantKeyId, signAsParticipant } from './participant-signer.service';

export const ASSET_ACTION_DOMAIN = 'harvey.asset-action.v1';

type Json = Record<string, any>;
export type ActionContext = {
  request: Json; terms: Json; keyId: string; proofHash: string; txId: string; at: Date;
  result: { assetId: string; ledgerVersion: string; state: string; recordId?: string };
};

export type AssetActionOptions<P = unknown> = {
  user: AuthenticatedUser; asset: Asset;
  /** Participant whose enrolled key signs the action. */
  participantId: string;
  type: string; fn: string; spec: Spec; keyId?: string;
  request: { operationId: string } & Prisma.InputJsonObject; terms: Prisma.InputJsonObject;
  projection: (ctx: ActionContext) => Prisma.AssetUpdateInput;
  /** Ledger reads needed by afterCommit, run after a valid commit and before the database transaction. */
  prepare?: (ctx: ActionContext) => Promise<P>;
  afterCommit?: (tx: Prisma.TransactionClient, ctx: ActionContext, prepared: P) => Promise<void>;
  extraBody?: (ctx: ActionContext, prepared: P) => Json;
};

export type ActionResponse = { status: number; body: Json };

const writeResult = z.object({ assetId: z.string(), ledgerVersion: z.string(), state: z.string(), recordId: z.string().optional() });

/**
 * Signs and submits an owner-approved asset action. A pending operation at the same asset version is
 * reconciled by resubmitting its original signed request (the chaincode replays committed receipts)
 * before any new write is allowed.
 */
export async function executeAssetAction<P>(options: AssetActionOptions<P>): Promise<ActionResponse> {
  const { user, asset, participantId, type, fn, spec, projection } = options;
  const ledger = await getGatewayConnection();
  if (ledger.channelId !== asset.ledgerChannel) throw new Error('Mismatched ledger channel');
  const idempotencyKey = `${type}:${asset.assetId}:${asset.ledgerVersion}`;

  let existing = await prisma.businessTransaction.findUnique({ where: { idempotencyKey } });
  if (existing?.workflowState === 'REJECTED') {
    await prisma.businessTransaction.update({ where: { id: existing.id }, data: { idempotencyKey: `${idempotencyKey}:rejected:${existing.id}` } });
    existing = null;
  }
  if (existing && existing.workflowState !== 'PENDING') {
    return { status: 409, body: { error: { code: 'ASSET_ACTION_EXISTS' }, operationId: existing.id } };
  }

  let stored: { request: Json; approval: { keyId: string; signatureBase64: string }; terms: Json };
  if (existing) {
    stored = existing.cachedResponse as typeof stored;
  } else {
    const request = { ...options.request, operationId: options.request.operationId ?? randomUUID() };
    const kid = options.keyId ?? await participantKeyId(ledger.channelId, participantId);
    const bytes = encodeGoBytes(actionPayloadSpec(spec), { channelId: ledger.channelId, action: fn, keyId: kid, request });
    const approval = await signAsParticipant(ledger.channelId, participantId, ASSET_ACTION_DOMAIN, bytes, kid);
    stored = { request, approval, terms: options.terms };
    try {
      existing = await prisma.businessTransaction.create({ data: {
        id: request.operationId, type, reference: request.operationId, assetId: asset.assetId, idempotencyKey,
        counterparties: [...new Set([participantId, asset.originatorParticipantId])],
        currency: asset.currency, workflowState: 'PENDING', cachedResponse: stored as Prisma.InputJsonObject,
      } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return { status: 409, body: { error: { code: 'ASSET_ACTION_EXISTS' } } };
      }
      throw error;
    }
  }
  const operationId = existing.id;
  const proof = Buffer.from(JSON.stringify(stored.approval));
  const outcome = await submitTracked({
    operationId, type, assetId: asset.assetId, counterparties: existing.counterparties,
    userId: user.id, organizationId: user.organizationId,
    call: { identity: 'relay', contract: 'AssetContract', fn, args: [JSON.stringify(stored.request)], transient: { actionApproval: proof } },
  });
  if (outcome.outcome === 'UNKNOWN') {
    return { status: 202, body: { operationId, status: 'UNKNOWN', statusUrl: statusUrl(operationId), message: outcome.message } };
  }
  if (outcome.outcome === 'REJECTED') {
    return { status: ledgerErrorStatus(outcome.code), body: { error: { code: outcome.code, message: outcome.message }, operationId } };
  }
  const result = writeResult.parse(outcome.result);
  if (result.assetId !== asset.assetId) throw new Error('Mismatched ledger result');
  const ctx: ActionContext = {
    request: stored.request, terms: stored.terms, keyId: stored.approval.keyId, proofHash: sha256Hex(proof), txId: outcome.txId, at: new Date(), result,
  };
  const prepared = (options.prepare ? await options.prepare(ctx) : undefined) as P;
  await prisma.$transaction(async (tx) => {
    await tx.asset.update({ where: { assetId: asset.assetId }, data: {
      ledgerState: result.state, ledgerVersion: result.ledgerVersion, ledgerTxId: outcome.txId, ...projection(ctx),
    } });
    await options.afterCommit?.(tx, ctx, prepared);
    await markCommitted(tx, operationId, outcome.attemptId, outcome.txId, user.id);
    await tx.businessTransactionEvent.create({ data: { businessTransactionId: operationId, action: type, actor: user.id } });
  });
  return {
    status: 200,
    body: { ...result, operationId, ledgerTxId: outcome.txId, terms: stored.terms, ...(options.extraBody?.(ctx, prepared) ?? {}) },
  };
}

/** Express wrapper used by the gate routes. */
export async function submitAssetAction<P>(options: AssetActionOptions<P> & { res: Response }) {
  const { status, body } = await executeAssetAction(options);
  options.res.status(status).json(body);
}
