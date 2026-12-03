// ── New domain types ──────────────────────────────────────────────────────────
export type {
  SubmissionStatus,
  AssetSubmission,
  InvoiceFields,
  ReviewIssue,
  ValidationStage,
  TokenizationParams,
} from './invoice';

export type {
  OfferStatus,
  DirectOffer,
  QuoteRound,
} from './offer';

export type { DistributionMode } from './distribution';

export type {
  KycStatus,
  OrgVerificationStatus,
  ActivityLogEntry,
} from './profile';

// ── Existing types (unchanged) ────────────────────────────────────────────────
export type Role="ORIGINATOR"|"OBLIGOR"|"BANK_FINANCIER"|"CITI_BUYER"|"MUNICIPAL_ISSUER"|"PUBLIC_INVESTOR"|"CITI_OPERATIONS"|"NETWORK_ADMIN"|"REGULATOR_OBSERVER"|"VERIFIER";
export type AssetType="INVOICE"|"MUNICIPAL_BOND";
export type VerificationStatus="PENDING"|"VERIFIED"|"DISPUTED"|"REJECTED";
export type LedgerState="DRAFT"|"SUBMITTED"|"PENDING_COMMIT"|"COMMITTED"|"FAILED";
export type WorkflowState="CREATED"|"ELIGIBILITY_CHECKED"|"RESERVED"|"FUNDS_HOLD_PENDING"|"FUNDS_HELD"|"LEDGER_TRANSFER_PENDING"|"COMPLETED"|"REJECTED"|"FUNDS_HOLD_FAILED"|"LEDGER_TRANSFER_FAILED"|"COMPENSATION_PENDING"|"EXPIRED"|"CANCELLED";
export interface LedgerRef{state:LedgerState;transactionId?:string;validationCode?:string;committedAt?:string;errorMessage?:string}
export interface Document{ id:string;name:string;hash:string;uploadedAt:string;uploader?:string }
export interface Asset{assetId:string;assetType:AssetType;legalInstrumentType:string;title:string;issuerOrOriginator:{id:string;name:string};obligor:{id:string;name:string};currentOwner?:{id:string;name:string};faceValue:number;currency:"INR";issueDate:string;dueDateOrMaturity:string;verificationStatus:VerificationStatus;pledgeStatus:"FREE"|"PLEDGED";lifecycleStatus:"DRAFT"|"ACTIVE"|"SETTLED"|"REDEEMED"|"CANCELLED";transferRestrictions:string[];documents:Document[];ledger:LedgerRef;createdAt:string;updatedAt:string;invoice?:InvoiceDetails;bond?:BondDetails}
export interface InvoiceDetails{invoiceNumber:string;supplier:string;buyer:string;deliveryReference:string;goodsDescription:string;paymentTerms:number;acknowledgementStatus:"NOT_REQUESTED"|"PENDING"|"ACKNOWLEDGED"|"DISPUTED";disputeReason?:string;purchaseStatus:"NONE"|"REQUESTED_TO_CITI"|"OFFERED"|"ACCEPTED"|"SETTLING"|"PURCHASED"|"DECLINED";pledge?:{lender:string;securedObligationRef:string;amount:number}}
export interface BondDetails{issuer:string;projectReference:string;totalUnits:number;unitValue:number;couponRate:number;couponFrequency:"ANNUAL"|"SEMI_ANNUAL"|"QUARTERLY";maturityDate:string;unitsIssued:number;unitsAvailable:number;distributionStatus:number}
export interface BondHolding{assetId:string;holderId:string;holderName:string;units:number;acquiredAt:string}
export interface PurchaseRequest{id:string;assetId:string;requestedAt:string;status:string;originator:string;acknowledgementStatus:string}
export interface PurchaseOffer{offerId:string;requestId:string;assetId:string;offeredAmount:number;discountAmount:number;discountPercent:number;expiresAt:string;status:"PENDING"|"ACCEPTED"|"REJECTED"|"EXPIRED"}
export interface Listing{listingId:string;assetId:string;sellerId:string;sellerName:string;units:number;unitPrice:number;status:"OPEN"|"RESERVED"|"SOLD"|"CANCELLED";createdAt:string}
export interface EligibilityAttestation{status:"VERIFIED"|"PENDING"|"EXPIRED";reference:string;checkedAt:string}
export interface BusinessTransaction{id:string;reference:string;type:string;assetId:string;amountMinor:string|null;currency:string|null;counterparties:string[];workflowState:WorkflowState;events:{at:string;actor:string;action:string;note:string}[];ledger:LedgerRef;createdAt:string}
export interface User{ id:string;name:string;organization:string;organizationId?:string;role:Role;roles:Role[];permissions:string[];allowedWorkspaces:string[];defaultWorkspace:string;eligibility?:EligibilityAttestation}
export interface PortfolioData{holdings:BondHolding[];assets:Asset[];transactions:BusinessTransaction[]}
