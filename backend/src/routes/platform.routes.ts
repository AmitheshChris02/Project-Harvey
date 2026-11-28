// Governance, operator reconciliation, server-sent events and the dev demo wallet (plan section 8).
import * as path from 'path';
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { ensureDevKeys } from '../config/dev-keys';
import { authenticate } from '../middleware/authentication';
import { idempotent } from '../middleware/idempotency';
import { asyncHandler } from '../lib/http/async-handler';
import { actorFrom, requirePermission } from '../lib/http/actor';
import { forbidden, notFound } from '../lib/http/errors';
import { parse } from '../lib/http/validate';
import { toHttp } from '../lib/db';
import { uuid } from '../lib/ids';
import { RULE_CODE } from '../lib/ledger/patterns';
import { governance } from '../integrations/drunix/calls';
import { eventsAfter } from '../repositories/workflow-event.repository';

const claimReference = z.object({ namespace: z.string().regex(RULE_CODE), reference: z.string().min(1).max(160) }).strict();

export function platformRoutes(container: Container): Router {
  const router = Router();
  const { db, config, ledgerOps } = container;
  const once = idempotent(db);

  // ---------------------------------------------------------------- governance
  router.get(
    '/governance/ledger/status',
    authenticate,
    asyncHandler(async (req, res) => {
      requirePermission(await actorFrom(req, db), 'governance:network');
      res.json(await container.governance.status());
    }),
  );

  router.post(
    '/governance/ledger/bootstrap',
    authenticate,
    asyncHandler(async (req, res) => {
      requirePermission(await actorFrom(req, db), 'governance:network');
      // Bootstrap enrolls dev keys with proof of possession; real deployments enroll keys through their holders.
      if (!config.DEMO_WALLET_ENABLED) throw forbidden('DEV_ONLY', 'Bootstrap with dev keys is disabled');
      res.json({ steps: await container.governance.bootstrap(ensureDevKeys(path.resolve(config.DEV_KEYS_FILE))) });
    }),
  );

  router.post(
    '/governance/ledger/claim-aliases',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'governance:network');
      const body = parse(z.object({ alias: claimReference, canonical: claimReference }).strict(), req.body);
      const id = uuid();
      await db.$transaction((tx) =>
        ledgerOps.enqueue(tx, {
          id, call: { identity: 'governance', ...governance.linkClaimAlias(body.alias, body.canonical) },
          subjectType: 'ClaimAlias', subjectId: `${body.alias.namespace}:${body.alias.reference}`, context: { actorUserId: actor.userId }, createdBy: actor.userId,
        }),
      );
      res.status(202).json({ operationId: id, status: 'PENDING', statusUrl: `/api/operations/${id}` });
    }),
  );

  ledgerOps.onCommit('governance.keyRevoked', async (tx, op) => {
    await tx.signingIdentity.updateMany({ where: { keyId: (op.context as { keyId: string }).keyId }, data: { status: 'REVOKED', updatedBy: 'ledger' } });
  });

  router.post(
    '/governance/ledger/keys/:keyId/revoke',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'governance:network');
      const key = await db.signingIdentity.findUnique({ where: { keyId: String(req.params.keyId) } });
      if (!key) throw notFound('KEY_NOT_FOUND');
      const call = key.ledgerCategory === 'SIGNERKEY' ? governance.revokeSignerKey(key.keyId)
        : key.ledgerCategory === 'ISSUERKEY' ? governance.revokeIssuerKey(key.keyId) : governance.revokePaymentAttestor(key.keyId);
      const id = uuid();
      await db.$transaction((tx) =>
        ledgerOps.enqueue(tx, {
          id, call: { identity: 'governance', ...call }, subjectType: 'SigningIdentity', subjectId: key.keyId, onCommit: 'governance.keyRevoked',
          context: { keyId: key.keyId, actorUserId: actor.userId }, createdBy: actor.userId,
        }),
      );
      res.status(202).json({ operationId: id, status: 'PENDING', statusUrl: `/api/operations/${id}` });
    }),
  );

  // ---------------------------------------------------------------- operator reconciliation
  router.get(
    '/operations/ledger-operations',
    authenticate,
    asyncHandler(async (req, res) => {
      requirePermission(await actorFrom(req, db), 'operations:reconciliation');
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = await db.ledgerOperation.findMany({
        where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200,
        select: { id: true, functionName: true, subjectType: true, subjectId: true, status: true, errorCode: true, attempts: true, createdAt: true, updatedAt: true },
      });
      res.json(toHttp({ items }));
    }),
  );

  router.post(
    '/operations/ledger-operations/:operationId/reconcile',
    authenticate,
    asyncHandler(async (req, res) => {
      requirePermission(await actorFrom(req, db), 'operations:reconciliation');
      await ledgerOps.requeue(String(req.params.operationId));
      res.status(202).json({ operationId: req.params.operationId, status: 'REQUEUED' });
    }),
  );

  router.get(
    '/operations/discrepancies',
    authenticate,
    asyncHandler(async (req, res) => {
      requirePermission(await actorFrom(req, db), 'operations:reconciliation');
      const status = typeof req.query.status === 'string' ? req.query.status : 'OPEN';
      res.json(toHttp({ items: await db.discrepancy.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, take: 200 }) }));
    }),
  );

  router.post(
    '/operations/discrepancies/:id/resolve',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'operations:reconciliation');
      const body = parse(z.object({ resolution: z.string().min(3).max(2000) }).strict(), req.body);
      const updated = await db.discrepancy.updateMany({ where: { id: String(req.params.id), status: 'OPEN' }, data: { status: 'RESOLVED', resolvedBy: actor.userId, resolution: body.resolution } });
      if (updated.count !== 1) throw notFound('DISCREPANCY_NOT_FOUND');
      res.json({ id: req.params.id, status: 'RESOLVED' });
    }),
  );

  // ---------------------------------------------------------------- server-sent events
  router.get(
    '/workflow-events',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const seeAll = actor.permissions.includes('governance:audit');
      const header = req.header('last-event-id') ?? (typeof req.query.cursor === 'string' ? req.query.cursor : undefined);
      let cursor = header && /^\d+$/.test(header) ? BigInt(header) : BigInt((await db.workflowEvent.aggregate({ _max: { id: true } }))._max.id ?? 0);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(': connected\n\n');
      let closed = false;
      let busy = false;
      const poll = async () => {
        if (closed || busy) return;
        busy = true;
        try {
          const events = await eventsAfter(db, cursor, seeAll ? null : actor.organizationId);
          for (const event of events) {
            cursor = event.id;
            res.write(`id: ${event.id}\nevent: workflow\ndata: ${JSON.stringify(toHttp({ eventId: event.id, subjectType: event.subjectType, subjectId: event.subjectId, status: event.status, revision: event.revision, payload: event.payload, at: event.createdAt }))}\n\n`);
          }
        } finally {
          busy = false;
        }
      };
      const pollTimer = setInterval(() => void poll().catch(() => undefined), config.SSE_POLL_MS);
      const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), config.SSE_HEARTBEAT_MS);
      req.on('close', () => {
        closed = true;
        clearInterval(pollTimer);
        clearInterval(heartbeat);
      });
      await poll();
    }),
  );

  // ---------------------------------------------------------------- demo wallet
  router.post(
    '/wallet/sign',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const wallet = container.services.adapters.wallet;
      if (!wallet) throw forbidden('DEMO_WALLET_DISABLED');
      const body = parse(z.object({ challengeId: z.string().uuid() }).strict(), req.body);
      const challenge = await db.signingChallenge.findUnique({ where: { id: body.challengeId } });
      if (!challenge || challenge.userId !== actor.userId) throw notFound('CHALLENGE_NOT_FOUND');
      res.json({ keyId: challenge.keyId, signatureBase64: await wallet.sign(challenge.keyId, challenge.domain, Buffer.from(challenge.payload)) });
    }),
  );

  return router;
}
