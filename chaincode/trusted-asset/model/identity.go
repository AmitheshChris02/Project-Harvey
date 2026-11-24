package model

// SigningKey holds the public half of a participant or issuer key.
type SigningKey struct {
	ID              string `json:"id"`
	OwnerID         string `json:"ownerId"`
	PublicKeyBase64 string `json:"publicKeyBase64"`
	Revoked         bool   `json:"revoked"`
}
