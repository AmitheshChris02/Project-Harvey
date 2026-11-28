import { randomBytes, randomUUID } from 'crypto';

export const uuid = (): string => randomUUID();

/** Readable, ledger-safe asset IDs such as INV-2026-7K3QF9 or MUN-2026-2PX8LM. */
export function newAssetId(prefix: 'INV' | 'MUN', year: number): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = randomBytes(8);
  let suffix = '';
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `${prefix}-${year}-${suffix}`;
}

export function newReference(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
