package contract

import (
	"errors"
	"math"
	"strconv"
	"time"

	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) OpenOffering(ctx Context, req model.OpenOfferingRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "OpenOffering", req)
	if err != nil || replay != nil {
		return replay, err
	}
	asset := action.asset
	if (asset.State != model.ValuationAccepted && asset.State != model.EligibleForOffering) ||
		req.ValuationID != asset.ValuationID || asset.ActiveOfferingID != "" {
		return nil, errors.New("ERR_OFFERING_NOT_ALLOWED")
	}

	if err := checkTradingCutoff(ctx, asset); err != nil {
		return nil, err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return nil, err
	}
	closeTime, err := time.Parse(time.RFC3339, req.ClosesAt)
	if err != nil || !closeTime.After(now) {
		return nil, errors.New("ERR_INVALID_CLOSE_TIME")
	}
	total, err := engine.ParseQuantity(req.TotalUnits, 1)
	offered, quantityErr := engine.ParseQuantity(req.OfferedUnits, 1)
	minimum, _ := engine.ParseQuantity(action.workflow.MinUnits, 1)
	maximum, _ := engine.ParseQuantity(action.workflow.MaxUnits, 1)
	if err != nil || quantityErr != nil || total < minimum || total > maximum || offered > total ||
		(asset.TotalUnits != "" && req.TotalUnits != asset.TotalUnits) ||
		(asset.FixedUnits != "" && req.TotalUnits != asset.FixedUnits) {
		return nil, errors.New("ERR_INVALID_SUPPLY")
	}
	unitFace, err := engine.ExactUnitAmount(asset.FaceValueMinor, total)
	if err != nil {
		return nil, err
	}
	unitPrice, err := offeringPrice(action, req, total, offered)
	if err != nil {
		return nil, err
	}
	record, err := actionApproval(action, asset.OriginatorOrgID, "", req)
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
	holdingKey, err := controlKey(ctx, "HOLD", req.AssetID, asset.OriginatorOrgID)
	if err != nil {
		return nil, err
	}
	holding, err := read[model.Holding](ctx, holdingKey)
	if err != nil {
		return nil, err
	}
	if holding == nil && asset.TotalUnits == "" {
		holding = &model.Holding{AssetID: req.AssetID, OwnerID: asset.OriginatorOrgID,
			OwnedUnits: req.TotalUnits, LockedUnits: "0"}
	}
	owned, locked, err := holdingUnits(holding)
	if err != nil || offered > owned-locked {
		return nil, errors.New("ERR_INSUFFICIENT_FREE_UNITS")
	}
	holding.LockedUnits = strconv.FormatInt(locked+offered, 10)
	offering := model.Offering{OpenOfferingRequest: req, OwnerID: holding.OwnerID, Status: "OPEN",
		AvailableUnits: req.OfferedUnits, ReservedUnits: "0", UnitFaceMinor: unitFace,
		UnitPriceMinor: unitPrice, Currency: asset.Currency}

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
	asset.TotalUnits = req.TotalUnits
	asset.ActiveOfferingID = req.OfferingID
	return action.finish(req.AssetOperation, req.OfferingID)
}

