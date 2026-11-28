// Typed builders for every chaincode function (plan section 3.2). Each returns a LedgerCall
// without identity; LedgerOperationService or the caller supplies the identity.
import { encodeGo } from '../../lib/canonical/go-json';
import * as specs from '../../lib/canonical/specs';
import type { ContractName, LedgerCall } from '../../ports/ledger.port';
import type * as T from './types';

export type CallSpec = Omit<LedgerCall, 'identity'>;

const call = (contract: ContractName, fn: string, args: string[], transient?: Record<string, Buffer>): CallSpec => ({
  contract,
  fn,
  args,
  transient,
});
const json = (spec: Parameters<typeof encodeGo>[0], value: unknown) => encodeGo(spec, value);
const raw = (value: string) => Buffer.from(value, 'utf8');

// ---------------------------------------------------------------- governance and identity
export const governance = {
  bootstrap: () => call('GovernanceContract', 'BootstrapGovernance', []),
  upsertParticipant: (p: T.Participant) => call('GovernanceContract', 'UpsertParticipant', [json(specs.ParticipantSpec, p)]),
  registerSignerKey: (r: T.KeyRequest) =>
    call('IdentityContract', 'RegisterParticipantSigningKey', [json(specs.KeyRequestSpec, r)]),
  revokeSignerKey: (keyId: string) => call('IdentityContract', 'RevokeParticipantSigningKey', [keyId]),
  registerIssuerKey: (r: T.KeyRequest) => call('GovernanceContract', 'RegisterIssuerKey', [json(specs.KeyRequestSpec, r)]),
  revokeIssuerKey: (keyId: string) => call('GovernanceContract', 'RevokeIssuerKey', [keyId]),
  registerPaymentAttestor: (r: T.KeyRequest) =>
    call('GovernanceContract', 'RegisterPaymentAttestor', [json(specs.KeyRequestSpec, r)]),
  revokePaymentAttestor: (keyId: string) => call('GovernanceContract', 'RevokePaymentAttestor', [keyId]),
  activatePaymentProvider: (keyId: string) => call('GovernanceContract', 'ActivatePaymentProvider', [keyId]),
  activateDefinition: (d: T.Definition) => call('GovernanceContract', 'ActivateDefinition', [json(specs.DefinitionSpec, d)]),
  linkClaimAlias: (alias: T.ClaimReference, canonical: T.ClaimReference) =>
    call('GovernanceContract', 'LinkClaimAlias', [json(specs.ClaimReferenceSpec, alias), json(specs.ClaimReferenceSpec, canonical)]),
  assignPaymentSchedule: (r: T.ScheduleAssignment, approval: T.Signature) =>
    call('GovernanceContract', 'AssignPaymentSchedule', [json(specs.ScheduleAssignmentSpec, r)], {
      scheduleApproval: raw(json(specs.SignatureSpec, approval)),
    }),
};

// ---------------------------------------------------------------- asset lifecycle
const approval = (sig: T.Signature) => ({ actionApproval: raw(json(specs.SignatureSpec, sig)) });

export const asset = {
  register: (r: T.RegisterAssetRequest, proof: T.RegistrationProof) =>
    call('AssetContract', 'RegisterAsset', [json(specs.RegisterAssetRequestSpec, r)], {
      registrationProof: raw(json(specs.RegistrationProofSpec, proof)),
    }),
  recordVerification: (r: T.RecordVerificationRequest, sig: T.Signature) =>
    call('AssetContract', 'RecordVerification', [json(specs.RecordVerificationSpec, r)], approval(sig)),
  anchorValuation: (r: T.AnchorValuationRequest, sig: T.Signature) =>
    call('AssetContract', 'AnchorValuation', [json(specs.AnchorValuationSpec, r)], approval(sig)),
  recordValuationDecision: (r: T.ValuationDecisionRequest, sig: T.Signature) =>
    call('AssetContract', 'RecordValuationDecision', [json(specs.ValuationDecisionSpec, r)], approval(sig)),
  openOffering: (r: T.OpenOfferingRequest, sig: T.Signature) =>
    call('AssetContract', 'OpenOffering', [json(specs.OpenOfferingSpec, r)], approval(sig)),
  closeOffering: (r: T.CloseOfferingRequest, sig: T.Signature) =>
    call('AssetContract', 'CloseOffering', [json(specs.CloseOfferingSpec, r)], approval(sig)),
  createResaleListing: (r: T.ResaleListingRequest, sig: T.Signature) =>
    call('AssetContract', 'CreateResaleListing', [json(specs.ResaleListingSpec, r)], approval(sig)),
};

