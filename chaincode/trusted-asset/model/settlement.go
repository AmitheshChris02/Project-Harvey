package model

type SettlementState string

const (
	SettlementReserved            SettlementState = "RESERVED"
	SettlementCancellationPending SettlementState = "CANCELLATION_PENDING"
	SettlementCancelled           SettlementState = "CANCELLED"
	SettlementPaymentPending      SettlementState = "PAYMENT_RELEASE_PENDING"
	SettlementCompleted           SettlementState = "COMPLETED"
)

type Settlement struct {
	ReservationResult
	Terms               PurchaseInstruction `json:"terms"`
	ProviderID          string              `json:"providerId"`
	State               SettlementState     `json:"state"`
	SellerApprovalKeyID string              `json:"sellerApprovalKeyId,omitempty" metadata:"sellerApprovalKeyId,optional"`
	HoldRef             string              `json:"holdRef,omitempty" metadata:"holdRef,optional"`
	HoldProofHash       string              `json:"holdProofHash,omitempty" metadata:"holdProofHash,optional"`
	TransferTxID        string              `json:"transferTxId,omitempty" metadata:"transferTxId,optional"`
	ReleaseProofHash    string              `json:"releaseProofHash,omitempty" metadata:"releaseProofHash,optional"`
	CancelProofHash     string              `json:"cancelProofHash,omitempty" metadata:"cancelProofHash,optional"`
	CancellationReason  string              `json:"cancellationReason,omitempty" metadata:"cancellationReason,optional"`
}

type BeginCancellationRequest struct {
	SettlementID string `json:"settlementId"`
	ReasonCode   string `json:"reasonCode"`
}

type PaymentActionRequest struct {
	SettlementID string `json:"settlementId"`
	ProofHash    string `json:"proofHash"`
}

type PaymentPurpose string

const (
	PaymentHeld     PaymentPurpose = "FUNDS_HELD"
	PaymentReleased PaymentPurpose = "FUNDS_RELEASED"
	// Cancelled is terminal at the provider, even if a hold never existed.
	PaymentCancelled PaymentPurpose = "SETTLEMENT_CANCELLED"
)

type PaymentReceipt struct {
	ChannelID     string         `json:"channelId"`
	Purpose       PaymentPurpose `json:"purpose"`
	ProviderID    string         `json:"providerId"`
	KeyID         string         `json:"keyId"`
	SettlementID  string         `json:"settlementId"`
	ConsentDigest string         `json:"consentDigest"`
	BuyerID       string         `json:"buyerId"`
	SellerID      string         `json:"sellerId"`
	TotalMinor    string         `json:"totalMinor"`
	Currency      string         `json:"currency"`
	HoldRef       string         `json:"holdRef"`
	OperationRef  string         `json:"operationRef"`
	TransferTxID  string         `json:"transferTxId"`
}
