package engine

import (
	"errors"

	"trustedasset/model"
)

const PaymentReceiptDomain = "harvey.payment-receipt.v1"

func VerifyPaymentReceipt(payload []byte, signature string, key model.SigningKey, settlement model.Settlement,
	purpose model.PaymentPurpose) (*model.PaymentReceipt, error) {
	var receipt model.PaymentReceipt
	if err := DecodeCanonical(payload, &receipt); err != nil {
		return nil, err
	}
	if err := VerifySignature(PaymentReceiptDomain, payload, signature, key); err != nil {
		return nil, err
	}
	terms := settlement.Terms
	if receipt.KeyID != key.ID || receipt.ProviderID != key.OwnerID || receipt.ProviderID != settlement.ProviderID ||
		receipt.Purpose != purpose || receipt.ChannelID != terms.ChannelID || receipt.SettlementID != terms.PurchaseID ||
		receipt.ConsentDigest != settlement.ConsentDigest || receipt.BuyerID != terms.BuyerID ||
		receipt.SellerID != terms.SellerID || receipt.TotalMinor != terms.TotalMinor ||
		receipt.Currency != terms.Currency || !IsClaimReference(receipt.OperationRef) ||
		(receipt.HoldRef != "" && !IsClaimReference(receipt.HoldRef)) {
		return nil, errors.New("ERR_PAYMENT_RECEIPT_MISMATCH")
	}
	if purpose != model.PaymentCancelled && receipt.HoldRef == "" {
		return nil, errors.New("ERR_PAYMENT_HOLD_REQUIRED")
	}
	if receipt.TransferTxID != settlement.TransferTxID ||
		(settlement.HoldRef != "" && receipt.HoldRef != settlement.HoldRef) {
		return nil, errors.New("ERR_PAYMENT_REFERENCE_MISMATCH")
	}
	return &receipt, nil
}
