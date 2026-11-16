import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { NotFoundError, ConflictError, ForbiddenError } from '../utils/errors';
import prisma from '../config/prisma';

export async function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Promise<void> {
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
