// Servicing and operator routes (plan section 8).
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { authenticate } from '../middleware/authentication';
import { idempotent } from '../middleware/idempotency';
import { asyncHandler } from '../lib/http/async-handler';
import { actorFrom, requirePermission } from '../lib/http/actor';
import { forbidden } from '../lib/http/errors';
import { parse } from '../lib/http/validate';
import { EmulatorLedgerAdapter } from '../integrations/drunix/emulator.adapter';

const quantity = z.union([z.string().regex(/^[1-9]\d*$/), z.number().int().positive()]).transform(String);

export function servicingRoutes(container: Container): Router {
  const router = Router();
  const { db, config } = container;
  const service = container.services.servicing;
  const once = idempotent(db);
  const devOnly = () => {
    if (config.NODE_ENV === 'production') throw forbidden('DEV_ONLY', 'Not available in production');
  };

  router.get(
    '/assets/:assetId/servicing',
    authenticate,
    asyncHandler(async (req, res) => {
      res.json(await service.view(await actorFrom(req, db), String(req.params.assetId)));
    }),
  );

  router.post(
    '/operations/collections',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const body = parse(z.object({ assetId: z.string(), paymentId: z.string(), amountMinor: quantity, reference: z.string() }).strict(), req.body);
      res.status(202).json(await service.collect(await actorFrom(req, db), body));
    }),
  );

  router.post(
    '/operations/payouts/:assetId/:paymentId/prepare',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      res.status(202).json(await service.prepare(await actorFrom(req, db), String(req.params.assetId), String(req.params.paymentId)));
    }),
  );

  router.post(
    '/operations/payouts/:assetId/:paymentId/approve',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const body = parse(z.object({ digest: z.string().regex(/^[0-9a-f]{64}$/) }).strict(), req.body);
      res.status(202).json(await service.approve(await actorFrom(req, db), String(req.params.assetId), String(req.params.paymentId), body.digest));
    }),
  );

  router.post(
    '/operations/payouts/:assetId/:paymentId/retry',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      res.status(202).json(await service.retryFailed(await actorFrom(req, db), String(req.params.assetId), String(req.params.paymentId)));
    }),
  );

  /** Runs the servicing scheduler and purchase expiry now. asOf (dev) overrides the ledger date. */
  router.post(
    '/operations/servicing/tick',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'operations:servicing');
      const body = parse(z.object({ asOf: z.string().datetime().optional() }).strict(), req.body ?? {});
      if (body.asOf) devOnly();
      const asOf = body.asOf ? new Date(body.asOf) : await container.services.ledgerClock();
      const servicing = await service.tick(asOf);
      const expiry = await container.services.purchases.expire();
      res.json({ asOf: asOf.toISOString(), ...servicing, ...expiry });
    }),
  );

  /** Dev only: moves the emulator's transaction clock (servicing demos need record and due dates). */
  router.post(
    '/operations/dev/clock',
    authenticate,
    asyncHandler(async (req, res) => {
      devOnly();
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'operations:servicing');
      if (!(container.ledger instanceof EmulatorLedgerAdapter)) throw forbidden('EMULATOR_ONLY', 'The ledger clock can only be moved on the emulator');
      const body = parse(z.object({ now: z.string().datetime().optional(), reset: z.boolean().optional() }).strict(), req.body);
      await container.ledger.setClock(body.reset || !body.now ? null : new Date(body.now));
      res.json({ now: (await container.services.ledgerClock()).toISOString() });
    }),
  );

  return router;
}
