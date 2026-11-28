// Payment provider contract (plan sections 7.3 and 9.1). Every operation is idempotent per
// settlement or reference and returns a signed receipt envelope the chaincode verifies.

export type SettlementTerms = {
  settlementId: string;
  consentDigest: string;
  buyerId: string;
  sellerId: string;
  totalMinor: string;
  currency: string;
};

export type PaymentResult =
  | { status: 'HELD' | 'RELEASED' | 'CANCELLED'; holdRef: string; operationRef: string; envelope: Buffer }
  | { status: 'INSUFFICIENT_FUNDS' | 'HOLD_NOT_FOUND'; operationRef: string };

export type ServicingResult =
  | { status: 'POSTED' | 'PAID' | 'FAILED'; operationRef: string; envelope: Buffer }
  | { status: 'INSUFFICIENT_FUNDS'; operationRef: string };

export interface PaymentPort {
  readonly providerId: string;
  placeHold(terms: SettlementTerms): Promise<PaymentResult>;
  releaseToSeller(terms: SettlementTerms & { holdRef: string; transferTxId: string }): Promise<PaymentResult>;
  /** Releases an active hold, or certifies that none exists (holdRef empty). */
  cancelHold(terms: SettlementTerms & { holdRef: string | null }): Promise<PaymentResult>;
  /** Simulated incoming payer funds into the agent's collection account. */
  collect(input: { assetId: string; paymentId: string; payerId: string; agentId: string; account: string; amountMinor: string; currency: string; reference: string }): Promise<ServicingResult>;
  /** Pays one holder from the collection account for an approved batch. */
  payout(input: { assetId: string; paymentId: string; holderId: string; agentId: string; account: string; amountMinor: string; currency: string; reference: string; batchDigest: string; fail?: boolean }): Promise<ServicingResult>;
  balance(participantId: string): Promise<{ balanceMinor: bigint; heldMinor: bigint }>;
}
