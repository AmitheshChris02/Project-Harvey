package engine

import (
	"testing"
	"trustedasset/model"
)

func TestEntitlementResidualAndOverflow(t *testing.T) {
	snapshot := model.RecordSnapshot{TotalUnits: "3", Holders: []model.SnapshotEntry{{HolderID: "B", Units: "1"}, {HolderID: "A", Units: "2"}}}
	items, err := Entitlements(snapshot, "9223372036854775807")
	if err != nil {
		t.Fatal(err)
	}
	amounts := map[string]string{}
	for _, item := range items {
		amounts[item.HolderID] = item.AmountMinor
	}
	if amounts["A"] != "6148914691236517205" || amounts["B"] != "3074457345618258602" {
		t.Fatalf("unexpected allocation %v", amounts)
	}
	snapshot.TotalUnits = "4"
	if _, err = Entitlements(snapshot, "100"); err == nil {
		t.Fatal("incomplete snapshot accepted")
	}
}
