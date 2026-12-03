package contract

import (
	"errors"
	"strconv"
	"time"
	"trustedasset/engine"
	"trustedasset/model"
)

type ServicingProof struct {
	model.PaymentID
	ProofHash string `json:"proofHash"`
}

func verifyServicing(ctx Context, s servicing, req ServicingProof) (model.ServicingReceipt, string, bool, error) {
	var receipt model.ServicingReceipt
	raw, err := transientProof(ctx, "servicingReceipt")
	if err != nil {
		return receipt, "", false, err
	}
	if engine.Digest(raw) != req.ProofHash {
		return receipt, "", false, errors.New("ERR_PAYMENT_PROOF_HASH")
	}
	payload, signature, err := decodeProof(raw)
	if err != nil {
		return receipt, "", false, err
	}
	if err := engine.DecodeCanonical(payload, &receipt); err != nil {
		return receipt, "", false, err
	}
	if receipt.PaymentID != req.PaymentID || receipt.ChannelID != ctx.GetStub().GetChannelID() || receipt.AgentID != s.asset.Schedule.AgentID ||
		receipt.Account != s.asset.Schedule.CollectionAccount || receipt.Currency != s.payment.Currency || !engine.IsClaimReference(receipt.Reference) {
		return receipt, "", false, errors.New("ERR_RECEIPT_MISMATCH")
	}
	index, err := controlKey(ctx, "SERVICINGRECEIPT", receipt.AgentID, receipt.Reference)
	if err != nil {
		return receipt, "", false, err
	}
	old, err := read[string](ctx, index)
	if err != nil {
		return receipt, "", false, err
	}
	if old != nil {
		if *old != req.ProofHash {
			return receipt, "", false, errors.New("ERR_RECEIPT_REUSED")
		}
		return receipt, index, true, nil
	}
	posted, err := time.Parse(time.RFC3339, receipt.PostedAt)
	now, errNow := transactionTime(ctx)
	if err != nil || errNow != nil || posted.After(now) {
		return receipt, "", false, errors.New("ERR_RECEIPT_TIMESTAMP")
	}
	key, err := readControl[model.SigningKey](ctx, "PAYMENTKEY", receipt.KeyID)
	if err != nil {
		return receipt, "", false, err
	}
	if key == nil || key.OwnerID != receipt.AgentID {
		return receipt, "", false, errors.New("ERR_UNTRUSTED_PAYMENT_KEY")
	}
	err = engine.VerifySignature("harvey.servicing-receipt.v1", payload, signature, *key)
	return receipt, index, false, err
}
func (c *AssetContract) RecordPayerFunding(ctx Context, req ServicingProof) (*model.ScheduledPayment, error) {
	s, err := loadService(ctx, req.PaymentID)
	if err != nil {
		return nil, err
	}
	r, index, replay, err := verifyServicing(ctx, s, req)
	if err != nil {
		return nil, err
	}
	if r.Purpose != "COLLECTION" || r.PartyID != s.asset.Schedule.PayerID || r.BatchDigest != "" {
		return nil, errors.New("ERR_COLLECTION_MISMATCH")
	}
	p := s.payment
	if replay {
		return p, nil
	}
	amount, err := engine.ParseQuantity(r.AmountMinor, 1)
	if err != nil {
		return nil, err
	}
	outstanding, err := engine.ParseQuantity(p.OutstandingMinor, 0)
	if err != nil || amount > outstanding {
		return nil, errors.New("ERR_EXCESS_COLLECTION")
	}
	due, err := engine.ParseQuantity(p.Terms.AmountMinor, 1)
	if err != nil {
		return nil, err
	}
	now, err := transactionTime(ctx)
	if err != nil {
		return nil, err
	}
	today := now.UTC().Format(time.DateOnly)
	p.Due = today >= p.Terms.DueDate || p.Due
	posted, _ := time.Parse(time.RFC3339, r.PostedAt)
	p.Overdue = p.Overdue || posted.UTC().Format(time.DateOnly) > p.Terms.DueDate
	outstanding -= amount
	p.OutstandingMinor = strconv.FormatInt(outstanding, 10)
	p.CollectedMinor = strconv.FormatInt(due-outstanding, 10)
	p.Status = "PARTIALLY_FUNDED"
	if outstanding == 0 {
		p.Status = "FUNDED"
	}
	if err := write(ctx, index, req.ProofHash); err != nil {
		return nil, err
	}
	return p, serviceWrite(ctx, "SCHEDULEDPAYMENT", req.PaymentID, p, "FundingRecorded")
}
