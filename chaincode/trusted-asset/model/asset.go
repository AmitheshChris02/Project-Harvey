package model

type AssetState string

const AssetStateAwaitingPayerAcknowledgement AssetState = "AWAITING_PAYER_ACKNOWLEDGEMENT"

// Asset is the verified registration record stored in the ledger's world state.
type Asset struct {
	AssetID             string            `json:"assetId"`
	AssetTypeCode       string            `json:"assetTypeCode"`
	DefinitionVersion   int               `json:"definitionVersion"`
	SubmissionVersionID string            `json:"submissionVersionId"`
	OriginatorOrgID     string            `json:"originatorOrgId"`
	CounterpartyOrgID   string            `json:"counterpartyOrgId"`
	ClaimFingerprint    string            `json:"claimFingerprint"`
	DocumentHash        string            `json:"documentHash"`
	AttributesHash      string            `json:"attributesHash"`
	FaceValueMinor      string            `json:"faceValueMinor"`
	Currency            string            `json:"currency"`
	IssueDate           string            `json:"issueDate"`
	MaturityDate        string            `json:"maturityDate"`
	SourceEvidence      EvidenceReference `json:"sourceEvidence"`
	State               AssetState        `json:"state"`
	LedgerVersion       string            `json:"ledgerVersion"`
	CreatedBy           string            `json:"createdBy"`
	CreatedAtTx         string            `json:"createdAtTx"`
}
