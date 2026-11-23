package engine

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"

	"trustedasset/model"
)

const InvoiceEvidenceFormat = "HARVEY_SIGNED_INVOICE_V1"

func Digest(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// DecodeCanonical requires the single byte representation defined by v1 Go struct JSON.
func DecodeCanonical(data []byte, output any) error {
	if err := json.Unmarshal(data, output); err != nil {
		return err
	}
	canonical, err := json.Marshal(output)
	if err != nil {
		return err
	}
	if !bytes.Equal(canonical, data) {
		return errors.New("ERR_NONCANONICAL_JSON")
	}
	return nil
}

func VerifySignature(domain string, payload []byte, encodedSignature string, key model.SigningKey) error {
	publicKey, err := base64.StdEncoding.DecodeString(key.PublicKeyBase64)
	if err != nil || len(publicKey) != ed25519.PublicKeySize || key.Revoked {
		return errors.New("ERR_UNTRUSTED_KEY")
	}
	signature, err := base64.StdEncoding.DecodeString(encodedSignature)
	message := append([]byte(domain+"\x00"), payload...)
	if err != nil || !ed25519.Verify(ed25519.PublicKey(publicKey), message, signature) {
		return errors.New("ERR_INVALID_SIGNATURE")
	}
	return nil
}

func VerifySource(raw []byte, key model.SigningKey) (model.InvoiceEvidence, error) {
	var envelope model.SignedInvoiceEvidence
	var evidence model.InvoiceEvidence
	if err := DecodeCanonical(raw, &envelope); err != nil {
		return evidence, err
	}
	payload, err := base64.StdEncoding.DecodeString(envelope.PayloadBase64)
	if err != nil {
		return evidence, err
	}
	if err := VerifySignature("harvey.invoice-evidence.v1", payload, envelope.SignatureBase64, key); err != nil {
		return evidence, err
	}
	if err := DecodeCanonical(payload, &evidence); err != nil {
		return evidence, err
	}
	return evidence, nil
}
