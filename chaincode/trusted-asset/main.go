package main

import (
	"log"
	"os"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"trustedasset/contract"
)

func main() {
	// Every deployment must use the same bootstrap identity on its endorsers.
	chaincode, err := contractapi.NewChaincode(
		&contract.AssetContract{}, contract.NewGovernanceContract(os.Getenv("HARVEY_BOOTSTRAP_IDENTITY")),
		&contract.IdentityContract{}, &contract.QueryContract{},
	)
	if err != nil {
		log.Fatal(err)
	}
	if err := chaincode.Start(); err != nil {
		log.Fatal(err)
	}
}
