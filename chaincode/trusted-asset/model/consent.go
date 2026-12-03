package model

// PurchaseInstruction is the canonical, signed checkout payload.
type PurchaseInstruction struct {
	ChannelID      string `json:"channelId"`
	PurchaseID     string `json:"purchaseId"`
	OfferingID     string `json:"offeringId"`
	AssetID        string `json:"assetId"`
	BuyerID        string `json:"buyerId"`
	SellerID       string `json:"sellerId"`
	Units          string `json:"units"`
	UnitPriceMinor string `json:"unitPriceMinor"`
	TotalMinor     string `json:"totalMinor"`
	Currency       string `json:"currency"`
	ExpiresAt      string `json:"expiresAt"`
	KeyID          string `json:"keyId"`
}

type SignedPurchaseConsent struct {
	PayloadBase64   string `json:"payloadBase64"`
	SignatureBase64 string `json:"signatureBase64"`
}

type ReservationResult struct {
	PurchaseID      string `json:"purchaseId"`
	ConsentDigest   string `json:"consentDigest"`
	ReservationTxID string `json:"reservationTxId"`
}
