package model

type AssetState string

const (
	AwaitingCustodian         AssetState = "AWAITING_CUSTODIAN_VERIFICATION"
	PayerDisputed             AssetState = "PAYER_DISPUTED"
	CustodianFailed           AssetState = "CUSTODIAN_VERIFICATION_FAILED"
	AwaitingValuation         AssetState = "AWAITING_VALUATION"
	AwaitingValuationDecision AssetState = "AWAITING_VALUATION_DECISION"
	ValuationRejected         AssetState = "VALUATION_REJECTED"
	EligibleForOffering       AssetState = "ELIGIBLE_FOR_OFFERING"
	ValuationAccepted         AssetState = "VALUATION_ACCEPTED"
)

const AssetStateAwaitingPayerAcknowledgement AssetState = "AWAITING_PAYER_ACKNOWLEDGEMENT"

// Asset is the verified registration record stored in the ledger's world state.
type Asset struct {
	Schedule               *PaymentSchedule  `json:"schedule,omitempty" metadata:"schedule,optional"`
	ClaimNamespace         string            `json:"claimNamespace,omitempty" metadata:"claimNamespace,optional"`
	VerifiedReference      string            `json:"verifiedReference,omitempty" metadata:"verifiedReference,optional"`
	FixedUnits             string            `json:"fixedUnits,omitempty" metadata:"fixedUnits,optional"`
	IssueUnitPriceMinor    string            `json:"issueUnitPriceMinor,omitempty" metadata:"issueUnitPriceMinor,optional"`
	TotalUnits             string            `json:"totalUnits,omitempty" metadata:"totalUnits,optional"`
	ActiveOfferingID       string            `json:"activeOfferingId,omitempty" metadata:"activeOfferingId,optional"`
	CustodianAttestationID string            `json:"custodianAttestationId,omitempty" metadata:"custodianAttestationId,optional"`
	ValuationID            string            `json:"valuationId,omitempty" metadata:"valuationId,optional"`
	AssetID                string            `json:"assetId"`
	AssetTypeCode          string            `json:"assetTypeCode"`
	DefinitionVersion      int               `json:"definitionVersion"`
	SubmissionVersionID    string            `json:"submissionVersionId"`
	OriginatorOrgID        string            `json:"originatorOrgId"`
	CounterpartyOrgID      string            `json:"counterpartyOrgId"`
	ClaimFingerprint       string            `json:"claimFingerprint"`
	DocumentHash           string            `json:"documentHash"`
	AttributesHash         string            `json:"attributesHash"`
	FaceValueMinor         string            `json:"faceValueMinor"`
	Currency               string            `json:"currency"`
	IssueDate              string            `json:"issueDate"`
	MaturityDate           string            `json:"maturityDate"`
	SourceEvidence         EvidenceReference `json:"sourceEvidence"`
	State                  AssetState        `json:"state"`
	LedgerVersion          string            `json:"ledgerVersion"`
	CreatedBy              string            `json:"createdBy"`
	CreatedAtTx            string            `json:"createdAtTx"`
}
