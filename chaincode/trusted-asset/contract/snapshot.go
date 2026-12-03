package contract

import (
	"encoding/json"
	"errors"
	"time"
	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) TakeRecordDateSnapshot(ctx Context, id model.PaymentID) (*model.RecordSnapshot, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := authorizeRelay(ctx, s.asset.Schedule.AgentID); err != nil {
		return nil, err
	}
	snap, err := readControl[model.RecordSnapshot](ctx, "SNAPSHOT", id.AssetID, id.PaymentID)
	if err != nil || snap != nil {
		return snap, err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return nil, err
	}
	if now.UTC().Format(time.DateOnly) < s.payment.Terms.RecordDate {
		return nil, errors.New("ERR_BEFORE_RECORD_DATE")
	}
	snap = &model.RecordSnapshot{PaymentID: id, TotalUnits: s.asset.TotalUnits}
	if snap.TotalUnits == "" {
		snap.TotalUnits = s.asset.FixedUnits
		if snap.TotalUnits == "" {
			snap.TotalUnits = "1"
		}
		snap.Holders = []model.SnapshotEntry{{HolderID: s.asset.OriginatorOrgID, Units: snap.TotalUnits}}
	} else {
		it, err := ctx.GetStub().GetStateByPartialCompositeKey("HOLD", []string{id.AssetID})
		if err != nil {
			return nil, err
		}
		defer it.Close()
		left, err := engine.ParseQuantity(snap.TotalUnits, 1)
		if err != nil {
			return nil, err
		}
		for it.HasNext() {
			kv, err := it.Next()
			if err != nil {
				return nil, err
			}
			var h model.Holding
			if err := json.Unmarshal(kv.Value, &h); err != nil {
				return nil, err
			}
			owned, _, err := holdingUnits(&h)
			if err != nil || h.AssetID != id.AssetID || owned > left {
				return nil, errors.New("ERR_INCONSISTENT_HOLDING")
			}
			left -= owned
			if owned > 0 {
				snap.Holders = append(snap.Holders, model.SnapshotEntry{HolderID: h.OwnerID, Units: h.OwnedUnits})
			}
		}
		if left != 0 {
			return nil, errors.New("ERR_INCOMPLETE_SNAPSHOT")
		}
	}
	// Fence proposals simulated before this cutoff, including first issuance.
	if err := advanceAssetVersion(s.asset); err != nil {
		return nil, err
	}
	if err := writeControl(ctx, "ASSET", id.AssetID, s.asset); err != nil {
		return nil, err
	}
	return snap, serviceWrite(ctx, "SNAPSHOT", id, snap, "SnapshotTaken")
}
func (c *AssetContract) MarkPaymentDue(ctx Context, id model.PaymentID) (*model.ScheduledPayment, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := authorizeRelay(ctx, s.asset.Schedule.AgentID); err != nil {
		return nil, err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return nil, err
	}
	today := now.UTC().Format(time.DateOnly)
	p := s.payment
	if today < p.Terms.DueDate {
		return nil, errors.New("ERR_BEFORE_DUE_DATE")
	}
	late := today > p.Terms.DueDate && p.OutstandingMinor != "0"
	if p.Due && (!late || p.Overdue) {
		return p, nil
	}
	p.Due = true
	p.Overdue = p.Overdue || late
	if p.OutstandingMinor != "0" {
		p.Status = "AWAITING_COLLECTION"
		if p.Overdue {
			p.Status = "OVERDUE"
		}
	}
	return p, serviceWrite(ctx, "SCHEDULEDPAYMENT", id, p, "PaymentDue")
}
