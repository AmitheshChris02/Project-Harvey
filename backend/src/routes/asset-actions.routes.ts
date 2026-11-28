// Signed asset actions (plan section 8): one challenge endpoint, one approval endpoint per action family.
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { authenticate } from '../middleware/authentication';
import { idempotent } from '../middleware/idempotency';
import { getRequestId } from '../middleware/request-id';
import { asyncHandler } from '../lib/http/async-handler';
import { actorFrom } from '../lib/http/actor';
import { notFound } from '../lib/http/errors';
import { parse } from '../lib/http/validate';
import type { ActionCode } from '../services/asset-action.service';
import { approvalSchema } from './submissions.routes';

const challengeSchema = z
  .object({
    action: z.enum(['PAYER_DECISION', 'CUSTODIAN_DECISION', 'RECORD_VALUATION', 'VALUATION_DECISION', 'OPEN_OFFERING', 'CLOSE_OFFERING', 'CREATE_RESALE']),
    terms: z.record(z.unknown()).default({}),
  })
  .strict();

export function assetActionRoutes(container: Container): Router {
  const router = Router();
  const { db } = container;
  const service = container.services.assetActions;
  const once = idempotent(db);

  router.get(
    '/assets/:assetId/ledger',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.json(await service.ledgerView(actor, String(req.params.assetId), req.query.fresh === 'true'));
    }),
  );

  router.get(
    '/assets/:assetId/offering-preview',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.json(await service.preview(actor, String(req.params.assetId), {
        mode: String(req.query.mode ?? 'PUBLIC'),
        totalUnits: req.query.totalUnits ? String(req.query.totalUnits) : undefined,
        offeredUnits: req.query.offeredUnits ? String(req.query.offeredUnits) : undefined,
      }));
    }),
  );

  router.post(
    '/assets/:assetId/challenges',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(challengeSchema, req.body);
      res.status(201).json(await service.createChallenge(actor, String(req.params.assetId), body.action as ActionCode, body.terms ?? {}));
    }),
  );

  const approvals: Array<[string, ActionCode[]]> = [
    ['attestations', ['PAYER_DECISION', 'CUSTODIAN_DECISION']],
    ['valuations', ['RECORD_VALUATION']],
    ['valuation-decisions', ['VALUATION_DECISION']],
    ['offerings', ['OPEN_OFFERING']],
    ['resale-listings', ['CREATE_RESALE']],
  ];
  for (const [path, actions] of approvals) {
    router.post(
      `/assets/:assetId/${path}`,
      authenticate,
      once,
      asyncHandler(async (req, res) => {
        const actor = await actorFrom(req, db);
        res.status(202).json(await service.approve(actor, String(req.params.assetId), actions, parse(approvalSchema, req.body), getRequestId(req)));
      }),
    );
  }

  router.post(
    '/offerings/:offeringId/close',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const offering = await db.offering.findUnique({ where: { id: String(req.params.offeringId) } });
      if (!offering) throw notFound('OFFERING_NOT_FOUND');
      res.status(202).json(await service.approve(actor, offering.assetId, ['CLOSE_OFFERING'], parse(approvalSchema, req.body), getRequestId(req)));
    }),
  );

  return router;
}
