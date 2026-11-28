import { sha256Bytes } from '../lib/crypto/digest';

/** Normalizes a document number so formatting differences cannot create a second claim. */
export function normalizeDocumentNumber(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/\d+/g, (digits) => digits.replace(/^0+(?=\d)/, ''));
}

/** Stable identifier of the underlying claim (not the file): type, supplier, number, year. */
export function claimFingerprint(input: {
  assetTypeCode: string;
  supplierParticipantId: string;
  documentNumber: string;
  financialYear?: string | null;
}): Buffer {
  return sha256Bytes(
    [input.assetTypeCode, input.supplierParticipantId, normalizeDocumentNumber(input.documentNumber), input.financialYear ?? ''].join('|'),
  );
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value as object).sort().map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]));
  }
  return value;
}

/** Hash of the exact reviewed attributes, independent of key order. */
export function attributesHash(attributes: Record<string, unknown>): Buffer {
  return sha256Bytes(JSON.stringify(sortKeys(attributes)));
}
