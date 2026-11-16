import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';

/**
 * Check whether a mutating operation has already been processed.
 *
 * Looks up an existing `BusinessTransaction` row by its `idempotencyKey`.
 * When one is found and it carries a `cachedResponse`, that payload is
 * returned so the caller can replay the original result without re-running
 * any business logic or creating duplicate records.
 *
 * Returns `null` when no matching transaction exists (i.e. first-time
 * submission) so the caller proceeds with normal processing.
 *
 * Requirements: 21.1, 21.3
 */
export async function checkIdempotency(
  idempotencyKey: string,
): Promise<Prisma.JsonValue | null> {
  const existing = await prisma.businessTransaction.findUnique({
    where: { idempotencyKey },
    select: { cachedResponse: true },
  });

  if (!existing) return null;
  return existing.cachedResponse ?? null;
}

/**
 * Generate a unique reference string for a `BusinessTransaction` row.
 *
 * The returned value satisfies the `@unique` constraint on
 * `BusinessTransaction.reference` and can be used as a stable,
 * correlation-friendly identifier for a business operation.
 *
 * Requirements: 21.3
 */
export function buildBusinessTransactionRef(): string {
  return randomUUID();
}
