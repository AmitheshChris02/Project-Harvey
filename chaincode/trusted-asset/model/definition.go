package model

// A definition pins supported evidence, review and unit rules for an asset.
type Definition struct {
	TypeCode       string    `json:"typeCode"`
	Version        int       `json:"version"`
	EvidenceFormat string    `json:"evidenceFormat"`
	ClaimNamespace string    `json:"claimNamespace,omitempty" metadata:"claimNamespace,optional"`
	IssuerKeyID    string    `json:"issuerKeyId,omitempty" metadata:"issuerKeyId,optional"`
	Workflow       *Workflow `json:"workflow,omitempty" metadata:"workflow,optional"`
}

type Workflow struct {
	RequireCouponTerms          bool   `json:"requireCouponTerms,omitempty" metadata:"requireCouponTerms,optional"`
	RequirePayerAcknowledgement bool   `json:"requirePayerAcknowledgement"`
	CustodianOrgID              string `json:"custodianOrgId"`
	CustodianKeyID              string `json:"custodianKeyId"`
	ValuationKeyID              string `json:"valuationKeyId,omitempty" metadata:"valuationKeyId,optional"`
	UnitSupplyRule              string `json:"unitSupplyRule"`
	MinUnits                    string `json:"minUnits"`
	MaxUnits                    string `json:"maxUnits"`
}

const (
	SupplyAtOffering     = "AT_FIRST_OFFERING"
	SupplyAtRegistration = "AT_REGISTRATION"
)
