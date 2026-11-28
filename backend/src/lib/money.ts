// Integer arithmetic for minor currency units and asset units, matching engine/units.go.

export const INT64_MAX = 9223372036854775807n;

export class QuantityError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'QuantityError';
  }
}

/** Parses a canonical base-10 int64 string ("0" allowed only when minimum is 0). Mirrors engine.ParseQuantity. */
export function parseQuantity(value: string, minimum = 1n): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value)) throw new QuantityError('INVALID_QUANTITY');
  const parsed = BigInt(value);
  if (parsed > INT64_MAX || parsed < minimum) throw new QuantityError('INVALID_QUANTITY');
  return parsed;
}

export function formatQuantity(value: bigint): string {
  if (value < 0n || value > INT64_MAX) throw new QuantityError('INVALID_QUANTITY');
  return value.toString(10);
}

export function mulExact(a: bigint, b: bigint): bigint {
  const product = a * b;
  if (product > INT64_MAX || product < 0n) throw new QuantityError('QUANTITY_OVERFLOW');
  return product;
}

/** Mirrors engine.ExactUnitAmount: amount / units with no remainder. */
export function divExact(amount: bigint, units: bigint): bigint {
  if (units <= 0n || amount <= 0n || amount % units !== 0n) throw new QuantityError('INEXACT_UNIT_AMOUNT');
  return amount / units;
}

/** Accepts a positive integer from JSON (number or string) and returns a bigint. */
export function toBigInt(value: unknown, minimum = 1n): bigint {
  if (typeof value === 'bigint') {
    if (value < minimum || value > INT64_MAX) throw new QuantityError('INVALID_QUANTITY');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new QuantityError('INVALID_QUANTITY');
    return parseQuantity(String(value), minimum);
  }
  if (typeof value === 'string') return parseQuantity(value, minimum);
  throw new QuantityError('INVALID_QUANTITY');
}
