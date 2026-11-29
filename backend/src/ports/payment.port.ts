// Payment provider and Citi collection/paying-agent adapter. Every operation is idempotent per
// stable key (purchase ID, receipt reference or payout item attempt) and returns the signed
// receipt envelope the chaincode verifies.

export type SettlementTerms = {
  settlementId: string; consentDigest: string; buyerId: string; sellerId: string; totalMinor: string; currency: string;
};

/** EnvelopeSpec bytes ({payloadBase64, signatureBase64}) plus the decoded receipt payload. */
export type SignedReceipt = { reference: string; purpose: string; envelope: Buffer; payload: Record<string, string> };

export type ProviderResult =
  | { status: 'SUCCEEDED'; holdRef: string; receipt: SignedReceipt }
  | { status: 'DECLINED' | 'NOT_FOUND'; code: string };

export type OperationStatus = { status: 'NOT_FOUND' | 'PENDING' | 'SUCCEEDED' | 'FAILED'; holdRef?: string; receipt?: SignedReceipt };

export interface PaymentPort {
  readonly providerId: string;
  /** Earmarks buyer funds for a purchase. */
  placeHold(terms: SettlementTerms): Promise<ProviderResult>;
  /** Looks up the original operation (kind HOLD | RELEASE | CANCEL) for a purchase. */
  getStatus(kind: 'HOLD' | 'RELEASE' | 'CANCEL', settlementId: string): Promise<OperationStatus>;
  releaseToSeller(terms: SettlementTerms & { holdRef: string; transferTxId: string }): Promise<ProviderResult>;
  /** Releases an active hold, or certifies that none exists when holdRef is empty. */
  cancelHold(terms: SettlementTerms & { holdRef: string }): Promise<ProviderResult>;

  /** Citi-signed collection receipt by reference, or null when the bank has no such receipt. */
  collectionReceipt(agentId: string, reference: string): Promise<SignedReceipt | null>;
  /** Collection receipts posted to the account for one scheduled payment. */
  collectionReceipts(agentId: string, account: string, assetId: string, paymentId: string): Promise<SignedReceipt[]>;
  /** Pays one holder from the collection account for an approved batch item. */
  payout(input: {
    idempotencyKey: string; payoutItemId: string; assetId: string; paymentId: string; holderId: string; agentId: string;
    account: string; amountMinor: string; currency: string; batchDigest: string;
  }): Promise<SignedReceipt>;
}