// ---------------------------------------------------------------- settlement
export const settlement = {
  reserveUnits: (purchaseId: string, consent: T.Envelope, sellerApproval?: T.Signature) => {
    const transient: Record<string, Buffer> = { purchaseConsent: raw(json(specs.EnvelopeSpec, consent)) };
    if (sellerApproval) transient.sellerApproval = raw(json(specs.SignatureSpec, sellerApproval));
    return call('AssetContract', 'ReserveUnits', [purchaseId], transient);
  },
  beginCancellation: (r: T.BeginCancellationRequest, sig: T.Signature) =>
    call('AssetContract', 'BeginReservationCancellation', [json(specs.BeginCancellationSpec, r)], approval(sig)),
  cancelReservation: (r: T.PaymentActionRequest, receiptEnvelope: Buffer) =>
    call('AssetContract', 'CancelReservation', [json(specs.PaymentActionSpec, r)], { paymentReceipt: receiptEnvelope }),
  transferReservedUnits: (r: T.PaymentActionRequest, receiptEnvelope: Buffer) =>
    call('AssetContract', 'TransferReservedUnits', [json(specs.PaymentActionSpec, r)], { paymentReceipt: receiptEnvelope }),
  confirmPaymentReleased: (r: T.PaymentActionRequest, receiptEnvelope: Buffer) =>
    call('AssetContract', 'ConfirmPaymentReleased', [json(specs.PaymentActionSpec, r)], { paymentReceipt: receiptEnvelope }),
};

// ---------------------------------------------------------------- servicing
const paymentId = (id: T.PaymentId) => json(specs.PaymentIdSpec, id);
export const servicing = {
  takeSnapshot: (id: T.PaymentId) => call('AssetContract', 'TakeRecordDateSnapshot', [paymentId(id)]),
  markPaymentDue: (id: T.PaymentId) => call('AssetContract', 'MarkPaymentDue', [paymentId(id)]),
  recordPayerFunding: (proof: T.ServicingProof, receiptEnvelope: Buffer) =>
    call('AssetContract', 'RecordPayerFunding', [json(specs.ServicingProofSpec, proof)], { servicingReceipt: receiptEnvelope }),
  preparePayoutBatch: (id: T.PaymentId) => call('AssetContract', 'PreparePayoutBatch', [paymentId(id)]),
  approvePayoutBatch: (id: T.PaymentId, digest: string) => call('AssetContract', 'ApprovePayoutBatch', [paymentId(id), digest]),
  recordPayoutStatus: (proof: T.ServicingProof, receiptEnvelope: Buffer) =>
    call('AssetContract', 'RecordPayoutStatus', [json(specs.ServicingProofSpec, proof)], { servicingReceipt: receiptEnvelope }),
  closeScheduledPayment: (id: T.PaymentId) => call('AssetContract', 'CloseScheduledPayment', [paymentId(id)]),
  redeemAsset: (assetId: string) => call('AssetContract', 'RedeemAsset', [assetId]),
};

// ---------------------------------------------------------------- queries
export const query = {
  readCallerIdentity: () => call('IdentityContract', 'ReadCallerIdentity', []),
  readAsset: (assetId: string) => call('QueryContract', 'ReadAsset', [assetId]),
  readClaimAsset: (ref: T.ClaimReference) => call('QueryContract', 'ReadClaimAsset', [json(specs.ClaimReferenceSpec, ref)]),
  readOperationResult: (submitterScope: string, operationId: string) =>
    call('QueryContract', 'ReadOperationResult', [json(specs.LookupSpec, { submitterScope, operationId })]),
  readHolding: (assetId: string, ownerId: string) => call('QueryContract', 'ReadHolding', [assetId, ownerId]),
  readOffering: (assetId: string, offeringId: string) => call('QueryContract', 'ReadOffering', [assetId, offeringId]),
  readSettlement: (settlementId: string) => call('QueryContract', 'ReadSettlement', [settlementId]),
  readPaymentSchedule: (assetId: string) => call('QueryContract', 'ReadPaymentSchedule', [assetId]),
  readScheduledPayment: (id: T.PaymentId) => call('QueryContract', 'ReadScheduledPayment', [paymentId(id)]),
  readSnapshot: (id: T.PaymentId) => call('QueryContract', 'ReadSnapshot', [paymentId(id)]),
  readPayoutBatch: (id: T.PaymentId) => call('QueryContract', 'ReadPayoutBatch', [paymentId(id)]),
};