func offeringPrice(action *assetAction, req model.OpenOfferingRequest, total, offered int64) (string, error) {
	var valuation *model.AssetDecision[model.AnchorValuationRequest]
	if action.asset.ValuationID != "" {
		var err error
		valuation, err = readControl[model.AssetDecision[model.AnchorValuationRequest]](action.ctx, "VALUATION", req.AssetID)
		if err != nil {
			return "", err
		}
		if valuation == nil || valuation.Request.ValuationID != req.ValuationID {
			return "", errors.New("ERR_INVALID_VALUATION")
		}
		minimum, minErr := engine.ParseQuantity(valuation.Request.MinUnits, 1)
		maximum, maxErr := engine.ParseQuantity(valuation.Request.MaxUnits, 1)
		if minErr != nil || maxErr != nil || total < minimum || total > maximum {
			return "", errors.New("ERR_INVALID_VALUED_SUPPLY")
		}
	}
	switch req.Mode {
	case "SINGLE":
		if offered != total || req.InviteeID == "" || req.InviteeID == action.asset.OriginatorOrgID {
			return "", errors.New("ERR_INVALID_SINGLE_OFFER")
		}
		return "", requireInstitution(action.ctx, req.InviteeID)
	case "PUBLIC":
		if req.InviteeID != "" {
			return "", errors.New("ERR_INVALID_PUBLIC_OFFER")
		}
	default:
		return "", errors.New("ERR_UNSUPPORTED_OFFER_MODE")
	}
	if valuation != nil {
		return valuation.Request.UnitPriceMinor, nil
	}
	if action.asset.FixedUnits != "" {
		price, err := engine.ParseQuantity(action.asset.IssueUnitPriceMinor, 1)
		if err != nil || price > math.MaxInt64/offered {
			return "", errors.New("ERR_INVALID_OFFER_PRICE")
		}
		return action.asset.IssueUnitPriceMinor, nil
	}
	return "", errors.New("ERR_INVALID_VALUATION")
}

func (c *AssetContract) CloseOffering(ctx Context, req model.CloseOfferingRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "CloseOffering", req)
	if err != nil || replay != nil {
		return replay, err
	}

	offeringKey, err := controlKey(ctx, "OFFER", req.AssetID, req.OfferingID)
	if err != nil {
		return nil, err
	}
	offering, err := read[model.Offering](ctx, offeringKey)
	if err != nil {
		return nil, err
	}
	if offering == nil || offering.Status != "OPEN" ||
		(!offering.Secondary && action.asset.ActiveOfferingID != req.OfferingID) {
		return nil, errors.New("ERR_OFFERING_NOT_ACTIVE")
	}
	record, err := actionApproval(action, offering.OwnerID, "", req)
	if err != nil {
		return nil, err
	}

	holdingKey, err := controlKey(ctx, "HOLD", req.AssetID, offering.OwnerID)
	if err != nil {
		return nil, err
	}
	holding, err := read[model.Holding](ctx, holdingKey)
	if err != nil {
		return nil, err
	}
	_, locked, err := holdingUnits(holding)
	available, availableErr := engine.ParseQuantity(offering.AvailableUnits, 0)
	reserved, reservedErr := engine.ParseQuantity(offering.ReservedUnits, 0)
	if err != nil || availableErr != nil || reservedErr != nil || locked < available || locked-available < reserved {
		return nil, errors.New("ERR_INCONSISTENT_HOLDING")
	}

	holding.LockedUnits = strconv.FormatInt(locked-available, 10)
	offering.AvailableUnits = "0"
	offering.Status = "CLOSING"
	if reserved == 0 {
		offering.Status = "CLOSED"
		if !offering.Secondary {
			action.asset.ActiveOfferingID = ""
		}
	}
	if err := write(ctx, holdingKey, holding); err != nil {
		return nil, err
	}
	if err := write(ctx, offeringKey, offering); err != nil {
		return nil, err
	}
	key, err := controlKey(ctx, "OFFERAPPROVAL", req.AssetID, req.OfferingID, "CLOSE")
	if err != nil {
		return nil, err
	}
	if err := write(ctx, key, record); err != nil {
		return nil, err
	}
	return action.finish(req.AssetOperation, req.OfferingID)
}

func holdingUnits(holding *model.Holding) (owned, locked int64, err error) {
	if holding == nil {
		return 0, 0, errors.New("ERR_HOLDING_NOT_FOUND")
	}
	owned, err = engine.ParseQuantity(holding.OwnedUnits, 0)
	locked, lockErr := engine.ParseQuantity(holding.LockedUnits, 0)
	if err != nil || lockErr != nil || locked > owned {
		return 0, 0, errors.New("ERR_INCONSISTENT_HOLDING")
	}
	return owned, locked, nil
}
