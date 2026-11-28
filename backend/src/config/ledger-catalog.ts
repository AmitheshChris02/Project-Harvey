// Ledger participants, signing keys and asset definitions seeded on the rail (plan sections 3.5 and 3.6).
import type { AppRole } from '../types';

export type KeyPurpose =
  | 'SUBMISSION'
  | 'PAYER'
  | 'CUSTODY'
  | 'VALUATION'
  | 'TREASURY'
  | 'INVESTOR'
  | 'ISSUER'
  | 'PAYMENT_PROVIDER'
  | 'SERVICING_AGENT';
export type LedgerKeyCategory = 'SIGNERKEY' | 'ISSUERKEY' | 'PAYMENTKEY';

export type ParticipantEntry = {
  participantId: string;
  organizationName: string;
  mspId: string;
  financialInstitution: boolean;
  /** Extra Fabric identities allowed to relay for this participant (by identity name). */
  additionalRelays?: Array<'checker'>;
};

export type KeyEntry = { keyId: string; participantId: string; purpose: KeyPurpose; category: LedgerKeyCategory };

export const PARTICIPANTS: ParticipantEntry[] = [
  { participantId: 'ORG-STEELCO', organizationName: 'SteelCo Pvt Ltd', mspId: 'MarketParticipantMSP', financialInstitution: false },
  { participantId: 'ORG-TATA', organizationName: 'Tata Motors', mspId: 'MarketParticipantMSP', financialInstitution: false },
  { participantId: 'ORG-CITI', organizationName: 'Citibank', mspId: 'CitiMSP', financialInstitution: true, additionalRelays: ['checker'] },
  { participantId: 'ORG-HDFC', organizationName: 'HDFC Bank', mspId: 'MarketParticipantMSP', financialInstitution: true },
  { participantId: 'ORG-CHENNAI', organizationName: 'Chennai Municipal Corporation', mspId: 'MarketParticipantMSP', financialInstitution: false },
  { participantId: 'ORG-PRIYA', organizationName: 'Priya Capital', mspId: 'MarketParticipantMSP', financialInstitution: false },
  { participantId: 'ORG-IRP', organizationName: 'GST Invoice Registration Portal (simulated)', mspId: 'MarketParticipantMSP', financialInstitution: false },
  { participantId: 'ORG-PAYSIM', organizationName: 'Payment Simulator', mspId: 'MarketParticipantMSP', financialInstitution: false },
];

export const KEYS: KeyEntry[] = [
  { keyId: 'KEY-STEELCO-1', participantId: 'ORG-STEELCO', purpose: 'SUBMISSION', category: 'SIGNERKEY' },
  { keyId: 'KEY-TATA-1', participantId: 'ORG-TATA', purpose: 'PAYER', category: 'SIGNERKEY' },
  { keyId: 'KEY-CITI-CUSTODY-1', participantId: 'ORG-CITI', purpose: 'CUSTODY', category: 'SIGNERKEY' },
  { keyId: 'KEY-CITI-VALUATION-1', participantId: 'ORG-CITI', purpose: 'VALUATION', category: 'SIGNERKEY' },
  { keyId: 'KEY-CITI-TREASURY-1', participantId: 'ORG-CITI', purpose: 'TREASURY', category: 'SIGNERKEY' },
  { keyId: 'KEY-HDFC-1', participantId: 'ORG-HDFC', purpose: 'TREASURY', category: 'SIGNERKEY' },
  { keyId: 'KEY-CHENNAI-1', participantId: 'ORG-CHENNAI', purpose: 'SUBMISSION', category: 'SIGNERKEY' },
  { keyId: 'KEY-PRIYA-1', participantId: 'ORG-PRIYA', purpose: 'INVESTOR', category: 'SIGNERKEY' },
  { keyId: 'KEY-IRP-1', participantId: 'ORG-IRP', purpose: 'ISSUER', category: 'ISSUERKEY' },
  { keyId: 'KEY-PAYSIM-1', participantId: 'ORG-PAYSIM', purpose: 'PAYMENT_PROVIDER', category: 'PAYMENTKEY' },
  { keyId: 'KEY-CITI-AGENT-1', participantId: 'ORG-CITI', purpose: 'SERVICING_AGENT', category: 'PAYMENTKEY' },
];

