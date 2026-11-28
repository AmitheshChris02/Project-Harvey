// Ports for document storage, field extraction, source verification and signing.

export interface StoragePort {
  /** Stores bytes under a content-addressed key; storing identical bytes twice is a no-op. */
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
}

export type ExtractedInvoice = {
  fields: {
    documentNumber?: string;
    supplierName?: string;
    buyerName?: string;
    issueDate?: string;
    dueDate?: string;
    faceValueMinor?: string;
    currency?: string;
    financialYear?: string;
  };
  issues: Array<{ field: string; code: string }>;
  extractorVersion: string;
};

export interface ExtractorPort {
  extractInvoice(pdf: Buffer): Promise<ExtractedInvoice>;
}

export type VerificationRequest = {
  assetTypeCode: string;
  attemptNo: number;
  supplierParticipantId: string;
  documentNumber: string;
  financialYear?: string | null;
  faceValueMinor: string;
  currency: string;
  /** Canonical RegistrationStatement bytes the issuer signs on MATCH. */
  statementBytes: Buffer;
};

export type VerificationResult =
  | { status: 'MATCH'; issuerId: string; keyId: string; format: string; envelope: Buffer; isSimulated: boolean }
  | { status: 'MISMATCH'; reasonCode: string; field?: string }
  | { status: 'UNAVAILABLE'; reasonCode: string };

export interface VerifierPort {
  /** Returns the canonical reference the issuer will attest, before the statement exists. */
  lookupReference(request: Omit<VerificationRequest, 'statementBytes'>): Promise<
    { status: 'FOUND'; verifiedReference: string } | { status: 'MISMATCH'; reasonCode: string; field?: string } | { status: 'UNAVAILABLE'; reasonCode: string }
  >;
  /** Signs the final statement. Must refuse particulars that differ from its record. */
  attest(request: VerificationRequest): Promise<VerificationResult>;
}

export interface WalletPort {
  /** Signs with a dev key. Only available when DEMO_WALLET_ENABLED. */
  sign(keyId: string, domain: string, payload: Buffer): Promise<string>;
  hasKey(keyId: string): boolean;
}
