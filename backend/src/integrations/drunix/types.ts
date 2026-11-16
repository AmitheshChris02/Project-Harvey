export type LedgerState = 'DRAFT' | 'SUBMITTED' | 'PENDING_COMMIT' | 'COMMITTED' | 'FAILED';

export type AssetLedgerRecord = {
  assetId: string;
  assetType: 'INVOICE' | 'MUNICIPAL_BOND';
  lifecycleStatus: string;
  verificationStatus: string;
  pledgeStatus: string;
  currentOwnerId: string;
  updatedAt: string;
};

export type TransactionResult = {
  transactionId: string;
  committed: boolean;
  validationCode?: string;
};
