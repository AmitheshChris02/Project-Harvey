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

func IsDigest(value string) bool {
	decoded, err := hex.DecodeString(value)
	return err == nil && len(decoded) == sha256.Size && hex.EncodeToString(decoded) == value
}
