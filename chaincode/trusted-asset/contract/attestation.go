package contract

import (
	"errors"

	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) RecordVerification(ctx Context, req model.RecordVerificationRequest) (*model.WriteResult, error) {
	action, replay, err := beginAction(ctx, req.AssetOperation, "RecordVerification", req)
	if err != nil || replay != nil {
		return replay, err
	}
	if req.DocumentHash != action.asset.DocumentHash ||
		(req.EvidenceHash != "" && !engine.IsDigest(req.EvidenceHash)) {
		return nil, errors.New("ERR_EVIDENCE_MISMATCH")
	}

	var owner, keyID string
	var next model.AssetState
	switch req.GateCode {
	case "PAYER_ACKNOWLEDGEMENT":
		if !action.workflow.RequirePayerAcknowledgement || action.asset.State != model.AssetStateAwaitingPayerAcknowledgement {
			return nil, errors.New("ERR_GATE_NOT_DUE")
		}
		owner = action.asset.CounterpartyOrgID
		switch req.Decision {
		case "ACKNOWLEDGED":
			next = model.AwaitingCustodian
		case "DISPUTED":
			next = model.PayerDisputed
		}
	case "CUSTODIAN_VERIFICATION":
		if action.asset.State != model.AwaitingCustodian {
			return nil, errors.New("ERR_GATE_NOT_DUE")
		}
		owner, keyID = action.workflow.CustodianOrgID, action.workflow.CustodianKeyID
		switch req.Decision {
		case "PASSED":
			next = model.EligibleForOffering
			if action.workflow.ValuationKeyID != "" {
				next = model.AwaitingValuation
			}
		case "FAILED":
			next = model.CustodianFailed
		}
	}
	if next == "" || ((next == model.PayerDisputed || next == model.CustodianFailed) && !engine.IsRuleCode(req.ReasonCode)) {
		return nil, errors.New("ERR_INVALID_DECISION")
	}
	record, err := actionApproval(action, owner, keyID, req)
	if err != nil {
		return nil, err
	}
	key, err := controlKey(ctx, "ATTESTATION", req.AssetID, req.GateCode)
	if err != nil {
		return nil, err
	}
	if err := write(ctx, key, record); err != nil {
		return nil, err
	}
	if req.GateCode == "CUSTODIAN_VERIFICATION" && req.Decision == "PASSED" {
		action.asset.CustodianAttestationID = req.OperationID
	}
	action.asset.State = next
	return action.finish(req.AssetOperation, req.OperationID)
}
