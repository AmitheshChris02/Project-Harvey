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

func (c *QueryContract) ReadOperationResult(ctx Context, req model.RegistrationLookupRequest) (*model.RegistrationLookup, error) {
	return c.ReadRegistrationResult(ctx, req)
}

func (c *QueryContract) ReadHolding(ctx Context, assetID, ownerID string) (*model.Holding, error) {
	if _, err := authz.Caller(ctx); err != nil {
		return nil, err
	}
	holding, err := readControl[model.Holding](ctx, "HOLD", assetID, ownerID)
	if err == nil && holding == nil {
		return nil, errors.New("ERR_HOLDING_NOT_FOUND")
	}
	return holding, err
}

func (c *QueryContract) ReadOffering(ctx Context, assetID, offeringID string) (*model.Offering, error) {
	if _, err := authz.Caller(ctx); err != nil {
		return nil, err
	}
	offering, err := readControl[model.Offering](ctx, "OFFER", assetID, offeringID)
	if err == nil && offering == nil {
		return nil, errors.New("ERR_OFFERING_NOT_FOUND")
	}
	return offering, err
}

func (c *QueryContract) ReadClaimAsset(ctx Context, reference model.ClaimReference) (*model.Asset, error) {
	if _, err := authz.Caller(ctx); err != nil {
		return nil, err
	}
	if !validClaimReference(reference) {
		return nil, errors.New("ERR_INVALID_REFERENCE")
	}
	canonical, err := resolveClaim(ctx, reference)
	if err != nil {
		return nil, err
	}
	assetID, err := readControl[string](ctx, "EXTREF", canonical.Namespace, canonical.Reference)
	if err != nil {
		return nil, err
	}
	if assetID == nil {
		return nil, errors.New("ERR_ASSET_NOT_FOUND")
	}
	return c.ReadAsset(ctx, *assetID)
}
