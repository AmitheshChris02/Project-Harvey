package engine

import (
	"errors"
	"strconv"
)

func ParseQuantity(value string, minimum int64) (int64, error) {
	number, err := strconv.ParseInt(value, 10, 64)
	if err != nil || number < minimum || strconv.FormatInt(number, 10) != value {
		return 0, errors.New("ERR_INVALID_QUANTITY")
	}
	return number, nil
}

func ExactUnitAmount(amount string, units int64) (string, error) {
	value, err := ParseQuantity(amount, 1)
	if err != nil || units <= 0 || value%units != 0 {
		return "", errors.New("ERR_INEXACT_UNIT_AMOUNT")
	}
	return strconv.FormatInt(value/units, 10), nil
}
