package engine

import (
	"errors"
	"math"
	"time"

	"trustedasset/model"
)

const PublicPurchaseDomain = "harvey.public-purchase.v1"
const InstitutionalPurchaseDomain = "harvey.institutional-purchase.v1"
const InstitutionalSaleDomain = "harvey.institutional-sale.v1"

func VerifyPurchaseConsent(payload []byte, signature string, key model.SigningKey, domain string) (*model.PurchaseInstruction, error) {
	var terms model.PurchaseInstruction
	if err := DecodeCanonical(payload, &terms); err != nil {
		return nil, err
	}
	if err := VerifySignature(domain, payload, signature, key); err != nil {
		return nil, err
	}
	units, err := ParseQuantity(terms.Units, 1)
	total, totalErr := ParseQuantity(terms.TotalMinor, 1)
	if err != nil || totalErr != nil || key.ID != terms.KeyID || key.OwnerID != terms.BuyerID ||
		terms.BuyerID == terms.SellerID || terms.SellerID == "" || terms.OfferingID == "" || terms.AssetID == "" ||
		!IsClaimReference(terms.PurchaseID) || !currencyPattern.MatchString(terms.Currency) {
		return nil, errors.New("ERR_INVALID_PURCHASE")
	}
	if terms.UnitPriceMinor != "" || domain == PublicPurchaseDomain {
		price, err := ParseQuantity(terms.UnitPriceMinor, 1)
		if err != nil || price > math.MaxInt64/units || price*units != total {
			return nil, errors.New("ERR_INVALID_PURCHASE_PRICE")
		}
	}
	expiry, err := time.Parse(time.RFC3339, terms.ExpiresAt)
	if err != nil || expiry.UTC().Format(time.RFC3339) != terms.ExpiresAt {
		return nil, errors.New("ERR_INVALID_PURCHASE_EXPIRY")
	}
	return &terms, nil
}
