import { encodeGoBytes } from '../../lib/canonical/go-json';
import { EnvelopeSpec } from '../../lib/canonical/specs';
import { sha256Hex } from '../../lib/crypto/digest';
import { loadDemoSigner } from '../signing/demo-pem.adapter';

export function lookupFixtureReference(participantId: string, invoiceNumber: string, date: string) {
  if (/MISMATCH/i.test(invoiceNumber)) return null;
  // Like the original fixture, the reference follows the issuer, document
  // number and financial year, independently of PDF content or sale amount.
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 4 ? 1 : 0);
  return sha256Hex(JSON.stringify([participantId, invoiceNumber.toUpperCase(), year]));
}

export async function attestFixture(statement: Buffer): Promise<Buffer> {
  if (process.env.HARVEY_FIXTURE_VERIFIER !== 'true') throw new Error('Fixture verifier disabled');
  const issuer = await loadDemoSigner('demo-issuer');
  return encodeGoBytes(EnvelopeSpec, {
    payloadBase64: statement.toString('base64'),
    signatureBase64: issuer.sign('harvey.rail-statement.v1', statement),
  });
}
