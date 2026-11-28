package model

type SignedEvidenceEnvelope struct {
	PayloadBase64   string `json:"payloadBase64"`
	SignatureBase64 string `json:"signatureBase64"`
}
