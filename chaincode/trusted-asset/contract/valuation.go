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
	if _, err := engine.ParseQuantity(req.AmountMinor, 1); err != nil || req.ValuationID == "" ||
		req.Currency != action.asset.Currency || req.CustodianAttestationID != action.asset.CustodianAttestationID ||
		(req.CalculationHash != "" && !engine.IsDigest(req.CalculationHash)) {
		return nil, errors.New("ERR_INVALID_VALUATION")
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
