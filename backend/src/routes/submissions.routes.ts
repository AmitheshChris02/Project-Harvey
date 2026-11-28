// Intake routes (plan section 8): upload, review, submit, sign, withdraw.
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { Container } from '../container';
import { authenticate } from '../middleware/authentication';
import { idempotent } from '../middleware/idempotency';
import { getRequestId } from '../middleware/request-id';
import { asyncHandler } from '../lib/http/async-handler';
import { actorFrom, requirePermission } from '../lib/http/actor';
import { parse } from '../lib/http/validate';
import { badRequest } from '../lib/http/errors';
import { RULE_CODE } from '../lib/ledger/patterns';

export const approvalSchema = z
  .object({
    challengeId: z.string().uuid(),
    signatureBase64: z.string().min(1).max(200).optional(),
    useDemoWallet: z.boolean().optional(),
  })
  .strict();

const bondFieldsSchema = z
  .object({
    isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/),
    faceValueMinor: z.string().regex(/^[1-9]\d*$/),
    fixedUnits: z.string().regex(/^[1-9]\d*$/),
    issueUnitPriceMinor: z.string().regex(/^[1-9]\d*$/),
    currency: z.string().regex(/^[A-Z]{3}$/).default('INR'),
    issueDate: z.string(),
    maturityDate: z.string(),
    couponBps: z.number().int().min(0).max(5000),
  })
  .strict();

export function submissionRoutes(container: Container): Router {
  const router = Router();
  const { db, config } = container;
  const service = container.services.submissions;
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.UPLOAD_MAX_BYTES, files: 1 } });
  const once = idempotent(db);

  router.post(
    '/invoices/submissions',
    authenticate,
    upload.single('file'),
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'invoices:create');
      res.status(202).json(await service.upload(actor, req.file, 'INVOICE', undefined, getRequestId(req)));
    }),
  );

  router.post(
    '/bonds/submissions',
    authenticate,
    upload.single('file'),
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      requirePermission(actor, 'bonds:create');
      let raw: unknown;
      try {
        raw = typeof req.body?.fields === 'string' ? JSON.parse(req.body.fields) : req.body?.fields;
      } catch {
        throw badRequest('MALFORMED_FIELDS', 'fields must be a JSON object');
      }
      const fields = parse(bondFieldsSchema, raw);
      res.status(202).json(await service.uploadBond(actor, req.file, { ...fields, currency: fields.currency ?? 'INR' }, getRequestId(req)));
    }),
  );

  router.get(
    '/submissions/:id',
    authenticate,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.json(await service.view(await service.load(actor, String(req.params.id))));
    }),
  );

  router.patch(
    '/submissions/:id/draft',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ expectedRevision: z.number().int().positive(), fields: z.record(z.unknown()) }).strict(), req.body);
      res.json(await service.patchDraft(actor, String(req.params.id), body.expectedRevision, body.fields, getRequestId(req)));
    }),
  );

  router.post(
    '/submissions/:id/submit',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ expectedRevision: z.number().int().positive() }).strict(), req.body);
      res.status(202).json(await service.submit(actor, String(req.params.id), body.expectedRevision, getRequestId(req)));
    }),
  );

  router.post(
    '/submissions/:id/challenges',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.status(201).json(await service.createChallenge(actor, String(req.params.id)));
    }),
  );

  router.post(
    '/submissions/:id/attest',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      res.status(202).json(await service.attest(actor, String(req.params.id), parse(approvalSchema, req.body), getRequestId(req)));
    }),
  );

  router.post(
    '/submissions/:id/withdraw',
    authenticate,
    once,
    asyncHandler(async (req, res) => {
      const actor = await actorFrom(req, db);
      const body = parse(z.object({ reasonCode: z.string().regex(RULE_CODE) }).strict(), req.body);
      res.json(await service.withdraw(actor, String(req.params.id), body.reasonCode, getRequestId(req)));
    }),
  );

  return router;
}
