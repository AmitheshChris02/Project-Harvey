// Deterministic stand-in for the GST Invoice Registration Portal / ISIN registry (plan section 13).
// Behaviour by document number: contains "MISMATCH" → amount mismatch; contains "TIMEOUT" →
// unavailable for the first two attempts. Everything else matches. Results are labelled simulated.
import { encodeGoBytes } from '../../lib/canonical/go-json';
import { EnvelopeSpec } from '../../lib/canonical/specs';
import { signDomain, type Ed25519KeyPair } from '../../lib/crypto/ed25519';
import { sha256Hex } from '../../lib/crypto/digest';
import { EVIDENCE_FORMAT, ISSUER_KEY_ID, ISSUER_PARTICIPANT_ID } from '../../config/ledger-catalog';
import type { VerificationRequest, VerificationResult, VerifierPort } from '../../ports/intake.ports';

export const RAIL_STATEMENT_DOMAIN = 'harvey.rail-statement.v1';

export class FixtureVerifierAdapter implements VerifierPort {
  constructor(private readonly issuerKey: Ed25519KeyPair) {}

  private reference(request: Omit<VerificationRequest, 'statementBytes'>): string {
    if (request.assetTypeCode === 'MUNICIPAL_BOND') return request.documentNumber.toUpperCase();
    return sha256Hex(`IRN|${request.supplierParticipantId}|${request.documentNumber.toUpperCase()}|${request.financialYear ?? ''}`);
  }

  private check(request: Omit<VerificationRequest, 'statementBytes'>) {
    const number = request.documentNumber.toUpperCase();
    if (number.includes('TIMEOUT') && request.attemptNo <= 2) return { status: 'UNAVAILABLE' as const, reasonCode: 'SOURCE_TIMEOUT' };
    if (number.includes('MISMATCH')) return { status: 'MISMATCH' as const, reasonCode: 'AMOUNT_MISMATCH', field: 'faceValueMinor' };
    return null;
  }

  async lookupReference(request: Omit<VerificationRequest, 'statementBytes'>) {
    const failure = this.check(request);
    if (failure) return failure;
    return { status: 'FOUND' as const, verifiedReference: this.reference(request) };
  }

  async attest(request: VerificationRequest): Promise<VerificationResult> {
    const failure = this.check(request);
    if (failure) return failure;
    const statement = JSON.parse(request.statementBytes.toString('utf8')) as {
      verifiedReference: string;
      request: { faceValueMinor: string; currency: string; originatorOrgId: string };
    };
    // The issuer only signs particulars that match its own record.
    if (
      statement.verifiedReference !== this.reference(request) ||
      statement.request.faceValueMinor !== request.faceValueMinor ||
      statement.request.currency !== request.currency ||
      statement.request.originatorOrgId !== request.supplierParticipantId
    ) {
      return { status: 'MISMATCH', reasonCode: 'STATEMENT_PARTICULARS_DIFFER' };
    }
    const envelope = encodeGoBytes(EnvelopeSpec, {
      payloadBase64: request.statementBytes.toString('base64'),
      signatureBase64: signDomain(this.issuerKey, RAIL_STATEMENT_DOMAIN, request.statementBytes),
    });
    return { status: 'MATCH', issuerId: ISSUER_PARTICIPANT_ID, keyId: ISSUER_KEY_ID, format: EVIDENCE_FORMAT, envelope, isSimulated: true };
  }
}
