package model

type Participant struct {
	ID       string `json:"id"`
	GSTIN    string `json:"gstin"`
	Admitted bool   `json:"admitted"`
	// RegistrarIdentity is Fabric's client ID, including its MSP scope.
	RegistrarIdentity string `json:"registrarIdentity"`
}
