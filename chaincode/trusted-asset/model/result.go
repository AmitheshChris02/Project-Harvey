package model

// WriteResult describes a proposed write. The backend checks ledger commit status separately.
type WriteResult struct {
	OperationID   string     `json:"operationId"`
	AssetID       string     `json:"assetId,omitempty" metadata:"assetId,optional"`
	LedgerVersion string     `json:"ledgerVersion"`
	State         AssetState `json:"state"`
	RecordID      string     `json:"recordId"`
}

// RegistrationReceipt binds an operation to the request digest and its original result.
type RegistrationReceipt struct {
	RequestDigest string      `json:"requestDigest"`
	Result        WriteResult `json:"result"`
}

// RegistrationLookup reports whether a committed receipt exists.
type RegistrationLookup struct {
	Found  bool         `json:"found"`
	Result *WriteResult `json:"result,omitempty" metadata:"result,optional"`
}
