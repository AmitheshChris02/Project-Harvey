package model

type OpenOfferingRequest struct {
	AssetOperation
	OfferingID   string `json:"offeringId"`
	ValuationID  string `json:"valuationId,omitempty" metadata:"valuationId,optional"`
	Mode         string `json:"mode"`
	TotalUnits   string `json:"totalUnits"`
	OfferedUnits string `json:"offeredUnits"`
	ClosesAt     string `json:"closesAt"`
	InviteeID    string `json:"inviteeId,omitempty" metadata:"inviteeId,optional"`
}

type CloseOfferingRequest struct {
	AssetOperation
	OfferingID string `json:"offeringId"`
}

type Holding struct {
	AssetID     string `json:"assetId"`
	OwnerID     string `json:"ownerId"`
	OwnedUnits  string `json:"ownedUnits"`
	LockedUnits string `json:"lockedUnits"`
}

type ResaleListingRequest struct {
	AssetOperation
	OfferingID     string `json:"offeringId"`
	SellerID       string `json:"sellerId"`
	Mode           string `json:"mode"`
	Units          string `json:"units"`
	UnitPriceMinor string `json:"unitPriceMinor,omitempty" metadata:"unitPriceMinor,optional"`
	DealTotalMinor string `json:"dealTotalMinor,omitempty" metadata:"dealTotalMinor,optional"`
	InviteeID      string `json:"inviteeId,omitempty" metadata:"inviteeId,optional"`
	ClosesAt       string `json:"closesAt"`
}

type Offering struct {
	Secondary      bool   `json:"secondary,omitempty" metadata:"secondary,optional"`
	DealTotalMinor string `json:"dealTotalMinor,omitempty" metadata:"dealTotalMinor,optional"`
	OpenOfferingRequest
	OwnerID        string `json:"ownerId"`
	Status         string `json:"status"`
	AvailableUnits string `json:"availableUnits"`
	ReservedUnits  string `json:"reservedUnits"`
	UnitFaceMinor  string `json:"unitFaceMinor"`
	UnitPriceMinor string `json:"unitPriceMinor"`
	Currency       string `json:"currency"`
}
