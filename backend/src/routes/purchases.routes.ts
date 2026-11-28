// Purchases, institutional quotes and settlements (plan section 8).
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
import { toHttp } from '../lib/db';
import { RULE_CODE } from '../lib/ledger/patterns';
import { approvalSchema } from './submissions.routes';

const quantity = z.union([z.string().regex(/^[1-9]\d*$/), z.number().int().positive()]).transform(String);

export function purchaseRoutes(container: Container): Router {
  const router = Router();
  const { db } = container;
  const service = container.services.purchases;
  const once = idempotent(db);

  router.get(
    '/offerings',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const status = typeof req.query.status === 'string' ? req.query.status : 'OPEN';
      const items = await db.offering.findMany({
        where: {
          status,
          ...(req.query.assetId ? { assetId: String(req.query.assetId) } : {}),
          ...(req.query.mode ? { mode: String(req.query.mode) } : {}),
          // SINGLE offerings are visible only to the owner and the invited institution.
          OR: [{ mode: 'PUBLIC' }, { ownerParticipantId: actor.participantId ?? '' }, { inviteeParticipantId: actor.participantId ?? '' }],
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.json(toHttp({ items, nextCursor: null }));
    }),
  );

  router.get(
    '/offerings/:offeringId',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const offering = await db.offering.findUnique({ where: { id: String(req.params.offeringId) } });
      const visible = offering && (offering.mode === 'PUBLIC' || [offering.ownerParticipantId, offering.inviteeParticipantId].includes(actor.participantId));
      if (!offering || !visible) throw notFound('OFFERING_NOT_FOUND');
      const actions = [];
      if (offering.status === 'OPEN' && offering.mode === 'PUBLIC' && offering.ownerParticipantId !== actor.participantId) actions.push({ code: 'PURCHASE', method: 'POST', href: `/api/offerings/${offering.id}/purchases` });
      if (offering.status === 'OPEN' && offering.mode === 'SINGLE' && offering.inviteeParticipantId === actor.participantId) actions.push({ code: 'QUOTE', method: 'POST', href: `/api/offerings/${offering.id}/quotes` });
      if (offering.status === 'OPEN' && offering.ownerParticipantId === actor.participantId) actions.push({ code: 'CLOSE', method: 'POST', href: `/api/assets/${offering.assetId}/challenges` });
      res.json(toHttp({ ...offering, offeringId: offering.id, allowedActions: actions }));
    }),
  );

  router.post(
    '/offerings/:offeringId/purchases',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ units: quantity }).strict(), req.body);
      res.status(201).json(await service.startPurchase(actor, String(req.params.offeringId), body.units));
    }),
  );

  router.post(
    '/purchases/:purchaseId/confirm',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.status(202).json(await service.confirmPurchase(actor, String(req.params.purchaseId), parse(approvalSchema, req.body), getRequestId(req)));
    }),
  );

  router.get(
    '/purchases/:purchaseId',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.json(await service.purchaseView(actor, String(req.params.purchaseId)));
    }),
  );

  router.post(
    '/offerings/:offeringId/quotes',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ totalMinor: quantity }).strict(), req.body);
      res.status(201).json(await service.startQuote(actor, String(req.params.offeringId), body.totalMinor));
    }),
  );

  router.post(
    '/quotes/:purchaseId/confirm',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.status(202).json(await service.confirmPurchase(actor, String(req.params.purchaseId), parse(approvalSchema, req.body), getRequestId(req)));
    }),
  );

  router.post(
    '/quotes/:purchaseId/challenges',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.status(201).json(await service.saleChallenge(actor, String(req.params.purchaseId)));
    }),
  );

  router.post(
    '/quotes/:purchaseId/decision',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(
        z.object({ decision: z.enum(['ACCEPT', 'REJECT']), reasonCode: z.string().regex(RULE_CODE).optional(), approval: approvalSchema.optional() }).strict(),
        req.body,
      );
      res.status(202).json(await service.decideQuote(actor, String(req.params.purchaseId), body.decision, body.reasonCode, body.approval, getRequestId(req)));
    }),
  );

  // Settlements: rail cases first; unknown IDs fall through to the legacy settlement routes.
  router.get(
    '/settlements/:settlementId',
    authenticate,
    asyncHandler(async (req, res, next) => {
      if (!(await db.settlementCase.findUnique({ where: { settlementId: String(req.params.settlementId) } }))) return next();
      const actor = await actorFrom(req, db);
      res.json(await service.settlementView(actor, String(req.params.settlementId)));
    }),
  );

  router.post(
    '/settlements/:settlementId/cancel-challenges',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ reasonCode: z.string().regex(RULE_CODE) }).strict(), req.body);
      res.status(201).json(await service.cancelChallenge(actor, String(req.params.settlementId), body.reasonCode));
    }),
  );

  router.post(
    '/settlements/:settlementId/cancel',
    authenticate,
    asyncHandler(async (req, res, next) => {
      if (!(await db.settlementCase.findUnique({ where: { settlementId: String(req.params.settlementId) } }))) return next();
      return once(req, res, async () => {
        try {
          const actor = await actorFrom(req, db);
          res.status(202).json(await service.cancel(actor, String(req.params.settlementId), parse(approvalSchema, req.body), getRequestId(req)));
        } catch (error) {
          next(error);
        }
      });
    }),
  );

  router.get(
    '/holdings',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const where = req.query.assetId ? { assetId: String(req.query.assetId) } : { participantId: actor.participantId ?? '' };
      const rows = await db.holding.findMany({ where });
      const ops = actor.permissions.includes('operations:custody');
      res.json(toHttp({ items: ops ? rows : rows.filter((h) => h.participantId === actor.participantId) }));
    }),
  );

  return router;
}
