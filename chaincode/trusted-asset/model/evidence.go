package model

// InvoiceAttributes are encoded in this field order for the v1 signing protocol.
type InvoiceAttributes struct {
	SupplierGSTIN  string `json:"supplierGstin"`
	BuyerGSTIN     string `json:"buyerGstin"`
	FinancialYear  string `json:"financialYear"`
	DocumentType   string `json:"documentType"`
	DocumentNumber string `json:"documentNumber"`
	FaceValueMinor string `json:"faceValueMinor"`
	Currency       string `json:"currency"`
	IssueDate      string `json:"issueDate"`
	MaturityDate   string `json:"maturityDate"`
}

type SignedSubmission struct {
	ChannelID  string               `json:"channelId"`
	Request    RegisterAssetRequest `json:"request"`
	Attributes InvoiceAttributes    `json:"attributes"`
}

type InvoiceEvidence struct {
	IRN        string            `json:"irn"`
	Attributes InvoiceAttributes `json:"attributes"`
}

type SignedEvidenceEnvelope struct {
	PayloadBase64   string `json:"payloadBase64"`
	SignatureBase64 string `json:"signatureBase64"`
}

type SignedInvoiceEvidence = SignedEvidenceEnvelope
