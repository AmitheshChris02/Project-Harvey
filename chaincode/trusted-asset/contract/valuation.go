package contract

import (
	"errors"

	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) AnchorValuation(ctx Context, req model.AnchorValuationRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "AnchorValuation", req)
	if err != nil || replay != nil {
		return replay, err
	}
	if action.asset.State != model.AwaitingValuation || action.workflow.ValuationKeyID == "" {
		return nil, errors.New("ERR_VALUATION_NOT_DUE")
	}
	amount, err := engine.ParseQuantity(req.AmountMinor, 1)
	face, faceErr := engine.ParseQuantity(action.asset.FaceValueMinor, 1)
	minimum, minErr := engine.ParseQuantity(req.MinUnits, 1)
	maximum, maxErr := engine.ParseQuantity(req.MaxUnits, 1)
	price, priceErr := engine.ParseQuantity(req.UnitPriceMinor, 1)
	if err != nil || faceErr != nil || minErr != nil || maxErr != nil || priceErr != nil ||
		(!action.workflow.RequireCouponTerms && amount >= face) || minimum > maximum || maximum > amount/price || req.ValuationID == "" ||
		req.Currency != action.asset.Currency || req.CustodianAttestationID != action.asset.CustodianAttestationID ||
		(req.CalculationHash != "" && !engine.IsDigest(req.CalculationHash)) {
		return nil, errors.New("ERR_INVALID_VALUATION")
	}
	if action.workflow.RequireCouponTerms != (req.CouponTerms != nil) {
		return nil, errors.New("ERR_COUPON_TERMS")
	}
	if req.CouponTerms != nil {
		if action.asset.Schedule != nil {
			return nil, errors.New("ERR_SCHEDULE_ALREADY_SET")
		}
		if _, err := engine.CouponSchedule(*action.asset, action.workflow.CustodianOrgID, *req.CouponTerms); err != nil {
			return nil, err
		}
	}
	record, err := actionApproval(action, action.workflow.CustodianOrgID, action.workflow.ValuationKeyID, req)
	if err != nil {
		return nil, err
	}
	if err := writeControl(ctx, "VALUATION", req.AssetID, record); err != nil {
		return nil, err
	}
	action.asset.State = model.AwaitingValuationDecision
	action.asset.ValuationID = req.ValuationID
	return action.finish(req.AssetOperation, req.ValuationID)
}

func (c *AssetContract) RecordValuationDecision(ctx Context, req model.RecordValuationDecisionRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "RecordValuationDecision", req)
	if err != nil || replay != nil {
		return replay, err
	}
	if action.asset.State != model.AwaitingValuationDecision || req.ValuationID != action.asset.ValuationID {
		return nil, errors.New("ERR_VALUATION_NOT_DUE")
	}
	switch req.Decision {
	case "ACCEPTED":
		if action.workflow.RequireCouponTerms {
			v, err := readControl[model.AssetDecision[model.AnchorValuationRequest]](ctx, "VALUATION", req.AssetID)
			if err != nil {
				return nil, err
			}
			if v == nil || v.Request.ValuationID != req.ValuationID || v.Request.CouponTerms == nil || action.asset.Schedule != nil {
				return nil, errors.New("ERR_COUPON_TERMS")
			}
			s, err := engine.CouponSchedule(*action.asset, action.workflow.CustodianOrgID, *v.Request.CouponTerms)
			if err != nil {
				return nil, err
			}
			now, err := transactionTime(ctx)
			if err != nil {
				return nil, err
			}
			if s.Payments[0].RecordDate <= now.UTC().Format("2006-01-02") {
				return nil, errors.New("ERR_HISTORICAL_SCHEDULE")
			}
			action.asset.Schedule = s
		}
		action.asset.State = model.ValuationAccepted
	case "REJECTED":
		action.asset.State = model.ValuationRejected
	default:
		return nil, errors.New("ERR_INVALID_DECISION")
	}
	record, err := actionApproval(action, action.asset.OriginatorOrgID, "", req)
	if err != nil {
		return nil, err
	}
	if err := writeControl(ctx, "VALUATIONDECISION", req.AssetID, record); err != nil {
		return nil, err
	}
	return action.finish(req.AssetOperation, req.OperationID)
}
