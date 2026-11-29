// Field specs for chaincode structs, in Go declaration order (chaincode/trusted-asset/model).
// Embedded structs are flattened in place, exactly where Go declares them.
import { B, F, I, S, struct, type FieldSpec, type Spec } from './go-json';

const OP: FieldSpec[] = [S('operationId'), S('assetId'), S('expectedLedgerVersion')];

export const SigningKeySpec = struct(S('id'), S('ownerId'), S('publicKeyBase64'), B('revoked'));
export const KeyRequestSpec = struct(F('key', SigningKeySpec), S('proofOfPossession'));
export const ParticipantSpec = struct(
  B('financialInstitution', true),
  F('additionalRelays', { slice: 'string' }, true),
  S('id'),
  B('admitted'),
  S('registrarIdentity'),
);
export const WorkflowSpec = struct(
  B('requireCouponTerms', true),
  B('requirePayerAcknowledgement'),
  S('custodianOrgId'),
  S('custodianKeyId'),
  S('valuationKeyId', true),
  S('unitSupplyRule'),
  S('minUnits'),
  S('maxUnits'),
);
export const DefinitionSpec = struct(
  S('typeCode'),
  I('version'),
  S('evidenceFormat'),
  S('claimNamespace', true),
  S('issuerKeyId', true),
  F('workflow', { ptr: WorkflowSpec }, true),
);
export const EvidenceReferenceSpec = struct(S('issuerId'), S('keyId'), S('format'), S('hash'));
export const RegisterAssetRequestSpec = struct(
  S('operationId'),
  S('assetId'),
  S('assetTypeCode'),
  I('definitionVersion'),
  S('submissionVersionId'),
  S('originatorOrgId'),
  S('counterpartyOrgId'),
  S('claimFingerprint'),
  S('documentHash'),
  S('attributesHash'),
  S('faceValueMinor'),
  S('currency'),
  S('issueDate'),
  S('maturityDate'),
  F('sourceEvidence', EvidenceReferenceSpec),
);
export const PaymentTermsSpec = struct(S('id'), S('kind'), S('recordDate'), S('dueDate'), S('amountMinor'));
export const PaymentScheduleSpec = struct(
  S('payerId'),
  S('agentId'),
  S('collectionAccount'),
  F('payments', { slice: PaymentTermsSpec }),
);
export const RegistrationStatementSpec = struct(
  F('schedule', { ptr: PaymentScheduleSpec }, true),
  S('channelId'),
  F('request', RegisterAssetRequestSpec),
  S('claimNamespace'),
  S('verifiedReference'),
  S('fixedUnits'),
  S('issueUnitPriceMinor'),
);
export const EnvelopeSpec = struct(S('payloadBase64'), S('signatureBase64'));
export const SignatureSpec = struct(S('keyId'), S('signatureBase64'));
export const RegistrationProofSpec = struct(
  F('supplierApproval', SignatureSpec),
  S('signedSubmissionBase64'),
  S('issuerSignedEvidenceBase64'),
);

export const RecordVerificationSpec = struct(
  ...OP,
  S('gateCode'),
  S('decision'),
  S('documentHash'),
  S('evidenceHash', true),
  S('reasonCode', true),
);
/** model.CouponTerms. Bonds only; invoices omit couponTerms entirely. */
export const CouponTermsSpec = struct(
  S('projectValueMinor'),
  I('annualCouponBps'),
  I('paymentsPerYear'),
  S('collectionAccount'),
);
export const AnchorValuationSpec = struct(
  ...OP,
  S('valuationId'),
  S('custodianAttestationId'),
  S('amountMinor'),
  S('currency'),
  S('minUnits'),
  S('maxUnits'),
  S('unitPriceMinor'),
  S('calculationHash', true),
  F('couponTerms', { ptr: CouponTermsSpec }, true),
);
export const ValuationDecisionSpec = struct(...OP, S('valuationId'), S('decision'), S('reasonCode', true));
export const OpenOfferingSpec = struct(
  ...OP,
  S('offeringId'),
  S('valuationId', true),
  S('mode'),
  S('totalUnits'),
  S('offeredUnits'),
  S('closesAt'),
  S('inviteeId', true),
);
export const CloseOfferingSpec = struct(...OP, S('offeringId'));
export const ResaleListingSpec = struct(
  ...OP,
  S('offeringId'),
  S('sellerId'),
  S('mode'),
  S('units'),
  S('unitPriceMinor', true),
  S('dealTotalMinor', true),
  S('inviteeId', true),
  S('closesAt'),
);
export const BeginCancellationSpec = struct(S('settlementId'), S('reasonCode'));
export const PaymentActionSpec = struct(S('settlementId'), S('proofHash'));

