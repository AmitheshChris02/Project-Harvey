package contract

import (
	"errors"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

// BeginReservationCancellation fences off ownership transfer. A provider
// must wait for this state to commit before releasing an active hold.
func (c *AssetContract) BeginReservationCancellation(ctx Context, req model.BeginCancellationRequest) (*model.Settlement, error) {
	settlement, err := settlementForRelay(ctx, req.SettlementID)
	if err != nil {
		return nil, err
	}
	if !engine.IsRuleCode(req.ReasonCode) {
		return nil, errors.New("ERR_INVALID_CANCELLATION_REASON")
	}
	caller, err := authz.Caller(ctx)
	if err != nil {
		return nil, err
	}
	action := &assetAction{ctx: ctx, caller: caller, kind: "BeginReservationCancellation"}
	if _, err := actionApproval(action, settlement.Terms.BuyerID, "", req); err != nil {
		return nil, err
	}
	if settlement.State == model.SettlementCancellationPending || settlement.State == model.SettlementCancelled {
		if settlement.CancellationReason != req.ReasonCode {
			return nil, errors.New("ERR_CANCELLATION_CONFLICT")
		}
		return settlement, nil
	}
	if settlement.State != model.SettlementReserved {
		return nil, errors.New("ERR_RESERVATION_NOT_CANCELLABLE")
	}
	settlement.State = model.SettlementCancellationPending
	settlement.CancellationReason = req.ReasonCode
	return settlement, saveSettlement(ctx, settlement, "ReservationCancellationStarted")
}

func (c *AssetContract) CancelReservation(ctx Context, req model.PaymentActionRequest) (*model.Settlement, error) {
	settlement, err := settlementForRelay(ctx, req.SettlementID)
	if err != nil {
		return nil, err
	}
	if settlement.CancelProofHash != "" && settlement.CancelProofHash == req.ProofHash {
		return settlement, nil
	}
	if settlement.State != model.SettlementCancellationPending && settlement.State != model.SettlementReserved {
		return nil, errors.New("ERR_RESERVATION_NOT_CANCELLABLE")
	}
	receipt, err := validatePaymentProof(ctx, req, *settlement, model.PaymentCancelled)
	if err != nil {
		return nil, err
	}
	if settlement.State == model.SettlementReserved && receipt.HoldRef != "" {
		return nil, errors.New("ERR_CANCELLATION_FENCE_REQUIRED")
	}
	if err := applyReservation(ctx, settlement, false); err != nil {
		return nil, err
	}
	if err := savePaymentReferences(ctx, *receipt); err != nil {
		return nil, err
	}
	settlement.State = model.SettlementCancelled
	settlement.CancelProofHash = req.ProofHash
	return settlement, saveSettlement(ctx, settlement, "ReservationCancelled")
}

func (c *AssetContract) TransferReservedUnits(ctx Context, req model.PaymentActionRequest) (*model.Settlement, error) {
	settlement, err := settlementForRelay(ctx, req.SettlementID)
	if err != nil {
		return nil, err
	}
	if settlement.HoldProofHash != "" && settlement.HoldProofHash == req.ProofHash {
		return settlement, nil
	}
	if settlement.State != model.SettlementReserved {
		return nil, errors.New("ERR_RESERVATION_NOT_TRANSFERABLE")
	}
	receipt, err := validatePaymentProof(ctx, req, *settlement, model.PaymentHeld)
	if err != nil {
		return nil, err
	}
	if err := applyReservation(ctx, settlement, true); err != nil {
		return nil, err
	}
	if err := savePaymentReferences(ctx, *receipt); err != nil {
		return nil, err
	}
	settlement.State = model.SettlementPaymentPending
	settlement.HoldRef = receipt.HoldRef
	settlement.HoldProofHash = req.ProofHash
	settlement.TransferTxID = ctx.GetStub().GetTxID()
	return settlement, saveSettlement(ctx, settlement, "OwnershipTransferred")
}

func (c *AssetContract) ConfirmPaymentReleased(ctx Context, req model.PaymentActionRequest) (*model.Settlement, error) {
	settlement, err := settlementForRelay(ctx, req.SettlementID)
	if err != nil {
		return nil, err
	}
	if settlement.ReleaseProofHash != "" && settlement.ReleaseProofHash == req.ProofHash {
		return settlement, nil
	}
	if settlement.State != model.SettlementPaymentPending {
		return nil, errors.New("ERR_TRANSFER_NOT_COMMITTED")
	}
	receipt, err := validatePaymentProof(ctx, req, *settlement, model.PaymentReleased)
	if err != nil {
		return nil, err
	}
	if err := savePaymentReferences(ctx, *receipt); err != nil {
		return nil, err
	}
	settlement.State = model.SettlementCompleted
	settlement.ReleaseProofHash = req.ProofHash
	return settlement, saveSettlement(ctx, settlement, "PaymentReleased")
}

func settlementForRelay(ctx Context, id string) (*model.Settlement, error) {
	settlement, err := readControl[model.Settlement](ctx, "SETTLEMENT", id)
	if err != nil {
		return nil, err
	}
	if settlement == nil {
		return nil, errors.New("ERR_SETTLEMENT_NOT_FOUND")
	}
	if err := authorizeRelay(ctx, settlement.Terms.BuyerID); err == nil {
		return settlement, nil
	}
	if err := authorizeRelay(ctx, settlement.Terms.SellerID); err != nil {
		return nil, err
	}
	return settlement, nil
}

func (c *QueryContract) ReadSettlement(ctx Context, settlementID string) (*model.Settlement, error) {
	if _, err := authz.Caller(ctx); err != nil {
		return nil, err
	}
	return settlementForRelay(ctx, settlementID)
}

func validatePaymentProof(ctx Context, req model.PaymentActionRequest, settlement model.Settlement,
	purpose model.PaymentPurpose) (*model.PaymentReceipt, error) {
	raw, err := transientProof(ctx, "paymentReceipt")
	if err != nil {
		return nil, err
	}
	if engine.Digest(raw) != req.ProofHash {
		return nil, errors.New("ERR_PAYMENT_PROOF_HASH")
	}
	payload, signature, err := decodeProof(raw)
	if err != nil {
		return nil, err
	}
	var receipt model.PaymentReceipt
	if err := engine.DecodeCanonical(payload, &receipt); err != nil {
		return nil, err
	}
	key, err := readControl[model.SigningKey](ctx, "PAYMENTKEY", receipt.KeyID)
	if err != nil {
		return nil, err
	}
	if key == nil {
		return nil, errors.New("ERR_UNTRUSTED_PAYMENT_KEY")
	}
	return engine.VerifyPaymentReceipt(payload, signature, *key, settlement, purpose)
}

func savePaymentReferences(ctx Context, receipt model.PaymentReceipt) error {
	operationKey, err := controlKey(ctx, "PAYMENTOP", receipt.ProviderID, receipt.OperationRef)
	if err != nil {
		return err
	}
	existing, err := read[string](ctx, operationKey)
	if err != nil {
		return err
	}
	if existing != nil {
		return errors.New("ERR_PAYMENT_REFERENCE_REUSED")
	}
	if receipt.HoldRef != "" {
		holdKey, err := controlKey(ctx, "PAYMENTHOLD", receipt.ProviderID, receipt.HoldRef)
		if err != nil {
			return err
		}
		owner, err := read[string](ctx, holdKey)
		if err != nil {
			return err
		}
		if owner != nil && *owner != receipt.SettlementID {
			return errors.New("ERR_PAYMENT_REFERENCE_REUSED")
		}
		if owner == nil {
			if err := write(ctx, holdKey, receipt.SettlementID); err != nil {
				return err
			}
		}
	}
	return write(ctx, operationKey, receipt.SettlementID)
}
