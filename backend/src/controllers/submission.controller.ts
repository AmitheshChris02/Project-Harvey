import Busboy from 'busboy';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { findSubmission, listSubmissions } from '../repositories/submission.repository';
import {
  originatorScope, SubmissionError, submissionView, updateInvoiceDraft, uploadInvoice,
} from '../services/submission.service';
import type { AuthenticatedUser } from '../types';
import { updateDraftSchema } from '../validators/submission.validator';
import { attestRegistration, createRegistrationChallenge, queueVerification } from '../services/registration.service';

const maxFileBytes = 10 * 1024 * 1024;

function uploadFile(req: Request): Promise<{ fileName: string; bytes: Buffer }> {
  if (!req.is('multipart/form-data')) {
    throw new SubmissionError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use multipart/form-data with a file field');
  }
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({ headers: req.headers, limits: { files: 2, fields: 0, parts: 2, fileSize: maxFileBytes + 1 } });
    } catch {
      reject(new SubmissionError(400, 'INVALID_MULTIPART', 'The multipart body is malformed'));
      return;
    }

    let fileName = '';
    let problem: SubmissionError | undefined;
    const chunks: Buffer[] = [];
    parser.on('file', (field, stream, info) => {
      if (field !== 'file' || fileName) {
        problem = new SubmissionError(400, 'INVALID_FILE_FIELD', 'Send exactly one file in the file field');
        stream.resume();
        return;
      }
      fileName = path.basename(info.filename || 'invoice.pdf').replace(/[\x00-\x1f\x7f]/g, '_').slice(0, 255);
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('limit', () => { problem = new SubmissionError(413, 'PDF_TOO_LARGE', 'The PDF exceeds 10 MiB'); });
      stream.on('error', reject);
    });
    parser.on('fieldsLimit', () => {
      problem = new SubmissionError(400, 'INVALID_FILE_FIELD', 'Send only the file field');
    });
    parser.on('filesLimit', () => {
      problem = new SubmissionError(400, 'INVALID_FILE_FIELD', 'Send exactly one file');
    });
    parser.on('partsLimit', () => {
      problem ??= new SubmissionError(400, 'INVALID_MULTIPART', 'Send exactly one file part');
    });
    parser.on('error', () => reject(new SubmissionError(400, 'INVALID_MULTIPART', 'The multipart body is malformed')));
    req.once('aborted', () => parser.destroy(new Error('Upload disconnected')));
    req.once('error', (error) => parser.destroy(error));
    parser.on('close', () => {
      const bytes = Buffer.concat(chunks);
      if (problem) reject(problem);
      else if (bytes.length > maxFileBytes) reject(new SubmissionError(413, 'PDF_TOO_LARGE', 'The PDF exceeds 10 MiB'));
      else if (!fileName || !bytes.length) reject(new SubmissionError(400, 'FILE_REQUIRED', 'An invoice PDF is required'));
      else resolve({ fileName, bytes });
    });
    req.pipe(parser);
  });
}

const actor = (req: Request) => (req as Request & { user: AuthenticatedUser }).user;
const uuid = z.string().uuid();

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    const { fileName, bytes } = await uploadFile(req);
    const result = await uploadInvoice(scope, user, fileName, bytes);
    const statusUrl = `/api/invoices/submissions/${result.id}`;
    if (result.duplicate) {
      res.status(409).json({ error: { code: 'DUPLICATE_PDF', message: 'This invoice PDF was already uploaded', existingUrl: statusUrl } });
      return;
    }
    res.location(statusUrl).status(202).json({
      submissionId: result.id, status: 'UPLOADED', statusUrl, eventsUrl: '/api/workflow-events', allowedActions: [],
    });
  } catch (error) { handle(error, res, next); }
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = await originatorScope(actor(req));
    const after = req.query.after;
    if (after !== undefined && !uuid.safeParse(after).success) {
      throw new SubmissionError(400, 'INVALID_CURSOR', 'Invalid submission cursor');
    }
    const submissions = await listSubmissions(scope, after as string | undefined);
    const rows = submissions.slice(0, 25);
    res.json({ items: rows.map(submissionView), nextCursor: submissions.length > 25 ? rows[24].id : null });
  } catch (error) { handle(error, res, next); }
}

export async function detail(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = await originatorScope(actor(req));
    const row = await findSubmission(scope, submissionId(req));
    if (!row) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
    res.json(submissionView(row));
  } catch (error) { handle(error, res, next); }
}

export async function editDraft(req: Request, res: Response, next: NextFunction) {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    const id = submissionId(req);
    const draft = updateDraftSchema.safeParse(req.body);
    if (!draft.success) {
      res.status(422).json({ error: {
        code: 'INVALID_DRAFT', message: 'Check the draft fields',
        fieldIssues: draft.error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code })),
      } });
      return;
    }
    res.json(await updateInvoiceDraft(scope, user, id, draft.data.expectedRevision, draft.data.fields));
  } catch (error) { handle(error, res, next); }
}

function submissionId(req: Request): string {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) throw new SubmissionError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  return id.data;
}

const revisionInput = z.object({ expectedRevision: z.number().int().positive() }).strict();
const challengeInput = revisionInput.extend({ keyId: z.string().min(1) });
const approvalInput = z.object({
  challengeId: uuid, keyId: z.string().min(1),
  signatureBase64: z.string().regex(/^[A-Za-z0-9+/]{86}==$/).optional(), demo: z.literal(true).optional(),
}).strict().refine((value) => Boolean(value.signatureBase64) !== Boolean(value.demo));

export async function verify(req: Request, res: Response, next: NextFunction) {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    const body = revisionInput.parse(req.body);
    res.status(202).json(await queueVerification(scope, user, submissionId(req), body.expectedRevision));
  } catch (error) { handle(error, res, next); }
}

export async function challenge(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = await originatorScope(actor(req));
    const body = challengeInput.parse(req.body);
    res.status(201).json(await createRegistrationChallenge(scope, submissionId(req), body.expectedRevision, body.keyId));
  } catch (error) { handle(error, res, next); }
}

export async function attest(req: Request, res: Response, next: NextFunction) {
  try {
    const user = actor(req);
    const scope = await originatorScope(user);
    res.status(202).json(await attestRegistration(scope, user, submissionId(req), approvalInput.parse(req.body)));
  } catch (error) { handle(error, res, next); }
}

export function handle(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof z.ZodError) {
    res.status(422).json({ error: { code: 'INVALID_REQUEST', message: 'Check the request fields',
      fieldIssues: error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code })) } });
    return;
  }
  if (!(error instanceof SubmissionError)) return next(error);
  res.status(error.status).json({ error: { code: error.code, message: error.message } });
}
