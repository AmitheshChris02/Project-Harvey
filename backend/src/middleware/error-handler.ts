import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { NotFoundError, ConflictError, ForbiddenError } from '../utils/errors';
import prisma from '../config/prisma';
import { MulterError } from 'multer';
import { AppError } from '../lib/http/errors';
import { InvalidTransition } from '../domain/submission.state';
import { QuantityError } from '../lib/money';

export async function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Promise<void> {
  const requestId = (req as Request & { requestId?: string }).requestId ?? 'unknown';
  // Domain errors from the new rail routes use the structured ErrorBody shape (plan section 8).
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, requestId, ...(err.details.fieldIssues ? { fieldIssues: err.details.fieldIssues } : {}), ...(err.details.existingUrl ? { existingUrl: err.details.existingUrl } : {}) },
    });
    return;
  }
  if (err instanceof MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({ error: { code: tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD', message: err.message, requestId } });
    return;
  }
  if (err instanceof InvalidTransition) {
    res.status(409).json({ error: { code: 'INVALID_TRANSITION', message: err.message, requestId } });
    return;
  }
  if (err instanceof QuantityError) {
    res.status(422).json({ error: { code: err.code, message: err.message, requestId } });
    return;
  }
  if (err instanceof SyntaxError && 'body' in (err as object)) {
    res.status(400).json({ error: { code: 'MALFORMED_JSON', message: 'Request body is not valid JSON', requestId } });
    return;
  }

  // ZodError → 400 with per-field details
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  // Custom domain errors
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: (err as Error).message });
    return;
  }

  if (err instanceof ConflictError) {
    res.status(409).json({ error: (err as Error).message });
    return;
  }

  if (err instanceof ForbiddenError) {
    res.status(403).json({ error: (err as Error).message });
    return;
  }

  // Prisma unique-constraint violation (P2002) on idempotency key → re-fetch and return original
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const idempotencyKey =
      req.headers['idempotency-key'];

    if (typeof idempotencyKey === 'string' && idempotencyKey) {
      try {
        const existing = await prisma.businessTransaction.findUnique({
          where: { idempotencyKey },
        });

        // cachedResponse is added to BusinessTransaction in task 3.2 migration;
        // access via `any` to stay forward-compatible before that schema change lands
        const cached = (existing as unknown as { cachedResponse?: unknown })?.cachedResponse;
        if (cached) {
          // Return the original status code if stored; fall back to 200
          const statusCode =
            (cached as { _statusCode?: number })._statusCode ?? 200;
          res.status(statusCode).json(cached);
          return;
        }
      } catch {
        // If the re-fetch itself fails, fall through to 409
      }
    }

    // No cached response found — return 409 to signal the conflict
    res.status(409).json({ error: 'Duplicate request: resource already exists' });
    return;
  }

  // Unhandled errors → 500
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}
