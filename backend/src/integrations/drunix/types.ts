// TypeScript mirrors of chaincode/trusted-asset/model. Quantities are decimal strings.

export type Signature = { keyId: string; signatureBase64: string };
export type Envelope = { payloadBase64: string; signatureBase64: string };
export type SigningKey = { id: string; ownerId: string; publicKeyBase64: string; revoked: boolean };
export type KeyRequest = { key: SigningKey; proofOfPossession: string };
export type Participant = {
  financialInstitution?: boolean;
  additionalRelays?: string[];
  id: string;
  admitted: boolean;
  registrarIdentity: string;
};
export type Workflow = {
  requirePayerAcknowledgement: boolean;
  custodianOrgId: string;
  custodianKeyId: string;
  valuationKeyId?: string;
  unitSupplyRule: string;
  minUnits: string;
  maxUnits: string;
};
export type Definition = {
  typeCode: string;
  version: number;
  evidenceFormat: string;
  claimNamespace?: string;
  issuerKeyId?: string;
  workflow?: Workflow;
};
export type ClaimReference = { namespace: string; reference: string };
export type EvidenceReference = { issuerId: string; keyId: string; format: string; hash: string };
export type RegisterAssetRequest = {
  operationId: string;
  assetId: string;
  assetTypeCode: string;
  definitionVersion: number;
  submissionVersionId: string;
  originatorOrgId: string;
  counterpartyOrgId: string;
  claimFingerprint: string;
  documentHash: string;
  attributesHash: string;
  faceValueMinor: string;
  currency: string;
  issueDate: string;
  maturityDate: string;
  sourceEvidence: EvidenceReference;
};
export type PaymentTerms = { id: string; kind: 'INTEREST' | 'PRINCIPAL'; recordDate: string; dueDate: string; amountMinor: string };
export type PaymentSchedule = { payerId: string; agentId: string; collectionAccount: string; payments: PaymentTerms[] };
export type RegistrationStatement = {
  schedule?: PaymentSchedule;
  channelId: string;
  request: RegisterAssetRequest;
  claimNamespace: string;
  verifiedReference: string;
  fixedUnits: string;
  issueUnitPriceMinor: string;
};
export type RegistrationProof = {
  supplierApproval: Signature;
  signedSubmissionBase64: string;
  issuerSignedEvidenceBase64: string;
};
export type AssetOperation = { operationId: string; assetId: string; expectedLedgerVersion: string };
export type RecordVerificationRequest = AssetOperation & {
  gateCode: 'PAYER_ACKNOWLEDGEMENT' | 'CUSTODIAN_VERIFICATION';
  decision: 'ACKNOWLEDGED' | 'DISPUTED' | 'PASSED' | 'FAILED';
  documentHash: string;
  evidenceHash?: string;
  reasonCode?: string;
};
export type AnchorValuationRequest = AssetOperation & {
  valuationId: string;
  custodianAttestationId: string;
  amountMinor: string;
  currency: string;
  calculationHash?: string;
};
export type ValuationDecisionRequest = AssetOperation & { valuationId: string; decision: 'ACCEPTED' | 'REJECTED'; reasonCode?: string };
export type OpenOfferingRequest = AssetOperation & {
  offeringId: string;
  valuationId?: string;
  mode: 'PUBLIC' | 'SINGLE';
  totalUnits: string;
  offeredUnits: string;
  closesAt: string;
  inviteeId?: string;
};
export type CloseOfferingRequest = AssetOperation & { offeringId: string };
export type ResaleListingRequest = AssetOperation & {
  offeringId: string;
  sellerId: string;
  mode: 'PUBLIC' | 'SINGLE';
  units: string;
  unitPriceMinor?: string;
  dealTotalMinor?: string;
  inviteeId?: string;
  closesAt: string;
};
export type BeginCancellationRequest = { settlementId: string; reasonCode: string };
export type PaymentActionRequest = { settlementId: string; proofHash: string };
export type PurchaseInstruction = {
  channelId: string;
  purchaseId: string;
  offeringId: string;
  assetId: string;
  buyerId: string;
  sellerId: string;
  units: string;
  unitPriceMinor: string;
  totalMinor: string;
  currency: string;
  expiresAt: string;
  keyId: string;
};
export type PaymentPurpose = 'FUNDS_HELD' | 'FUNDS_RELEASED' | 'SETTLEMENT_CANCELLED';
export type PaymentReceipt = {
  channelId: string;
  purpose: PaymentPurpose;
  providerId: string;
  keyId: string;
  settlementId: string;
  consentDigest: string;
  buyerId: string;
  sellerId: string;
  totalMinor: string;
  currency: string;
  holdRef: string;
  operationRef: string;
  transferTxId: string;
};
export type PaymentId = { assetId: string; paymentId: string };
export type ServicingReceipt = PaymentId & {
  postedAt: string;
  channelId: string;
  agentId: string;
  keyId: string;
  reference: string;
  purpose: 'COLLECTION' | 'PAID' | 'FAILED' | 'UNKNOWN';
  account: string;
  partyId: string;
  amountMinor: string;
  currency: string;
  batchDigest: string;
};
export type ServicingProof = PaymentId & { proofHash: string };
export type ScheduleAssignment = { assetId: string; schedule: PaymentSchedule; keyId: string };

