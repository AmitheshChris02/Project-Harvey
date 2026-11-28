package contract

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"time"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

func (c *AssetContract) ReserveUnits(ctx Context, purchaseID string) (*model.ReservationResult, error) {
	raw, err := transientProof(ctx, "purchaseConsent")
	if err != nil {
		return nil, err
	}
	payload, signature, err := decodeProof(raw)
	if err != nil {
		return nil, err
	}
	var instruction model.PurchaseInstruction
	if err := engine.DecodeCanonical(payload, &instruction); err != nil {
		return nil, err
	}
	if instruction.PurchaseID != purchaseID || instruction.ChannelID != ctx.GetStub().GetChannelID() {
		return nil, errors.New("ERR_PURCHASE_SCOPE_MISMATCH")
	}
	if err := authorizeRelay(ctx, instruction.BuyerID); err != nil {
		return nil, err
	}
	existing, err := readControl[model.Settlement](ctx, "SETTLEMENT", purchaseID)
	if err != nil {
		return nil, err
	}
	digest := engine.Digest(payload)
	if existing != nil {
		if existing.ConsentDigest != digest {
			return nil, errors.New("ERR_PURCHASE_CONFLICT")
		}
		return &existing.ReservationResult, nil
	}

	asset, err := readControl[model.Asset](ctx, "ASSET", instruction.AssetID)
	if err != nil {
		return nil, err
	}
	if !marketable(asset) {
		return nil, errors.New("ERR_OFFERING_NOT_ALLOWED")
	}
	if err := checkTradingCutoff(ctx, asset); err != nil {
		return nil, err
	}
	offerKey, err := controlKey(ctx, "OFFER", instruction.AssetID, instruction.OfferingID)
	if err != nil {
		return nil, err
	}
	offer, err := read[model.Offering](ctx, offerKey)
	if err != nil {
		return nil, err
	}
	if offer == nil || offer.Status != "OPEN" || instruction.SellerID != offer.OwnerID || instruction.Currency != offer.Currency {
		return nil, errors.New("ERR_OFFERING_NOT_ACTIVE")
	}
	if _, err := admittedParticipant(ctx, offer.OwnerID); err != nil {
		return nil, err
	}
	key, err := participantKey(ctx, instruction.BuyerID, instruction.KeyID)
	if err != nil {
		return nil, err
	}
	domain := engine.PublicPurchaseDomain
	if offer.Mode == "SINGLE" {
		domain = engine.InstitutionalPurchaseDomain
	}
	terms, err := engine.VerifyPurchaseConsent(payload, signature, *key, domain)
	if err != nil {
		return nil, err
	}
	sellerApprovalKey, err := verifyPurchaseTerms(ctx, *terms, *offer, payload)
	if err != nil {
		return nil, err
	}

	units, _ := engine.ParseQuantity(terms.Units, 1)
	available, reserved, err := offeringUnits(offer)
	if err != nil {
		return nil, err
	}
	if units > available {
		return nil, errors.New("ERR_INSUFFICIENT_UNITS")
	}
	holding, err := readControl[model.Holding](ctx, "HOLD", terms.AssetID, terms.SellerID)
	if err != nil {
		return nil, err
	}
	_, locked, err := holdingUnits(holding)
	if err != nil || locked < available || reserved > locked-available {
		return nil, errors.New("ERR_INCONSISTENT_HOLDING")
	}
	activeKeyID, err := readControl[string](ctx, "PAYMENTCONFIG", "active")
	if err != nil {
		return nil, err
	}
	if activeKeyID == nil {
		return nil, errors.New("ERR_PAYMENT_PROVIDER_NOT_CONFIGURED")
	}
	provider, err := readControl[model.SigningKey](ctx, "PAYMENTKEY", *activeKeyID)
	if err != nil {
		return nil, err
	}
	if provider == nil || provider.Revoked {
		return nil, errors.New("ERR_PAYMENT_PROVIDER_NOT_CONFIGURED")
	}
	result := model.ReservationResult{PurchaseID: purchaseID, ConsentDigest: digest, ReservationTxID: ctx.GetStub().GetTxID()}
	settlement := model.Settlement{ReservationResult: result, Terms: *terms, ProviderID: provider.OwnerID,
		SellerApprovalKeyID: sellerApprovalKey, State: model.SettlementReserved}

	offer.AvailableUnits = strconv.FormatInt(available-units, 10)
	offer.ReservedUnits = strconv.FormatInt(reserved+units, 10)
	if err := write(ctx, offerKey, offer); err != nil {
		return nil, err
	}
	if err := saveSettlement(ctx, &settlement, "UnitsReserved"); err != nil {
		return nil, err
	}
	return &result, nil
}

