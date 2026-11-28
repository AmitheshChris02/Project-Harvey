package model

type Participant struct {
	FinancialInstitution bool     `json:"financialInstitution,omitempty" metadata:"financialInstitution,optional"`
	AdditionalRelays     []string `json:"additionalRelays,omitempty" metadata:"additionalRelays,optional"`
	ID                   string   `json:"id"`
	GSTIN                string   `json:"gstin"`
	Admitted             bool     `json:"admitted"`
	// RegistrarIdentity is Fabric's client ID, including its MSP scope.
	RegistrarIdentity string `json:"registrarIdentity"`
}
