package engine

import (
	"testing"
	"trustedasset/model"
)

func TestSemiannualCouponSchedule(t *testing.T) {
	a := model.Asset{IssueDate: "2026-01-31", MaturityDate: "2027-01-31", FaceValueMinor: "10000000", OriginatorOrgID: "city"}
	terms := model.CouponTerms{ProjectValueMinor: "50000000", AnnualCouponBps: 800, PaymentsPerYear: 2, CollectionAccount: "collections"}
	s, err := CouponSchedule(a, "citi", terms)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Payments) != 3 || s.Payments[0].AmountMinor != "400000" || s.Payments[0].RecordDate != "2026-07-30" || s.Payments[1].DueDate != a.MaturityDate || s.Payments[2].AmountMinor != a.FaceValueMinor {
		t.Fatalf("unexpected schedule: %+v", s)
	}
	a.MaturityDate = "2027-02-01"
	if _, err := CouponSchedule(a, "citi", terms); err == nil {
		t.Fatal("accepted irregular final period")
	}
}