func verifyPurchaseTerms(ctx Context, terms model.PurchaseInstruction, offer model.Offering, payload []byte) (string, error) {
	now, err := transactionTime(ctx)
	if err != nil {
		return "", err
	}
	expires, _ := time.Parse(time.RFC3339, terms.ExpiresAt)
	closes, err := time.Parse(time.RFC3339, offer.ClosesAt)
	if err != nil || !now.Before(closes) || !now.Before(expires) || expires.After(closes) {
		return "", errors.New("ERR_PURCHASE_EXPIRED")
	}
	switch offer.Mode {
	case "PUBLIC":
		if terms.UnitPriceMinor != offer.UnitPriceMinor {
			return "", errors.New("ERR_PURCHASE_TERMS_MISMATCH")
		}
		return "", nil
	case "SINGLE":
		if terms.BuyerID != offer.InviteeID || terms.Units != offer.TotalUnits || terms.UnitPriceMinor != "" ||
			(offer.DealTotalMinor != "" && terms.TotalMinor != offer.DealTotalMinor) {
			return "", errors.New("ERR_PURCHASE_TERMS_MISMATCH")
		}
		if err := requireInstitution(ctx, terms.BuyerID); err != nil {
			return "", err
		}
		// A resale listing already contains the seller's signed, fixed deal.
		if offer.Secondary {
			return "", requireInstitution(ctx, terms.SellerID)
		}
		return verifyInstitutionalSale(ctx, terms.SellerID, payload)
	default:
		return "", errors.New("ERR_UNSUPPORTED_OFFER_MODE")
	}
}

func verifyInstitutionalSale(ctx Context, seller string, payload []byte) (string, error) {
	raw, err := transientProof(ctx, "sellerApproval")
	if err != nil {
		return "", err
	}
	var approval model.Signature
	if err := json.Unmarshal(raw, &approval); err != nil {
		return "", err
	}
	key, err := participantKey(ctx, seller, approval.KeyID)
	if err != nil {
		return "", err
	}
	if err := engine.VerifySignature(engine.InstitutionalSaleDomain, payload, approval.SignatureBase64, *key); err != nil {
		return "", err
	}
	return key.ID, nil
}

func offeringUnits(offer *model.Offering) (available, reserved int64, err error) {
	if offer == nil {
		return 0, 0, errors.New("ERR_OFFERING_NOT_ACTIVE")
	}
	available, err = engine.ParseQuantity(offer.AvailableUnits, 0)
	reserved, reservedErr := engine.ParseQuantity(offer.ReservedUnits, 0)
	listed, listedErr := engine.ParseQuantity(offer.OfferedUnits, 1)
	if err != nil || reservedErr != nil || listedErr != nil || available > listed || reserved > listed-available {
		return 0, 0, errors.New("ERR_INCONSISTENT_OFFERING")
	}
	return available, reserved, nil
}

func authorizeRelay(ctx Context, participantID string) error {
	caller, err := authz.Caller(ctx)
	if err != nil {
		return err
	}
	participant, err := admittedParticipant(ctx, participantID)
	if err != nil {
		return err
	}
	if participant.RegistrarIdentity != caller && !slices.Contains(participant.AdditionalRelays, caller) {
		return errors.New("ERR_UNAUTHORIZED")
	}
	return nil
}

func transientProof(ctx Context, name string) ([]byte, error) {
	transient, err := ctx.GetStub().GetTransient()
	if err != nil {
		return nil, err
	}
	raw := transient[name]
	if len(raw) == 0 || len(raw) > 16*1024 {
		return nil, errors.New("ERR_INVALID_TRANSIENT_PROOF")
	}
	return raw, nil
}

func decodeProof(raw []byte) ([]byte, string, error) {
	var proof model.SignedEvidenceEnvelope
	if err := engine.DecodeCanonical(raw, &proof); err != nil {
		return nil, "", err
	}
	payload, err := base64.StdEncoding.DecodeString(proof.PayloadBase64)
	return payload, proof.SignatureBase64, err
}

func saveSettlement(ctx Context, settlement *model.Settlement, event string) error {
	if err := writeControl(ctx, "SETTLEMENT", settlement.PurchaseID, settlement); err != nil {
		return err
	}
	payload, err := json.Marshal(struct {
		SettlementID string                `json:"settlementId"`
		State        model.SettlementState `json:"state"`
	}{settlement.PurchaseID, settlement.State})
	if err != nil {
		return err
	}
	return ctx.GetStub().SetEvent(event, payload)
}
