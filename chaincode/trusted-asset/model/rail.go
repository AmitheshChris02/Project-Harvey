package model

// RegistrationStatement is signed by both the originator and the source verifier.
// Request.SourceEvidence.Hash is empty inside the statement.
type RegistrationStatement struct {
	Schedule            *PaymentSchedule     `json:"schedule,omitempty" metadata:"schedule,optional"`
	ChannelID           string               `json:"channelId"`
	Request             RegisterAssetRequest `json:"request"`
	ClaimNamespace      string               `json:"claimNamespace"`
	VerifiedReference   string               `json:"verifiedReference"`
	FixedUnits          string               `json:"fixedUnits"`
	IssueUnitPriceMinor string               `json:"issueUnitPriceMinor"`
}

type AssetOperation struct {
	OperationID           string `json:"operationId"`
	AssetID               string `json:"assetId"`
	ExpectedLedgerVersion string `json:"expectedLedgerVersion"`
}

type RecordVerificationRequest struct {
	AssetOperation
	GateCode     string `json:"gateCode"`
	Decision     string `json:"decision"`
	DocumentHash string `json:"documentHash"`
	EvidenceHash string `json:"evidenceHash,omitempty" metadata:"evidenceHash,optional"`
	ReasonCode   string `json:"reasonCode,omitempty" metadata:"reasonCode,optional"`
}

type AnchorValuationRequest struct {
	AssetOperation
	ValuationID            string `json:"valuationId"`
	CustodianAttestationID string `json:"custodianAttestationId"`
	AmountMinor            string `json:"amountMinor"`
	Currency               string `json:"currency"`
	CalculationHash        string `json:"calculationHash,omitempty" metadata:"calculationHash,optional"`
}

type RecordValuationDecisionRequest struct {
	AssetOperation
	ValuationID string `json:"valuationId"`
	Decision    string `json:"decision"`
	ReasonCode  string `json:"reasonCode,omitempty" metadata:"reasonCode,optional"`
}

// AssetDecision preserves the approved terms and a reference to the signer.
type AssetDecision[T any] struct {
	Request   T      `json:"request"`
	KeyID     string `json:"keyId"`
	ProofHash string `json:"proofHash"`
	TxID      string `json:"txId"`
	Timestamp string `json:"timestamp"`
}

type ClaimReference struct {
	Namespace string `json:"namespace"`
	Reference string `json:"reference"`
}
