package engine

import (
	"errors"
	"math/big"
	"strconv"
	"time"
	"trustedasset/model"
)

// CouponSchedule supports level, full calendar periods, with amounts rounded half up in minor units.
func CouponSchedule(a model.Asset, agent string, terms model.CouponTerms) (*model.PaymentSchedule, error) {
	invalid := errors.New("ERR_COUPON_TERMS")
	face, err := ParseQuantity(a.FaceValueMinor, 1)
	if err != nil {
		return nil, err
	}
	if _, err := ParseQuantity(terms.ProjectValueMinor, 1); err != nil {
		return nil, invalid
	}
	freq := int(terms.PaymentsPerYear)
	if freq <= 0 || 12%freq != 0 || terms.AnnualCouponBps < 0 || terms.CollectionAccount == "" {
		return nil, invalid
	}
	start, err := time.Parse(time.DateOnly, a.IssueDate)
	end, endErr := time.Parse(time.DateOnly, a.MaturityDate)
	if err != nil || endErr != nil || !end.After(start) {
		return nil, invalid
	}
	payer := a.CounterpartyOrgID
	if payer == "" {
		payer = a.OriginatorOrgID
	}
	s := &model.PaymentSchedule{AgentID: agent, PayerID: payer, CollectionAccount: terms.CollectionAccount}
	add := func(id, kind, amount string, due time.Time) {
		s.Payments = append(s.Payments, model.PaymentTerms{ID: id, Kind: kind, AmountMinor: amount,
			DueDate: due.Format(time.DateOnly), RecordDate: due.AddDate(0, 0, -1).Format(time.DateOnly)})
	}
	if terms.AnnualCouponBps > 0 {
		den := int64(10000 * freq)
		n := new(big.Int).Mul(big.NewInt(face), big.NewInt(int64(terms.AnnualCouponBps)))
		n.Add(n, big.NewInt(den/2)).Quo(n, big.NewInt(den))
		if n.Sign() <= 0 || !n.IsInt64() {
			return nil, invalid
		}
		for i := 1; ; i++ {
			first := time.Date(start.Year(), start.Month()+time.Month(i*(12/freq)), 1, 0, 0, 0, 0, time.UTC)
			last := first.AddDate(0, 1, -1).Day()
			due := first.AddDate(0, 0, min(start.Day(), last)-1)
			if due.After(end) {
				return nil, invalid
			}
			add("coupon-"+strconv.Itoa(i), "INTEREST", n.String(), due)
			if due.Equal(end) {
				break
			}
		}
	}
	add("principal", "PRINCIPAL", a.FaceValueMinor, end)
	return s, ValidateSchedule(*s, a)
}
