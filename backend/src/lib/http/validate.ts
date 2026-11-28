import type { z, ZodTypeAny } from 'zod';
import { badRequest } from './errors';

/** Parses input with Zod (output type, so transforms and defaults apply) and raises the structured 400 body. */
export function parse<S extends ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw badRequest(
      'VALIDATION_FAILED',
      'Request validation failed',
      result.error.issues.map((issue) => ({ field: issue.path.join('.') || '(body)', code: issue.code.toUpperCase() })),
    );
  }
  return result.data;
}