// ---- results returned by the chaincode ----
export type WriteResult = { operationId: string; assetId?: string; ledgerVersion: string; state: string; recordId: string };
export type ReservationResult = { purchaseId: string; consentDigest: string; reservationTxId: string };
export type LedgerAsset = {
  schedule?: PaymentSchedule;
  claimNamespace?: string;
  verifiedReference?: string;
  fixedUnits?: string;
  issueUnitPriceMinor?: string;
  totalUnits?: string;
  activeOfferingId?: string;
  custodianAttestationId?: string;
  valuationId?: string;
  assetId: string;
  assetTypeCode: string;
  definitionVersion: number;
  submissionVersionId: string;
  originatorOrgId: string;
  counterpartyOrgId: string;
  claimFingerprint: string;
  documentHash: string;
  attributesHash: string;
  faceValueMinor: string;
  currency: string;
  issueDate: string;
  maturityDate: string;
  sourceEvidence: EvidenceReference;
  state: string;
  ledgerVersion: string;
  createdBy: string;
  createdAtTx: string;
};
export type LedgerHolding = { assetId: string; ownerId: string; ownedUnits: string; lockedUnits: string };
export type LedgerOffering = OpenOfferingRequest & {
  secondary?: boolean;
  dealTotalMinor?: string;
  ownerId: string;
  status: 'OPEN' | 'CLOSING' | 'CLOSED';
  availableUnits: string;
  reservedUnits: string;
  unitFaceMinor: string;
  unitPriceMinor: string;
  currency: string;
};
export type LedgerSettlement = ReservationResult & {
  terms: PurchaseInstruction;
  providerId: string;
  state: 'RESERVED' | 'CANCELLATION_PENDING' | 'CANCELLED' | 'PAYMENT_RELEASE_PENDING' | 'COMPLETED';
  sellerApprovalKeyId?: string;
  holdRef?: string;
  holdProofHash?: string;
  transferTxId?: string;
  releaseProofHash?: string;
  cancelProofHash?: string;
  cancellationReason?: string;
};
export type ScheduledPayment = PaymentId & {
  terms: PaymentTerms;
  currency: string;
  collectedMinor: string;
  outstandingMinor: string;
  status: string;
  due: boolean;
  overdue: boolean;
};
export type RecordSnapshot = PaymentId & { totalUnits: string; holders: Array<{ holderId: string; units: string }> | null };
export type PayoutItem = { holderId: string; amountMinor: string; status: string };
export type PayoutBatch = PaymentId & { maker: string; checker: string; digest: string; items: PayoutItem[] | null };
export type RegistrationLookup = { found: boolean; result?: WriteResult };
