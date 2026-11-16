import { z } from 'zod';

/**
 * Shared pagination query schema.
 * - `limit`: max 100, defaults to 50
 * - `offset`: defaults to 0
 * Requirements: 2.2, 17.2
 */
export const PaginationSchema = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0),
});

export type Pagination = z.infer<typeof PaginationSchema>;

/**
 * Shared idempotency header schema.
 * Validates that the `idempotency-key` request header is a non-empty string.
 * Requirements: 21.2
 */
export const IdempotencyHeaderSchema = z.object({
  'idempotency-key': z.string().min(1, 'idempotency-key header must not be empty'),
});

export type IdempotencyHeader = z.infer<typeof IdempotencyHeaderSchema>;
