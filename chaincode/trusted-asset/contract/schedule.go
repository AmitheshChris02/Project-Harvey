package contract

import (
	"encoding/json"
	"errors"
	"strconv"
	"time"
	"trustedasset/engine"
	"trustedasset/model"
)

func checkTradingCutoff(ctx Context, a *model.Asset) error {
	now, err := transactionTime(ctx)
	if err != nil {
		return err
	}
	today := now.UTC().Format(time.DateOnly)
	if today >= a.MaturityDate || a.State == "REDEEMED" {
		return errors.New("ERR_ASSET_MATURED")
	}
	if a.Schedule == nil {
		return nil
	}
	for _, p := range a.Schedule.Payments {
		if today < p.RecordDate {
			break
		}
		if p.Kind == "PRINCIPAL" {
			return errors.New("ERR_FINAL_RECORD_DATE")
		}
		snap, err := readControl[model.RecordSnapshot](ctx, "SNAPSHOT", a.AssetID, p.ID)
		if err != nil {
			return err
		}
		if snap == nil {
			return errors.New("ERR_RECORD_DATE_FREEZE")
		}
	}
	return nil
}

type servicing struct {
	asset   *model.Asset
	payment *model.ScheduledPayment
}

func loadService(ctx Context, id model.PaymentID) (servicing, error) {
	var s servicing
	a, err := readControl[model.Asset](ctx, "ASSET", id.AssetID)
	if err != nil {
		return s, err
	}
	if a == nil || a.Schedule == nil {
		return s, errors.New("ERR_SCHEDULE_NOT_FOUND")
	}
	for _, terms := range a.Schedule.Payments {
		if terms.ID != id.PaymentID {
			continue
		}
		p, err := readControl[model.ScheduledPayment](ctx, "SCHEDULEDPAYMENT", id.AssetID, id.PaymentID)
		if err != nil {
			return s, err
		}
		if p == nil {
			p = &model.ScheduledPayment{PaymentID: id, Terms: terms, Currency: a.Currency, CollectedMinor: "0", OutstandingMinor: terms.AmountMinor, Status: "SCHEDULED"}
		}
		return servicing{a, p}, nil
	}
	return s, errors.New("ERR_PAYMENT_NOT_FOUND")
}
func serviceWrite(ctx Context, category string, id model.PaymentID, value any, event string) error {
	key, err := controlKey(ctx, category, id.AssetID, id.PaymentID)
	if err != nil {
		return err
	}
	if err = write(ctx, key, value); err != nil {
		return err
	}
	payload, err := json.Marshal(id)
	if err != nil {
		return err
	}
	return ctx.GetStub().SetEvent(event, payload)
}
func (c *QueryContract) ReadPaymentSchedule(ctx Context, assetID string) (*model.PaymentSchedule, error) {
	a, err := c.ReadAsset(ctx, assetID)
	if err != nil {
		return nil, err
	}
	if a.Schedule == nil {
		return nil, errors.New("ERR_SCHEDULE_NOT_FOUND")
	}
	return a.Schedule, nil
}
func (c *QueryContract) ReadScheduledPayment(ctx Context, id model.PaymentID) (*model.ScheduledPayment, error) {
	s, err := loadService(ctx, id)
	if err != nil {
		return nil, err
	}
	return s.payment, nil
}
func (c *QueryContract) ReadSnapshot(ctx Context, id model.PaymentID) (*model.RecordSnapshot, error) {
	v, err := readControl[model.RecordSnapshot](ctx, "SNAPSHOT", id.AssetID, id.PaymentID)
	if err == nil && v == nil {
		return nil, errors.New("ERR_SNAPSHOT_NOT_FOUND")
	}
	return v, err
}
func (c *QueryContract) ReadPayoutBatch(ctx Context, id model.PaymentID) (*model.PayoutBatch, error) {
	v, err := readControl[model.PayoutBatch](ctx, "PAYOUT", id.AssetID, id.PaymentID)
	if err == nil && v == nil {
		return nil, errors.New("ERR_BATCH_NOT_FOUND")
	}
	return v, err
}

// Existing registrations can acquire an immutable schedule before the first
// record date. Governance relays an originator-signed schedule for the asset.
type ScheduleAssignment struct {
	AssetID  string                `json:"assetId"`
	Schedule model.PaymentSchedule `json:"schedule"`
	KeyID    string                `json:"keyId"`
}

func (c *GovernanceContract) AssignPaymentSchedule(ctx Context, req ScheduleAssignment) error {
	if err := requireGovernance(ctx); err != nil {
		return err
	}
	a, err := readControl[model.Asset](ctx, "ASSET", req.AssetID)
	if err != nil {
		return err
	}
	if a == nil || a.Schedule != nil {
		return errors.New("ERR_SCHEDULE_ALREADY_SET_OR_ASSET_MISSING")
	}
	definition, err := readControl[model.Definition](ctx, "DEFVERSION", a.AssetTypeCode, strconv.Itoa(a.DefinitionVersion))
	if err != nil {
		return err
	}
	if definition != nil && definition.Workflow != nil && definition.Workflow.RequireCouponTerms {
		return errors.New("ERR_SCHEDULE_REQUIRES_VALUATION")
	}
	if err := engine.ValidateSchedule(req.Schedule, *a); err != nil {
		return err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return err
	}
	if req.Schedule.Payments[0].RecordDate <= now.UTC().Format(time.DateOnly) {
		return errors.New("ERR_HISTORICAL_SCHEDULE")
	}
	if _, err := admittedParticipant(ctx, req.Schedule.AgentID); err != nil {
		return err
	}
	key, err := participantKey(ctx, a.OriginatorOrgID, req.KeyID)
	if err != nil {
		return err
	}
	raw, err := transientProof(ctx, "scheduleApproval")
	if err != nil {
		return err
	}
	var sig model.Signature
	if err := json.Unmarshal(raw, &sig); err != nil {
		return err
	}
	payload, err := json.Marshal(struct {
		ChannelID string             `json:"channelId"`
		Request   ScheduleAssignment `json:"request"`
	}{ctx.GetStub().GetChannelID(), req})
	if err != nil {
		return err
	}
	if sig.KeyID != key.ID {
		return errors.New("ERR_UNTRUSTED_KEY")
	}
	if err := engine.VerifySignature("harvey.assign-schedule.v1", payload, sig.SignatureBase64, *key); err != nil {
		return err
	}
	a.Schedule = &req.Schedule
	if err := advanceAssetVersion(a); err != nil {
		return err
	}
	return writeControl(ctx, "ASSET", a.AssetID, a)
}
