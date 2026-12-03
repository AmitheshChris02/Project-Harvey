package contract

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

type IdentityContract struct{ contractapi.Contract }

type KeyRequest struct {
	Key               model.SigningKey `json:"key"`
	ProofOfPossession string           `json:"proofOfPossession"`
}

func (c *IdentityContract) ReadCallerIdentity(ctx Context) (string, error) {
	return authz.Caller(ctx)
}

func (c *IdentityContract) RegisterParticipantSigningKey(ctx Context, req KeyRequest) error {
	participant, err := readControl[model.Participant](ctx, "PART", req.Key.OwnerID)
	if err != nil {
		return err
	}
	if participant == nil || !participant.Admitted {
		return errors.New("ERR_UNADMITTED_PARTICIPANT")
	}
	return registerKey(ctx, "SIGNERKEY", req)
}

func (c *IdentityContract) RevokeParticipantSigningKey(ctx Context, keyID string) error {
	return revokeKey(ctx, "SIGNERKEY", keyID)
}

func registerKey(ctx Context, category string, req KeyRequest) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	value := req.Key
	publicKey, err := base64.StdEncoding.DecodeString(value.PublicKeyBase64)
	if err != nil || len(publicKey) != ed25519.PublicKeySize || value.OwnerID == "" || value.Revoked {
		return errors.New("ERR_INVALID_KEY")
	}
	if category == "SIGNERKEY" {
		payload, err := json.Marshal(value)
		if err != nil {
			return err
		}
		if err := engine.VerifySignature("harvey.enroll-signer.v1", payload, req.ProofOfPossession, value); err != nil {
			return err
		}
	}
	key, err := controlKey(ctx, category, value.ID)
	if err != nil {
		return err
	}
	current, err := read[model.SigningKey](ctx, key)
	if err != nil {
		return err
	}
	if current != nil {
		return errors.New("ERR_KEY_EXISTS")
	}
	return write(ctx, key, value)
}

func revokeKey(ctx Context, category, id string) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	key, err := controlKey(ctx, category, id)
	if err != nil {
		return err
	}
	value, err := read[model.SigningKey](ctx, key)
	if err != nil {
		return err
	}
	if value == nil {
		return errors.New("ERR_KEY_NOT_FOUND")
	}
	value.Revoked = true
	return write(ctx, key, value)
}
