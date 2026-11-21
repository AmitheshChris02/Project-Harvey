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
	FaceValueMinor      int64             `json:"faceValueMinor,string"`
	Currency            string            `json:"currency"`
	IssueDate           string            `json:"issueDate"`
	MaturityDate        string            `json:"maturityDate"`
	SourceEvidence      EvidenceReference `json:"sourceEvidence"`
	State               AssetState        `json:"state"`
	LedgerVersion       uint64            `json:"ledgerVersion,string"`
	CreatedBy           string            `json:"createdBy"`
	CreatedAtTx         string            `json:"createdAtTx"`
}
