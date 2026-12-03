package model

// All dates are UTC calendar dates. The record date starts at midnight UTC.
type PaymentTerms struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	RecordDate  string `json:"recordDate"`
	DueDate     string `json:"dueDate"`
	AmountMinor string `json:"amountMinor"`
}
type PaymentSchedule struct {
	PayerID           string         `json:"payerId"`
	AgentID           string         `json:"agentId"`
	CollectionAccount string         `json:"collectionAccount"`
	Payments          []PaymentTerms `json:"payments"`
}
type PaymentID struct {
	AssetID   string `json:"assetId"`
	PaymentID string `json:"paymentId"`
}
type ScheduledPayment struct {
	PaymentID
	Terms            PaymentTerms `json:"terms"`
	Currency         string       `json:"currency"`
	CollectedMinor   string       `json:"collectedMinor"`
	OutstandingMinor string       `json:"outstandingMinor"`
	Status           string       `json:"status"`
	Due              bool         `json:"due"`
	Overdue          bool         `json:"overdue"`
}
type SnapshotEntry struct {
	HolderID string `json:"holderId"`
	Units    string `json:"units"`
}
type RecordSnapshot struct {
	PaymentID
	TotalUnits string          `json:"totalUnits"`
	Holders    []SnapshotEntry `json:"holders"`
}
type PayoutItem struct {
	HolderID    string `json:"holderId"`
	AmountMinor string `json:"amountMinor"`
	Status      string `json:"status"`
}
type PayoutBatch struct {
	PaymentID
	Maker   string       `json:"maker"`
	Checker string       `json:"checker"`
	Digest  string       `json:"digest"`
	Items   []PayoutItem `json:"items"`
}

// Receipt bytes are signed in domain harvey.servicing-receipt.v1 and supplied
// as a SignedEvidenceEnvelope in the servicingReceipt transient field.
type ServicingReceipt struct {
	PostedAt string `json:"postedAt"`
	PaymentID
	ChannelID   string `json:"channelId"`
	AgentID     string `json:"agentId"`
	KeyID       string `json:"keyId"`
	Reference   string `json:"reference"`
	Purpose     string `json:"purpose"`
	Account     string `json:"account"`
	PartyID     string `json:"partyId"`
	AmountMinor string `json:"amountMinor"`
	Currency    string `json:"currency"`
	BatchDigest string `json:"batchDigest"`
}
