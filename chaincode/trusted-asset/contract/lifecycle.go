package contract

import (
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"time"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

const AssetActionDomain = "harvey.asset-action.v1"

type assetAction struct {
	ctx           Context
	asset         *model.Asset
	workflow      *model.Workflow
	caller        string
	kind          string
	receiptKey    string
	requestDigest string
}

func beginAction(ctx Context, op model.AssetOperation, kind string, request any) (*assetAction, *model.WriteResult, error) {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return nil, nil, err
	}
	raw, err := json.Marshal(request)
	if err != nil {
		return nil, nil, err
	}
	digest := engine.Digest(append([]byte(kind+"\x00"), raw...))
	receipt, key, err := receiptFor(ctx, caller, op.OperationID)
	if err != nil {
		return nil, nil, err
	}
	if receipt != nil {
		if receipt.RequestDigest != digest {
			return nil, nil, errors.New("ERR_OPERATION_CONFLICT")
		}
		return nil, &receipt.Result, nil
	}
	asset, err := readControl[model.Asset](ctx, "ASSET", op.AssetID)
	if err != nil {
		return nil, nil, err
	}
	if asset == nil {
		return nil, nil, errors.New("ERR_ASSET_NOT_FOUND")
	}
	if asset.LedgerVersion != op.ExpectedLedgerVersion {
		return nil, nil, errors.New("ERR_STALE_ASSET")
	}
	definition, err := readControl[model.Definition](ctx, "DEFVERSION", asset.AssetTypeCode, strconv.Itoa(asset.DefinitionVersion))
	if err != nil {
		return nil, nil, err
	}
	if definition == nil || definition.Workflow == nil {
		return nil, nil, errors.New("ERR_WORKFLOW_NOT_CONFIGURED")
	}
	return &assetAction{ctx: ctx, asset: asset, workflow: definition.Workflow, caller: caller, kind: kind,
		receiptKey: key, requestDigest: digest}, nil, nil
}

func actionApproval[T any](action *assetAction, owner, expectedKey string, request T) (model.AssetDecision[T], error) {
	var record model.AssetDecision[T]
	participant, err := admittedParticipant(action.ctx, owner)
	if err != nil {
		return record, err
	}
	if participant.RegistrarIdentity != action.caller && !slices.Contains(participant.AdditionalRelays, action.caller) {
		return record, errors.New("ERR_UNAUTHORIZED")
	}
	stub := action.ctx.GetStub()
	transient, err := stub.GetTransient()
	if err != nil {
		return record, err
	}
	raw := transient["actionApproval"]
	var approval model.Signature
	if len(raw) == 0 || len(raw) > 2048 || json.Unmarshal(raw, &approval) != nil ||
		(expectedKey != "" && expectedKey != approval.KeyID) {
		return record, errors.New("ERR_INVALID_APPROVAL")
	}
	key, err := participantKey(action.ctx, owner, approval.KeyID)
	if err != nil {
		return record, err
	}
	payload, err := json.Marshal(struct {
		ChannelID string `json:"channelId"`
		Action    string `json:"action"`
		KeyID     string `json:"keyId"`
		Request   T      `json:"request"`
	}{stub.GetChannelID(), action.kind, key.ID, request})
	if err != nil {
		return record, err
	}
	if err := engine.VerifySignature(AssetActionDomain, payload, approval.SignatureBase64, *key); err != nil {
		return record, err
	}
	now, err := transactionTime(action.ctx)
	if err != nil {
		return record, err
	}
	return model.AssetDecision[T]{Request: request, KeyID: key.ID, ProofHash: engine.Digest(raw),
		TxID: stub.GetTxID(), Timestamp: now.Format(time.RFC3339Nano)}, nil
}

func transactionTime(ctx Context) (time.Time, error) {
	timestamp, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return time.Time{}, err
	}
	if err := timestamp.CheckValid(); err != nil {
		return time.Time{}, err
	}
	return timestamp.AsTime(), nil
}

func (action *assetAction) finish(op model.AssetOperation, recordID string) (*model.WriteResult, error) {
	if err := advanceAssetVersion(action.asset); err != nil {
		return nil, err
	}
	result := model.WriteResult{OperationID: op.OperationID, AssetID: op.AssetID,
		State: action.asset.State, LedgerVersion: action.asset.LedgerVersion, RecordID: recordID}
	if err := writeControl(action.ctx, "ASSET", op.AssetID, action.asset); err != nil {
		return nil, err
	}
	if err := write(action.ctx, action.receiptKey, model.RegistrationReceipt{RequestDigest: action.requestDigest, Result: result}); err != nil {
		return nil, err
	}
	payload, err := json.Marshal(result)
	if err != nil {
		return nil, err
	}
	if err := action.ctx.GetStub().SetEvent(action.kind, payload); err != nil {
		return nil, err
	}
	return &result, nil
}

func writeControl(ctx Context, category, id string, value any) error {
	key, err := controlKey(ctx, category, id)
	if err != nil {
		return err
	}
	return write(ctx, key, value)
}

func advanceAssetVersion(asset *model.Asset) error {
	version, err := engine.ParseQuantity(asset.LedgerVersion, 1)
	next := version + 1
	if err != nil || next <= version {
		return errors.New("ERR_INVALID_LEDGER_VERSION")
	}
	asset.LedgerVersion = strconv.FormatInt(next, 10)
	return nil
}
