export type OfferStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'COUNTER_PROPOSED'
  | 'AGREED'
  | 'EXPIRED';

export interface QuoteRound {
  roundNumber: number;         // 1–10
  proposingParty: 'ORIGINATOR' | 'RECEIVER';
  units: number;
  unitPrice: number;
  totalDealValue: number;
  note?: string;
  timestamp: string;
  status: 'PENDING_RESPONSE' | 'ACCEPTED' | 'REJECTED' | 'COUNTER_PROPOSED';
}

export interface DirectOffer {
  offerId: string;
  invoiceAssetId: string;
  originatorOrgId: string;
  receiverOrgId: string;
  status: OfferStatus;
  rounds: QuoteRound[];
  createdAt: string;
  expiresAt?: string;
}
