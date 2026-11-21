package model

// RegisterAssetRequest is the JSON argument submitted to RegisterAsset.
// Its fields are claims supplied by the caller until the contract verifies them.
type RegisterAssetRequest struct {
	OperationID         string            `json:"operationId"`
	AssetID             string            `json:"assetId"`
	AssetTypeCode       string            `json:"assetTypeCode"`
	//DefinitionVersion is the version of the chaincode version this registration happens
	DefinitionVersion   int               `json:"definitionVersion"`
	//SubmissionVersionId is the version of the submission happens that is a user can alter the field details after the pdf extraction steps or can change other addition information
	SubmissionVersionID string            `json:"submissionVersionId"`
	OriginatorOrgID     string            `json:"originatorOrgId"`
	CounterpartyOrgID   string            `json:"counterpartyOrgId"`
	//ClaimFingerprint is what we derive from the standard fields
	ClaimFingerprint    string            `json:"claimFingerprint"`
	//DocumentHash is what we dervie from the pdf bytes
	DocumentHash        string            `json:"documentHash"` 
	//Attribute hash stores the hash of the exact fields that the user enters and it is of the changing fields like currency due date etc
	AttributesHash      string            `json:"attributesHash"`
	FaceValueMinor      string            `json:"faceValueMinor"`
	Currency            string            `json:"currency"`
	IssueDate           string            `json:"issueDate"`
	MaturityDate        string            `json:"maturityDate"`
	//This is from the third party verifier who validates the source reference
	SourceEvidence      EvidenceReference `json:"sourceEvidence"`
}

// EvidenceReference identifies the source proof associated with the request.
type EvidenceReference struct {
	IssuerID string `json:"issuerId"`
	KeyID    string `json:"keyId"`
	Format   string `json:"format"`
	Hash     string `json:"hash"`
}

// RegistrationProof is delivered separately to authorized endorsers.
// The encoded fields preserve the original signed bytes for verification.
type RegistrationProof struct {
	SupplierApproval           Signature `json:"supplierApproval"`
	SignedSubmissionBase64     string    `json:"signedSubmissionBase64"`
	IssuerSignedEvidenceBase64 string    `json:"issuerSignedEvidenceBase64"`
}

//This holds the private keys for the particular issuer so that chain code can validate them 
type Signature struct {
	//Holds the key id
	KeyID           string `json:"keyId"`
	//Holds the actual signature of the issuer
	SignatureBase64 string `json:"signatureBase64"`
}

type RegistrationLookupRequest struct {
	SubmitterScope string `json:"submitterScope"`
	OperationID    string `json:"operationId"`
}
