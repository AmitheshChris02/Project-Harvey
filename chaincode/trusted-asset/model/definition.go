package model

// Definition selects the registration rules for an asset type.
type Definition struct {
	TypeCode       string `json:"typeCode"`
	Version        int    `json:"version"`
	EvidenceFormat string `json:"evidenceFormat"`
}
