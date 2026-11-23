package contract

import (
	"errors"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/authz"
	"trustedasset/keys"
	"trustedasset/model"
)

type QueryContract struct{ contractapi.Contract }

func (c *QueryContract) ReadAsset(ctx Context, assetID string) (*model.Asset, error) {
	if _, err := authz.Caller(ctx); err != nil {
		return nil, err
	}
	key, err := keys.Asset(ctx.GetStub(), assetID)
	if err != nil {
		return nil, err
	}
	asset, err := read[model.Asset](ctx, key)
	if err != nil {
		return nil, err
	}
	if asset == nil {
		return nil, errors.New("ERR_ASSET_NOT_FOUND")
	}
	return asset, nil
}

func (c *QueryContract) ReadRegistrationResult(ctx Context, req model.RegistrationLookupRequest) (*model.RegistrationLookup, error) {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return nil, err
	}
	if caller != req.SubmitterScope {
		if err := requireGovernance(ctx); err != nil {
			return nil, err
		}
	}
	receipt, _, err := receiptFor(ctx, req.SubmitterScope, req.OperationID)
	if err != nil {
		return nil, err
	}
	if receipt == nil {
		return &model.RegistrationLookup{}, nil
	}
	return &model.RegistrationLookup{Found: true, Result: &receipt.Result}, nil
}