/** Payload signed in domain harvey.asset-action.v1. */
export const actionPayloadSpec = (request: Spec): Spec =>
  struct(S('channelId'), S('action'), S('keyId'), F('request', request));

export const PurchaseInstructionSpec = struct(
  S('channelId'),
  S('purchaseId'),
  S('offeringId'),
  S('assetId'),
  S('buyerId'),
  S('sellerId'),
  S('units'),
  S('unitPriceMinor'),
  S('totalMinor'),
  S('currency'),
  S('expiresAt'),
  S('keyId'),
);
export const PaymentReceiptSpec = struct(
  S('channelId'),
  S('purpose'),
  S('providerId'),
  S('keyId'),
  S('settlementId'),
  S('consentDigest'),
  S('buyerId'),
  S('sellerId'),
  S('totalMinor'),
  S('currency'),
  S('holdRef'),
  S('operationRef'),
  S('transferTxId'),
);
export const PaymentIdSpec = struct(S('assetId'), S('paymentId'));
export const ServicingReceiptSpec = struct(
  S('postedAt'),
  S('assetId'),
  S('paymentId'),
  S('channelId'),
  S('agentId'),
  S('keyId'),
  S('reference'),
  S('purpose'),
  S('account'),
  S('partyId'),
  S('amountMinor'),
  S('currency'),
  S('batchDigest'),
);
export const ServicingProofSpec = struct(S('assetId'), S('paymentId'), S('proofHash'));
export const ScheduleAssignmentSpec = struct(S('assetId'), F('schedule', PaymentScheduleSpec), S('keyId'));
export const SchedulePayloadSpec = struct(S('channelId'), F('request', ScheduleAssignmentSpec));
export const ClaimReferenceSpec = struct(S('namespace'), S('reference'));
export const LookupSpec = struct(S('submitterScope'), S('operationId'));

/** Specs keyed by golden fixture name, used by the golden test. */
export const GOLDEN_SPECS: Record<string, Spec> = {
  signingKey: SigningKeySpec,
  keyRequest: KeyRequestSpec,
  participant: ParticipantSpec,
  participantInstitution: ParticipantSpec,
  definitionInvoice: DefinitionSpec,
  definitionBond: DefinitionSpec,
  registerAssetRequest: RegisterAssetRequestSpec,
  statementInvoice: RegistrationStatementSpec,
  statementBondNoSchedule: RegistrationStatementSpec,
  envelope: EnvelopeSpec,
  registrationProof: RegistrationProofSpec,
  actionVerificationMinimal: actionPayloadSpec(RecordVerificationSpec),
  actionVerificationFull: actionPayloadSpec(RecordVerificationSpec),
  actionValuation: actionPayloadSpec(AnchorValuationSpec),
  actionDecision: actionPayloadSpec(ValuationDecisionSpec),
  actionOpenPublic: actionPayloadSpec(OpenOfferingSpec),
  actionOpenSingleNoValuation: actionPayloadSpec(OpenOfferingSpec),
  actionClose: actionPayloadSpec(CloseOfferingSpec),
  actionResalePublic: actionPayloadSpec(ResaleListingSpec),
  actionResaleSingle: actionPayloadSpec(ResaleListingSpec),
  actionCancel: actionPayloadSpec(BeginCancellationSpec),
  purchasePublic: PurchaseInstructionSpec,
  purchaseInstitutional: PurchaseInstructionSpec,
  paymentReceiptHeld: PaymentReceiptSpec,
  paymentReceiptCancelNoHold: PaymentReceiptSpec,
  servicingReceipt: ServicingReceiptSpec,
  servicingProof: ServicingProofSpec,
  scheduleAssignment: SchedulePayloadSpec,
  claimReference: ClaimReferenceSpec,
  lookup: LookupSpec,
  escaping: SigningKeySpec,
};
