// Scoped idempotency for mutating routes (plan section 8): the key is scoped to the user and route,
// the body digest is pinned, an identical replay returns the stored response, a changed body is 409.
import { Prisma } from '@prisma/client';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { sha256Bytes } from '../lib/crypto/digest';
import { toJson, type Db } from '../lib/db';
import type { AuthenticatedUser } from '../types';

const KEY = /^[A-Za-z0-9._:-]{8,128}$/;

function bodyDigest(req: Request): Buffer {
  const file = (req as Request & { file?: { buffer: Buffer } }).file;
  return sha256Bytes(JSON.stringify({ body: req.body ?? null, params: req.params, file: file ? sha256Bytes(file.buffer).toString('hex') : null }));
}

function errorBody(req: Request, code: string, message: string) {
  return { error: { code, message, requestId: (req as Request & { requestId?: string }).requestId ?? 'unknown' } };
}

export function idempotent(db: Db): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = req.header('idempotency-key');
    if (!key || !KEY.test(key)) {
      res.status(400).json(errorBody(req, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header (8-128 characters)'));
      return;
    }
    const user = (req as Request & { user?: AuthenticatedUser }).user;
    const scope = `${user?.id ?? 'anonymous'}:${req.method}:${req.baseUrl}${req.route?.path ?? req.path}`;
    const digest = bodyDigest(req);
    let record;
    try {
      record = await db.idempotencyRecord.create({ data: { scope, key, requestDigest: digest } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        next(error);
        return;
      }
      const existing = await db.idempotencyRecord.findUnique({ where: { scope_key: { scope, key } } });
      if (!existing) {
        res.status(409).json(errorBody(req, 'REQUEST_IN_PROGRESS', 'Retry shortly'));
        return;
      }
      if (!Buffer.from(existing.requestDigest).equals(digest)) {
        res.status(409).json(errorBody(req, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used with a different request'));
        return;
      }
      if (existing.status === 'COMPLETED' && existing.responseStatus) {
        res.setHeader('Idempotent-Replay', 'true');
        res.status(existing.responseStatus).json(existing.responseBody);
        return;
      }
      res.status(409).json(errorBody(req, 'REQUEST_IN_PROGRESS', 'The original request is still being processed'));
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      const status = res.statusCode;
      const finish = status >= 500
        ? db.idempotencyRecord.delete({ where: { id: record.id } }) // let the client retry server errors
        : db.idempotencyRecord.update({ where: { id: record.id }, data: { status: 'COMPLETED', responseStatus: status, responseBody: toJson(body ?? null) } });
      finish.catch(() => undefined).finally(() => originalJson(body));
      return res;
    };
    next();
  };
}
