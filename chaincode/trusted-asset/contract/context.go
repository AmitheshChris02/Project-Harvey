package contract

import (
	"encoding/json"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/keys"
)

type Context = contractapi.TransactionContextInterface

func read[T any](ctx Context, key string) (*T, error) {
	raw, err := ctx.GetStub().GetState(key)
	if err != nil || raw == nil {
		return nil, err
	}
	var value T
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil, err
	}
	return &value, nil
}

func write(ctx Context, key string, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return ctx.GetStub().PutState(key, raw)
}

func controlKey(ctx Context, category string, parts ...string) (string, error) {
	return keys.Composite(ctx.GetStub(), category, parts...)
}

func readControl[T any](ctx Context, category string, parts ...string) (*T, error) {
	key, err := controlKey(ctx, category, parts...)
	if err != nil {
		return nil, err
	}
	return read[T](ctx, key)
}
