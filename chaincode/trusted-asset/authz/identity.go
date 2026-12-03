package authz

import (
	"encoding/base64"
	"errors"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

func Caller(ctx contractapi.TransactionContextInterface) (string, error) {
	identity := ctx.GetClientIdentity()
	msp, err := identity.GetMSPID()
	if err != nil {
		return "", err
	}
	id, err := identity.GetID()
	if err != nil {
		return "", err
	}
	if msp == "" || id == "" {
		return "", errors.New("ERR_UNAUTHORIZED")
	}
	return base64.RawURLEncoding.EncodeToString([]byte(msp)) + "." + base64.RawURLEncoding.EncodeToString([]byte(id)), nil
}
