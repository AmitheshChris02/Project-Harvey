package contract

import (
	"encoding/json"

	"trustedasset/engine"
	"trustedasset/keys"
	"trustedasset/model"
)

func receiptFor(ctx Context, caller, operationID string) (*model.RegistrationReceipt, string, error) {
	key, err := keys.RegistrationReceipt(ctx.GetStub(), caller, operationID)
	if err != nil {
		return nil, "", err
	}
	receipt, err := read[model.RegistrationReceipt](ctx, key)
	return receipt, key, err
}

func requestDigest(req model.RegisterAssetRequest) (string, error) {
	raw, err := json.Marshal(req)
	if err != nil {
		return "", err
	}
	return engine.Digest(raw), nil
}
