import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { CanonicalEncodingError, encodeGo, goQuote } from '../../lib/canonical/go-json';
import {
  GOLDEN_SPECS,
  OpenOfferingSpec,
  ParticipantSpec,
  RegistrationStatementSpec,
  SigningKeySpec,
  actionPayloadSpec,
} from '../../lib/canonical/specs';

type Golden = { name: string; input: unknown; json: string; sha256: string };
const goldens: Golden[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../fixtures/golden/go-json.golden.json'), 'utf8'),
);

describe('Go-compatible canonical JSON', () => {
  it('has a spec for every golden fixture', () => {
    expect(goldens.length).toBeGreaterThanOrEqual(31);
    for (const golden of goldens) expect(GOLDEN_SPECS[golden.name]).toBeDefined();
  });

  it.each(goldens.map((g) => [g.name, g] as const))('matches Go bytes for %s', (_name, golden) => {
    const encoded = encodeGo(GOLDEN_SPECS[golden.name], golden.input);
    expect(encoded).toBe(golden.json);
    expect(createHash('sha256').update(encoded, 'utf8').digest('hex')).toBe(golden.sha256);
  });

  it('omits omitempty fields but keeps required empty strings', () => {
    const statement = encodeGo(RegistrationStatementSpec, {
      channelId: 'c',
      request: { sourceEvidence: {} },
      claimNamespace: 'GST_IRN',
      verifiedReference: 'r',
    });
    expect(statement.startsWith('{"channelId":"c"')).toBe(true);
    expect(statement).toContain('"fixedUnits":"","issueUnitPriceMinor":""');
    expect(statement).toContain('"definitionVersion":0');
  });

  it('flattens embedded operation fields first and drops empty optional fields', () => {
    const json = encodeGo(actionPayloadSpec(OpenOfferingSpec), {
      channelId: 'c',
      action: 'OpenOffering',
      keyId: 'k',
      request: { operationId: 'o', assetId: 'a', expectedLedgerVersion: '1', offeringId: 'f', valuationId: '', mode: 'PUBLIC', totalUnits: '1', offeredUnits: '1', closesAt: 't' },
    });
    expect(json).toBe(
      '{"channelId":"c","action":"OpenOffering","keyId":"k","request":{"operationId":"o","assetId":"a","expectedLedgerVersion":"1","offeringId":"f","mode":"PUBLIC","totalUnits":"1","offeredUnits":"1","closesAt":"t"}}',
    );
  });

  it('omits false booleans and empty slices only when tagged omitempty', () => {
    expect(encodeGo(ParticipantSpec, { financialInstitution: false, additionalRelays: [], id: 'p', admitted: false, registrarIdentity: 'r' })).toBe(
      '{"id":"p","admitted":false,"registrarIdentity":"r"}',
    );
    expect(encodeGo(SigningKeySpec, { id: 'k', ownerId: 'o', publicKeyBase64: 'x' })).toBe(
      '{"id":"k","ownerId":"o","publicKeyBase64":"x","revoked":false}',
    );
  });

  it('escapes HTML characters and line separators like Go', () => {
    expect(goQuote('a<b>&c  "\\')).toBe('"a\\u003cb\\u003e\\u0026c\\u2028\\u2029\\"\\\\"');
    expect(goQuote('₹ தமிழ்')).toBe('"₹ தமிழ்"');
  });

  it('rejects control characters, lone surrogates and unknown fields', () => {
    expect(() => goQuote('line\nbreak')).toThrow(CanonicalEncodingError);
    expect(() => goQuote('\ud800x')).toThrow(CanonicalEncodingError);
    expect(() => encodeGo(SigningKeySpec, { id: 'k', ownerId: 'o', publicKeyBase64: 'x', extra: 1 })).toThrow(/unknown field/);
    expect(() => encodeGo(SigningKeySpec, { id: 1 })).toThrow(/expected string/);
  });
});