/** The key purpose each role signs with. Originators sign every owner action with their submission key. */
export const ROLE_KEY_PURPOSE: Partial<Record<AppRole, KeyPurpose>> = {
  ORIGINATOR: 'SUBMISSION',
  MUNICIPAL_ISSUER: 'SUBMISSION',
  OBLIGOR: 'PAYER',
  CITI_OPERATIONS: 'CUSTODY',
  CITI_VALUATION: 'VALUATION',
  CITI_BUYER: 'TREASURY',
  BANK_FINANCIER: 'TREASURY',
  PUBLIC_INVESTOR: 'INVESTOR',
};

export const EVIDENCE_FORMAT = 'HARVEY_RAIL_STATEMENT_V1';
export const ISSUER_KEY_ID = 'KEY-IRP-1';
export const ISSUER_PARTICIPANT_ID = 'ORG-IRP';
export const PAYMENT_PROVIDER_KEY_ID = 'KEY-PAYSIM-1';
export const SERVICING_AGENT_KEY_ID = 'KEY-CITI-AGENT-1';
export const CUSTODIAN_PARTICIPANT_ID = 'ORG-CITI';

export type DefinitionEntry = {
  typeCode: 'INVOICE' | 'MUNICIPAL_BOND';
  version: number;
  evidenceFormat: string;
  claimNamespace: string;
  issuerKeyId: string;
  workflow: {
    requirePayerAcknowledgement: boolean;
    custodianOrgId: string;
    custodianKeyId: string;
    valuationKeyId?: string;
    unitSupplyRule: 'AT_FIRST_OFFERING' | 'AT_REGISTRATION';
    minUnits: string;
    maxUnits: string;
  };
};

export const DEFINITIONS: DefinitionEntry[] = [
  {
    typeCode: 'INVOICE', version: 1, evidenceFormat: EVIDENCE_FORMAT, claimNamespace: 'GST_IRN', issuerKeyId: ISSUER_KEY_ID,
    workflow: { requirePayerAcknowledgement: true, custodianOrgId: 'ORG-CITI', custodianKeyId: 'KEY-CITI-CUSTODY-1',
      valuationKeyId: 'KEY-CITI-VALUATION-1', unitSupplyRule: 'AT_FIRST_OFFERING', minUnits: '1', maxUnits: '100000' },
  },
  {
    typeCode: 'MUNICIPAL_BOND', version: 1, evidenceFormat: EVIDENCE_FORMAT, claimNamespace: 'SEBI_ISIN', issuerKeyId: ISSUER_KEY_ID,
    workflow: { requirePayerAcknowledgement: false, custodianOrgId: 'ORG-CITI', custodianKeyId: 'KEY-CITI-CUSTODY-1',
      unitSupplyRule: 'AT_REGISTRATION', minUnits: '1', maxUnits: '10000000' },
  },
];

export const definitionFor = (typeCode: string) => DEFINITIONS.find((d) => d.typeCode === typeCode);

/** Opening simulated bank balances in paise. */
export const SIM_OPENING_BALANCES: Record<string, bigint> = {
  'ORG-STEELCO': 0n,
  'ORG-TATA': 1_000_000_000n, // Rs 1 crore
  'ORG-CITI': 10_000_000_000n, // Rs 100 crore
  'ORG-HDFC': 5_000_000_000n, // Rs 50 crore
  'ORG-CHENNAI': 20_000_000_000n, // Rs 200 crore (coupon and principal funding)
  'ORG-PRIYA': 100_000_000n, // Rs 10 lakh
};
