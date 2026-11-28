import { generateEd25519, signDomain, verifyDomain, domainMessage } from '../../lib/crypto/ed25519';
import { INT64_MAX, divExact, formatQuantity, mulExact, parseQuantity, toBigInt } from '../../lib/money';
import { addDays, isDateOnly, isRfc3339Seconds, rfc3339Seconds } from '../../lib/time';
import { ledgerErrorCode, ledgerErrorStatus } from '../../lib/ledger/errors';
import { newAssetId } from '../../lib/ids';
import { isReference, isRuleCode } from '../../lib/ledger/patterns';

describe('Ed25519 domain signatures', () => {
  const pair = generateEd25519();
  const payload = Buffer.from('{"a":1}');

  it('produces raw 32-byte keys and 64-byte signatures that verify', () => {
    expect(Buffer.from(pair.publicKeyBase64, 'base64')).toHaveLength(32);
    const signature = signDomain(pair, 'harvey.asset-action.v1', payload);
    expect(Buffer.from(signature, 'base64')).toHaveLength(64);
    expect(verifyDomain(pair.publicKeyBase64, 'harvey.asset-action.v1', payload, signature)).toBe(true);
  });

  it('binds the domain, the payload and the key', () => {
    const signature = signDomain(pair, 'harvey.asset-action.v1', payload);
    expect(verifyDomain(pair.publicKeyBase64, 'harvey.rail-statement.v1', payload, signature)).toBe(false);
    expect(verifyDomain(pair.publicKeyBase64, 'harvey.asset-action.v1', Buffer.from('{"a":2}'), signature)).toBe(false);
    expect(verifyDomain(generateEd25519().publicKeyBase64, 'harvey.asset-action.v1', payload, signature)).toBe(false);
    expect(verifyDomain(pair.publicKeyBase64, 'harvey.asset-action.v1', payload, 'AAAA')).toBe(false);
    expect(verifyDomain('AAAA', 'harvey.asset-action.v1', payload, signature)).toBe(false);
  });

  it('separates the domain with exactly one zero byte', () => {
    expect(domainMessage('d', Buffer.from('p'))).toEqual(Buffer.from([0x64, 0x00, 0x70]));
  });
});

describe('quantities', () => {
  it('accepts only canonical int64 strings', () => {
    expect(parseQuantity('725000000')).toBe(725000000n);
    expect(parseQuantity('0', 0n)).toBe(0n);
    expect(parseQuantity(INT64_MAX.toString())).toBe(INT64_MAX);
    for (const bad of ['-1', '01', '1.0', ' 1', '', '0', '9223372036854775808', '1e3']) {
      expect(() => parseQuantity(bad)).toThrow();
    }
  });

  it('detects overflow and inexact division', () => {
    expect(mulExact(70000n, 100n)).toBe(7000000n);
    expect(() => mulExact(INT64_MAX, 2n)).toThrow('QUANTITY_OVERFLOW');
    expect(divExact(725000000n, 10000n)).toBe(72500n);
    expect(() => divExact(725000000n, 3n)).toThrow('INEXACT_UNIT_AMOUNT');
    expect(() => divExact(100n, 0n)).toThrow();
  });

  it('round-trips formatting and converts JSON numbers safely', () => {
    expect(formatQuantity(0n)).toBe('0');
    expect(formatQuantity(INT64_MAX)).toBe('9223372036854775807');
    expect(toBigInt(100)).toBe(100n);
    expect(() => toBigInt(1.5)).toThrow();
    expect(() => toBigInt(2 ** 60)).toThrow();
  });
});

describe('time formats', () => {
  it('formats and validates chaincode instants and dates', () => {
    expect(rfc3339Seconds(new Date('2026-12-01T10:00:00.789Z'))).toBe('2026-12-01T10:00:00Z');
    expect(isRfc3339Seconds('2026-12-01T10:00:00Z')).toBe(true);
    expect(isRfc3339Seconds('2026-12-01T10:00:00.000Z')).toBe(false);
    expect(isRfc3339Seconds('2026-12-01T10:00:00+05:30')).toBe(false);
    expect(isDateOnly('2027-02-29')).toBe(false);
    expect(addDays('2027-01-30', -3)).toBe('2027-01-27');
  });
});

describe('ledger error mapping and identifiers', () => {
  it('extracts codes and maps them to HTTP statuses', () => {
    expect(ledgerErrorCode('transaction returned with failure: ERR_STALE_ASSET')).toBe('ERR_STALE_ASSET');
    expect(ledgerErrorCode('error unmarshalling JSON')).toBe('ERR_CHAINCODE_INPUT');
    expect(ledgerErrorStatus('ERR_STALE_ASSET')).toBe(409);
    expect(ledgerErrorStatus('ERR_ASSET_NOT_FOUND')).toBe(404);
    expect(ledgerErrorStatus('ERR_UNAUTHORIZED')).toBe(403);
    expect(ledgerErrorStatus('ERR_INVALID_SIGNATURE')).toBe(422);
    expect(ledgerErrorStatus('ERR_PAYMENT_PROVIDER_NOT_CONFIGURED')).toBe(503);
    expect(ledgerErrorStatus('ERR_CHAINCODE_INPUT')).toBe(422);
  });

  it('creates asset IDs that satisfy the ledger reference pattern', () => {
    const id = newAssetId('INV', 2026);
    expect(id).toMatch(/^INV-2026-[2-9A-Z]{8}$/);
    expect(isReference(id)).toBe(true);
    expect(isRuleCode('GST_IRN')).toBe(true);
    expect(isRuleCode('gst')).toBe(false);
  });
});
