import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { BOND_TYPE_CODE, INVOICE_TYPE_CODE } from '../config/rail';
import { parseMultipartPdf, PdfUploadError } from '../lib/http/multipart-pdf';
import { findSubmission, listSubmissions } from '../repositories/submission.repository';
import { attestRegistration, createRegistrationChallenge, queueVerification } from '../services/registration.service';
import {
  originatorScope, SubmissionError, submissionView,
  updateBondDraft, updateInvoiceDraft, uploadBond, uploadInvoice,
} from '../services/submission.service';
import type { AuthenticatedUser } from '../types';
import { updateBondDraftSchema, updateDraftSchema } from '../validators/submission.validator';

const actor = (req: Request) => (req as Request & { user: AuthenticatedUser }).user;
const uuid = z.string().uuid();

function submissionId(req: Request): string {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  return id.data;
}

const revisionInput = z.object({ expectedRevision: z.number().int().positive() }).strict();
const challengeInput = revisionInput.extend({ keyId: z.string().min(1).optional() });
const approvalInput = z.object({
  challengeId: uuid,
  keyId: z.string().min(1).optional(),
  signatureBase64: z.string().regex(/^[A-Za-z0-9+/]{86}==$/).optional(),
  demo: z.literal(true).optional(),
}).strict().refine((value) => Boolean(value.signatureBase64) !== Boolean(value.demo));

function createSubmissionHandlers(assetTypeCode: string) {
  const isBond = assetTypeCode === BOND_TYPE_CODE;
  const baseUrl = isBond ? '/api/bonds/submissions' : '/api/invoices/submissions';
  const defaultFileName = isBond ? 'bond-offering.pdf' : 'invoice.pdf';

  return {
    async create(req: Request, res: Response, next: NextFunction) {
      try {
        const user = actor(req);
        const scope = await originatorScope(user);
        const { fileName, bytes } = await parseMultipartPdf(req, defaultFileName);
        const result = isBond
          ? await uploadBond(scope, user, fileName, bytes)
          : await uploadInvoice(scope, user, fileName, bytes);
        const existingBaseUrl = result.assetTypeCode === BOND_TYPE_CODE ? '/api/bonds/submissions' : '/api/invoices/submissions';
        const statusUrl = `${existingBaseUrl}/${result.id}`;
        if (result.duplicate) {
          res.status(409).json({
            error: {
              code: 'DUPLICATE_PDF',
              message: isBond ? 'This bond offering PDF was already uploaded' : 'This invoice PDF was already uploaded',
              existingUrl: statusUrl,
            },
          });
          return;
        }
        res.location(`${baseUrl}/${result.id}`).status(202).json({
          submissionId: result.id,
          status: 'UPLOADED',
          statusUrl: `${baseUrl}/${result.id}`,
          eventsUrl: '/api/workflow-events',
          allowedActions: [],
        });
      } catch (error) { handle(error, res, next); }
    },

    async list(req: Request, res: Response, next: NextFunction) {
      try {
        const scope = await originatorScope(actor(req));
        const after = req.query.after;
        if (after !== undefined && !uuid.safeParse(after).success) {
          throw new SubmissionError(400, 'INVALID_CURSOR', 'Invalid submission cursor');
        }
        const submissions = await listSubmissions(scope, after as string | undefined, assetTypeCode);
        const rows = submissions.slice(0, 25);
        res.json({ items: rows.map(submissionView), nextCursor: submissions.length > 25 ? rows[24].id : null });
      } catch (error) { handle(error, res, next); }
    },

    async detail(req: Request, res: Response, next: NextFunction) {
      try {
        const scope = await originatorScope(actor(req));
        const row = await findSubmission(scope, submissionId(req), undefined, assetTypeCode);
        if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', isBond ? 'Bond submission not found' : 'Submission not found');
        res.json(submissionView(row));
      } catch (error) { handle(error, res, next); }
    },

    async editDraft(req: Request, res: Response, next: NextFunction) {
      try {
        const user = actor(req);
        const scope = await originatorScope(user);
        const id = submissionId(req);
        if (isBond) {
          const draft = updateBondDraftSchema.safeParse(req.body);
          if (!draft.success) {
            res.status(422).json({
              error: {
                code: 'INVALID_DRAFT',
                message: 'Check the bond draft fields',
                fieldIssues: draft.error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code })),
              },
            });
            return;
          }
          res.json(await updateBondDraft(scope, user, id, draft.data.expectedRevision, draft.data.fields));
          return;
        }
        const draft = updateDraftSchema.safeParse(req.body);
        if (!draft.success) {
          res.status(422).json({
            error: {
              code: 'INVALID_DRAFT',
              message: 'Check the draft fields',
              fieldIssues: draft.error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code })),
            },
          });
          return;
        }
        res.json(await updateInvoiceDraft(scope, user, id, draft.data.expectedRevision, draft.data.fields));
      } catch (error) { handle(error, res, next); }
    },

    async verify(req: Request, res: Response, next: NextFunction) {
      try {
        const user = actor(req);
        const scope = await originatorScope(user);
        const body = revisionInput.parse(req.body);
        res.status(202).json(await queueVerification(scope, user, submissionId(req), body.expectedRevision, assetTypeCode));
      } catch (error) { handle(error, res, next); }
    },

    async challenge(req: Request, res: Response, next: NextFunction) {
      try {
        const scope = await originatorScope(actor(req));
        const body = challengeInput.parse(req.body);
        res.status(201).json(await createRegistrationChallenge(scope, submissionId(req), body.expectedRevision, body.keyId, assetTypeCode));
      } catch (error) { handle(error, res, next); }
    },

    async attest(req: Request, res: Response, next: NextFunction) {
      try {
        const user = actor(req);
        const scope = await originatorScope(user);
        res.status(202).json(await attestRegistration(scope, user, submissionId(req), approvalInput.parse(req.body), assetTypeCode));
      } catch (error) { handle(error, res, next); }
    },
  };
}

const invoiceHandlers = createSubmissionHandlers(INVOICE_TYPE_CODE);
export const bondSubmissionHandlers = createSubmissionHandlers(BOND_TYPE_CODE);

export const create = invoiceHandlers.create;
export const list = invoiceHandlers.list;
export const detail = invoiceHandlers.detail;
export const editDraft = invoiceHandlers.editDraft;
export const verify = invoiceHandlers.verify;
export const challenge = invoiceHandlers.challenge;
export const attest = invoiceHandlers.attest;

export function handle(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof z.ZodError) {
    res.status(422).json({
      error: {
        code: 'INVALID_REQUEST',
        message: 'Check the request fields',
        fieldIssues: error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code })),
      },
    });
    return;
  }
  if (error instanceof PdfUploadError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (!(error instanceof SubmissionError)) return next(error);
  res.status(error.status).json({ error: { code: error.code, message: error.message } });
}
