package contract

import (
	"encoding/json"
	"errors"
	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) PreparePayoutBatch(ctx Context, id model.PaymentID) (*model.PayoutBatch, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := authorizeRelay(ctx, s.asset.Schedule.AgentID); err != nil {
		return nil, err
	}
	existing, err := readControl[model.PayoutBatch](ctx, "PAYOUT", id.AssetID, id.PaymentID)
	if err != nil || existing != nil {
		return existing, err
	}
	if !s.payment.Due || s.payment.OutstandingMinor != "0" {
		return nil, errors.New("ERR_PAYMENT_NOT_DUE_OR_FUNDED")
	}
	snap, err := (&QueryContract{}).ReadSnapshot(ctx, id)
	if err != nil {
		return nil, err
	}
	items, err := engine.Entitlements(*snap, s.payment.Terms.AmountMinor)
	if err != nil {
		return nil, err
	}
	maker, err := authz.Caller(ctx)
	if err != nil {
		return nil, err
	}
	batch := &model.PayoutBatch{PaymentID: id, Maker: maker, Items: items}
	raw, err := json.Marshal(batch)
	if err != nil {
		return nil, err
	}
	batch.Digest = engine.Digest(raw)
	return batch, serviceWrite(ctx, "PAYOUT", id, batch, "PayoutPrepared")
}
func (c *AssetContract) ApprovePayoutBatch(ctx Context, id model.PaymentID, digest string) (*model.PayoutBatch, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := authorizeRelay(ctx, s.asset.Schedule.AgentID); err != nil {
		return nil, err
	}
	checker, err := authz.Caller(ctx)
	if err != nil {
		return nil, err
	}
	batch, err := (&QueryContract{}).ReadPayoutBatch(ctx, id)
	if err != nil {
		return nil, err
	}
	if checker == batch.Maker || batch.Digest != digest {
		return nil, errors.New("ERR_INVALID_BATCH_APPROVAL")
	}
	if batch.Checker != "" {
		return batch, nil
	}
	batch.Checker = checker
	return batch, serviceWrite(ctx, "PAYOUT", id, batch, "PayoutApproved")
}
func (c *AssetContract) RecordPayoutStatus(ctx Context, req ServicingProof) (*model.PayoutBatch, error) {
	s, err := loadService(ctx, req.PaymentID)
	if err != nil {
		return nil, err
	}
	r, index, replay, err := verifyServicing(ctx, s, req)
	if err != nil {
		return nil, err
	}
	batch, err := (&QueryContract{}).ReadPayoutBatch(ctx, req.PaymentID)
	if err != nil {
		return nil, err
	}
	if batch.Checker == "" || batch.Digest != r.BatchDigest || (r.Purpose != "PAID" && r.Purpose != "FAILED" && r.Purpose != "UNKNOWN") {
		return nil, errors.New("ERR_INVALID_PAYOUT_RECEIPT")
	}
	if replay {
		return batch, nil
	}
	for i := range batch.Items {
		item := &batch.Items[i]
		if item.HolderID != r.PartyID {
			continue
		}
		if item.AmountMinor != r.AmountMinor || item.Status == "PAID" || item.Status == "ZERO" {
			return nil, errors.New("ERR_PAYOUT_ITEM_MISMATCH")
		}
		item.Status = r.Purpose
		if err := write(ctx, index, req.ProofHash); err != nil {
			return nil, err
		}
		return batch, serviceWrite(ctx, "PAYOUT", req.PaymentID, batch, "PayoutUpdated")
	}
	return nil, errors.New("ERR_PAYOUT_HOLDER")
}
func (c *AssetContract) CloseScheduledPayment(ctx Context, id model.PaymentID) (*model.ScheduledPayment, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := authorizeRelay(ctx, s.asset.Schedule.AgentID); err != nil {
		return nil, err
	}
	if s.payment.Status == "CLOSED" {
		return s.payment, nil
	}
	batch, err := (&QueryContract{}).ReadPayoutBatch(ctx, id)
	if err != nil {
		return nil, err
	}
	if batch.Checker == "" || s.payment.OutstandingMinor != "0" {
		return nil, errors.New("ERR_PAYOUT_INCOMPLETE")
	}
	for _, item := range batch.Items {
		if item.Status != "PAID" && item.Status != "ZERO" {
			return nil, errors.New("ERR_PAYOUT_INCOMPLETE")
		}
	}
	s.payment.Status = "CLOSED"
	return s.payment, serviceWrite(ctx, "SCHEDULEDPAYMENT", id, s.payment, "PaymentClosed")
}
func (c *AssetContract) RedeemAsset(ctx Context, assetID string) (*model.Asset, error) {
	a, err := (&QueryContract{}).ReadAsset(ctx, assetID)
	if err != nil {
		return nil, err
	}
	if a.Schedule == nil {
		return nil, errors.New("ERR_SCHEDULE_NOT_FOUND")
	}
	if err := authorizeRelay(ctx, a.Schedule.AgentID); err != nil {
		return nil, err
	}
	if a.State == "REDEEMED" {
		return a, nil
	}
	for _, terms := range a.Schedule.Payments {
		p, err := readControl[model.ScheduledPayment](ctx, "SCHEDULEDPAYMENT", assetID, terms.ID)
		if err != nil {
			return nil, err
		}
		if p == nil || p.Status != "CLOSED" {
			return nil, errors.New("ERR_OPEN_OBLIGATION")
		}
	}
	a.State = "REDEEMED"
	if err := advanceAssetVersion(a); err != nil {
		return nil, err
	}
	if err := writeControl(ctx, "ASSET", assetID, a); err != nil {
		return nil, err
	}
	return a, ctx.GetStub().SetEvent("AssetRedeemed", []byte(assetID))
}
