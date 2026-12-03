package engine

import (
	"errors"
	"math/big"
	"sort"
	"strconv"
	"time"
	"trustedasset/model"
)

func ValidateSchedule(s model.PaymentSchedule, a model.Asset) error {
	payer := a.CounterpartyOrgID
	if payer == "" {
		payer = a.OriginatorOrgID
	}
	if s.PayerID != payer || s.AgentID == "" || s.CollectionAccount == "" || len(s.Payments) == 0 {
		return errors.New("ERR_INVALID_SCHEDULE")
	}
	ids := map[string]bool{}
	previous := ""
	for i, p := range s.Payments {
		_, recordErr := time.Parse(time.DateOnly, p.RecordDate)
		_, dueErr := time.Parse(time.DateOnly, p.DueDate)
		_, amountErr := ParseQuantity(p.AmountMinor, 1)
		if !IsClaimReference(p.ID) || ids[p.ID] || recordErr != nil || dueErr != nil || amountErr != nil || p.RecordDate < a.IssueDate || p.RecordDate < previous || p.RecordDate > p.DueDate || p.DueDate > a.MaturityDate {
			return errors.New("ERR_INVALID_SCHEDULE")
		}
		final := i == len(s.Payments)-1
		if final && (p.Kind != "PRINCIPAL" || p.DueDate != a.MaturityDate || p.AmountMinor != a.FaceValueMinor) || !final && p.Kind != "INTEREST" {
			return errors.New("ERR_INVALID_SCHEDULE_TERMS")
		}
		ids[p.ID] = true
		previous = p.RecordDate
	}
	return nil
}

// Entitlements allocates remaining minor units by largest fractional remainder,
// breaking ties by holder ID. Products can exceed int64 even for valid amounts.
func Entitlements(s model.RecordSnapshot, amount string) ([]model.PayoutItem, error) {
	total, err := ParseQuantity(s.TotalUnits, 1)
	if err != nil {
		return nil, err
	}
	cash, err := ParseQuantity(amount, 1)
	if err != nil {
		return nil, err
	}
	type share struct {
		holder            string
		amount, remainder int64
	}
	shares := make([]share, 0, len(s.Holders))
	left, remainingUnits := cash, total
	seen := map[string]bool{}
	for _, h := range s.Holders {
		n, err := ParseQuantity(h.Units, 1)
		if err != nil || n > remainingUnits || seen[h.HolderID] || h.HolderID == "" {
			return nil, errors.New("ERR_INVALID_SNAPSHOT")
		}
		seen[h.HolderID] = true
		remainingUnits -= n
		product := new(big.Int).Mul(big.NewInt(n), big.NewInt(cash))
		remainder := new(big.Int)
		product.QuoRem(product, big.NewInt(total), remainder)
		shares = append(shares, share{h.HolderID, product.Int64(), remainder.Int64()})
		left -= product.Int64()
	}
	if remainingUnits != 0 {
		return nil, errors.New("ERR_INCOMPLETE_SNAPSHOT")
	}
	sort.Slice(shares, func(i, j int) bool {
		if shares[i].remainder == shares[j].remainder {
			return shares[i].holder < shares[j].holder
		}
		return shares[i].remainder > shares[j].remainder
	})
	items := make([]model.PayoutItem, 0, len(shares))
	for i, s := range shares {
		if int64(i) < left {
			s.amount++
		}
		status := "PENDING"
		if s.amount == 0 {
			status = "ZERO"
		}
		items = append(items, model.PayoutItem{HolderID: s.holder, AmountMinor: strconv.FormatInt(s.amount, 10), Status: status})
	}
	return items, nil
}
