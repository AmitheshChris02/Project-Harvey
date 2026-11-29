// Byte-exact encoder for Go encoding/json output of the chaincode's structs.
//
// The chaincode re-marshals signed payloads and rejects any byte difference, so the
// field order, omitempty behaviour and string escaping here must match Go exactly.
// Golden fixtures produced by tools/ledger-emulator/cmd/golden pin this behaviour.

export type Spec =
  | 'string'
  | 'bool'
  | 'int'
  | { struct: FieldSpec[] }
  | { slice: Spec }
  | { ptr: Spec }
  | { raw: true };

export type FieldSpec = { name: string; spec: Spec; omitempty?: boolean };

export class CanonicalEncodingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CanonicalEncodingError';
  }
}

export const S = (name: string, omitempty = false): FieldSpec => ({ name, spec: 'string', omitempty });
export const B = (name: string, omitempty = false): FieldSpec => ({ name, spec: 'bool', omitempty });
export const I = (name: string, omitempty = false): FieldSpec => ({ name, spec: 'int', omitempty });
export const struct = (...fields: FieldSpec[]): Spec => ({ struct: fields });
export const F = (name: string, spec: Spec, omitempty = false): FieldSpec => ({ name, spec, omitempty });

/** Escapes a string like Go's encoding/json with HTML escaping enabled. */
export function goQuote(value: string, path = 'value'): string {
  let out = '"';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new CanonicalEncodingError(`${path}: lone surrogate`);
      out += value[i] + value[i + 1];
      i += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) throw new CanonicalEncodingError(`${path}: lone surrogate`);
    if (code < 0x20) throw new CanonicalEncodingError(`${path}: control characters are not allowed in signed fields`);
    const ch = value[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '<') out += '\\u003c';
    else if (ch === '>') out += '\\u003e';
    else if (ch === '&') out += '\\u0026';
    else if (code === 0x2028) out += '\\u2028';
    else if (code === 0x2029) out += '\\u2029';
    else out += ch;
  }
  return out + '"';
}

function isEmpty(spec: Spec, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (spec === 'string') return value === '';
  if (spec === 'bool') return value === false;
  if (spec === 'int') return value === 0;
  if (typeof spec === 'object' && 'slice' in spec) return Array.isArray(value) && value.length === 0;
  // Go never treats a struct as empty for omitempty; pointers are empty only when nil.
  return false;
}

function encodeValue(spec: Spec, value: unknown, path: string): string {
  if (spec === 'string') {
    if (value === undefined || value === null) return '""';
    if (typeof value !== 'string') throw new CanonicalEncodingError(`${path}: expected string`);
    return goQuote(value, path);
  }
  if (spec === 'bool') {
    if (value === undefined || value === null) return 'false';
    if (typeof value !== 'boolean') throw new CanonicalEncodingError(`${path}: expected boolean`);
    return value ? 'true' : 'false';
  }
  if (spec === 'int') {
    if (value === undefined || value === null) return '0';
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new CanonicalEncodingError(`${path}: expected integer`);
    return String(value);
  }
  if ('raw' in spec) {
    if (typeof value !== 'string') throw new CanonicalEncodingError(`${path}: expected pre-encoded JSON`);
    return value;
  }
  if ('ptr' in spec) {
    if (value === undefined || value === null) return 'null';
    return encodeValue(spec.ptr, value, path);
  }
  if ('slice' in spec) {
    if (value === undefined || value === null) return 'null';
    if (!Array.isArray(value)) throw new CanonicalEncodingError(`${path}: expected array`);
    return `[${value.map((item, index) => encodeValue(spec.slice, item, `${path}[${index}]`)).join(',')}]`;
  }
  const record = (value ?? {}) as Record<string, unknown>;
  if (typeof record !== 'object' || Array.isArray(record)) throw new CanonicalEncodingError(`${path}: expected object`);
  const known = new Set(spec.struct.map((field) => field.name));
  for (const key of Object.keys(record)) {
    if (!known.has(key) && record[key] !== undefined) throw new CanonicalEncodingError(`${path}.${key}: unknown field`);
  }
  const parts: string[] = [];
  for (const field of spec.struct) {
    const fieldValue = record[field.name];
    if (field.omitempty && isEmpty(field.spec, fieldValue)) continue;
    parts.push(`${goQuote(field.name)}:${encodeValue(field.spec, fieldValue, `${path}.${field.name}`)}`);
  }
  return `{${parts.join(',')}}`;
}

/** Encodes a value as the exact JSON text Go would produce for the described struct. */
export function encodeGo(spec: Spec, value: unknown): string {
  return encodeValue(spec, value, '$');
}

export function encodeGoBytes(spec: Spec, value: unknown): Buffer {
  return Buffer.from(encodeGo(spec, value), 'utf8');
}
