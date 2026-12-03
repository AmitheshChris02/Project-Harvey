package contract

import (
	"errors"
	"strconv"

	"trustedasset/engine"
	"trustedasset/model"
)

// applyReservation consumes the reservation or returns its units for resale.
// It reads the same offer and seller holding used at listing and checkout.
func applyReservation(ctx Context, settlement *model.Settlement, transfer bool) error {
	terms := settlement.Terms
	offerKey, err := controlKey(ctx, "OFFER", terms.AssetID, terms.OfferingID)
	if err != nil {
		return err
	}
	offer, err := read[model.Offering](ctx, offerKey)
	if err != nil {
		return err
	}
	if offer == nil || (offer.Status != "OPEN" && offer.Status != "CLOSING") || offer.OwnerID != terms.SellerID {
		return errors.New("ERR_INCONSISTENT_OFFERING")
	}
	asset, err := readControl[model.Asset](ctx, "ASSET", terms.AssetID)
	if err != nil {
		return err
	}
	if asset == nil || (transfer && !marketable(asset)) {
		return errors.New("ERR_OFFERING_NOT_ALLOWED")
	}
	if transfer {
		if err := checkTradingCutoff(ctx, asset); err != nil {
			return err
		}
	}
	available, reserved, err := offeringUnits(offer)
	if err != nil {
		return err
	}
	units, err := engine.ParseQuantity(terms.Units, 1)
	if err != nil || units > reserved {
		return errors.New("ERR_INCONSISTENT_RESERVATION")
	}
	sellerKey, err := controlKey(ctx, "HOLD", terms.AssetID, terms.SellerID)
	if err != nil {
		return err
	}
	seller, err := read[model.Holding](ctx, sellerKey)
	if err != nil {
		return err
	}
	owned, locked, err := holdingUnits(seller)
	if err != nil || locked < available || reserved > locked-available {
		return errors.New("ERR_INCONSISTENT_HOLDING")
	}
	switch {
	case transfer:
		if err := creditBuyer(ctx, terms, asset.TotalUnits, units); err != nil {
			return err
		}
		seller.OwnedUnits = strconv.FormatInt(owned-units, 10)
		seller.LockedUnits = strconv.FormatInt(locked-units, 10)
	case offer.Status == "OPEN":
		available += units
	default:
		seller.LockedUnits = strconv.FormatInt(locked-units, 10)
	}
	reserved -= units
	offer.AvailableUnits = strconv.FormatInt(available, 10)
	offer.ReservedUnits = strconv.FormatInt(reserved, 10)
	if available == 0 && reserved == 0 {
		offer.Status = "CLOSED"
		if !offer.Secondary {
			if asset.ActiveOfferingID != terms.OfferingID {
				return errors.New("ERR_INCONSISTENT_OFFERING")
			}
			asset.ActiveOfferingID = ""
			if err := advanceAssetVersion(asset); err != nil {
				return err
			}
			if err := writeControl(ctx, "ASSET", terms.AssetID, asset); err != nil {
				return err
			}
		}
	}
	if err := write(ctx, sellerKey, seller); err != nil {
		return err
	}
	return write(ctx, offerKey, offer)
}

func creditBuyer(ctx Context, terms model.PurchaseInstruction, totalUnits string, units int64) error {
	if terms.BuyerID == terms.SellerID {
		return errors.New("ERR_INCONSISTENT_RESERVATION")
	}
	key, err := controlKey(ctx, "HOLD", terms.AssetID, terms.BuyerID)
	if err != nil {
		return err
	}
	buyer, err := read[model.Holding](ctx, key)
	if err != nil {
		return err
	}
	if buyer == nil {
		buyer = &model.Holding{AssetID: terms.AssetID, OwnerID: terms.BuyerID, OwnedUnits: "0", LockedUnits: "0"}
	}
	owned, _, err := holdingUnits(buyer)
	supply, supplyErr := engine.ParseQuantity(totalUnits, 1)
	if err != nil || supplyErr != nil || units > supply || owned > supply-units {
		return errors.New("ERR_INCONSISTENT_HOLDING")
	}
	buyer.OwnedUnits = strconv.FormatInt(owned+units, 10)
	return write(ctx, key, buyer)
}
