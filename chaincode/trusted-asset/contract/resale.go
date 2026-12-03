package contract

import (
	"errors"
	"math"
	"strconv"
	"time"

	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) CreateResaleListing(ctx Context, req model.ResaleListingRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "CreateResaleListing", req)
	if err != nil || replay != nil {
		return replay, err
	}
	asset := action.asset
	if !marketable(asset) || asset.TotalUnits == "" {
		return nil, errors.New("ERR_OFFERING_NOT_ALLOWED")
	}
	if err := checkTradingCutoff(ctx, asset); err != nil {
		return nil, err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return nil, err
	}
	closesAt, err := time.Parse(time.RFC3339, req.ClosesAt)
	if err != nil || !closesAt.After(now) {
		return nil, errors.New("ERR_INVALID_CLOSE_TIME")
	}
	total, err := engine.ParseQuantity(asset.TotalUnits, 1)
	units, unitsErr := engine.ParseQuantity(req.Units, 1)
	if err != nil || unitsErr != nil || units > total {
		return nil, errors.New("ERR_INVALID_SUPPLY")
	}
	if err := validateResalePrice(ctx, req, total, units); err != nil {
		return nil, err
	}
	record, err := actionApproval(action, req.SellerID, "", req)
	if err != nil {
		return nil, err
	}

	offeringKey, err := controlKey(ctx, "OFFER", req.AssetID, req.OfferingID)
	if err != nil {
		return nil, err
	}
	current, err := read[model.Offering](ctx, offeringKey)
	if err != nil {
		return nil, err
	}
	if current != nil {
		return nil, errors.New("ERR_OFFERING_EXISTS")
	}
	holdingKey, err := controlKey(ctx, "HOLD", req.AssetID, req.SellerID)
	if err != nil {
		return nil, err
	}
	holding, err := read[model.Holding](ctx, holdingKey)
	if err != nil {
		return nil, err
	}
	owned, locked, err := holdingUnits(holding)
	if err != nil || units > owned-locked {
		return nil, errors.New("ERR_INSUFFICIENT_FREE_UNITS")
	}
	unitFace, err := engine.ExactUnitAmount(asset.FaceValueMinor, total)
	if err != nil {
		return nil, err
	}
	holding.LockedUnits = strconv.FormatInt(locked+units, 10)
	offering := model.Offering{
		OpenOfferingRequest: model.OpenOfferingRequest{
			AssetOperation: req.AssetOperation, OfferingID: req.OfferingID, Mode: req.Mode,
			TotalUnits: asset.TotalUnits, OfferedUnits: req.Units, ClosesAt: req.ClosesAt, InviteeID: req.InviteeID,
		},
		Secondary: true, DealTotalMinor: req.DealTotalMinor,
		OwnerID: req.SellerID, Status: "OPEN", AvailableUnits: req.Units, ReservedUnits: "0",
		UnitFaceMinor: unitFace, UnitPriceMinor: req.UnitPriceMinor, Currency: asset.Currency,
	}
	if err := write(ctx, holdingKey, holding); err != nil {
		return nil, err
	}
	if err := write(ctx, offeringKey, offering); err != nil {
		return nil, err
	}
	key, err := controlKey(ctx, "OFFERAPPROVAL", req.AssetID, req.OfferingID, "OPEN")
	if err != nil {
		return nil, err
	}
	if err := write(ctx, key, record); err != nil {
		return nil, err
	}
	return action.finish(req.AssetOperation, req.OfferingID)
}

func validateResalePrice(ctx Context, req model.ResaleListingRequest, total, units int64) error {
	switch req.Mode {
	case "PUBLIC":
		price, err := engine.ParseQuantity(req.UnitPriceMinor, 1)
		if err != nil || price > math.MaxInt64/units || req.DealTotalMinor != "" || req.InviteeID != "" {
			return errors.New("ERR_INVALID_PUBLIC_OFFER")
		}
	case "SINGLE":
		if _, err := engine.ParseQuantity(req.DealTotalMinor, 1); err != nil || units != total ||
			req.UnitPriceMinor != "" || req.InviteeID == "" || req.InviteeID == req.SellerID {
			return errors.New("ERR_INVALID_SINGLE_OFFER")
		}
		if err := requireInstitution(ctx, req.SellerID); err != nil {
			return err
		}
		return requireInstitution(ctx, req.InviteeID)
	default:
		return errors.New("ERR_UNSUPPORTED_OFFER_MODE")
	}
	return nil
}

func marketable(asset *model.Asset) bool {
	return asset != nil && (asset.State == model.ValuationAccepted || asset.State == model.EligibleForOffering)
}
