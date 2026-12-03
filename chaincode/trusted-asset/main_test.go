package main

import (
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"testing"
	"trustedasset/contract"
)

func TestContractMetadata(t *testing.T) {
	if _, err := contractapi.NewChaincode(&contract.AssetContract{}, contract.NewGovernanceContract("test-admin"), &contract.IdentityContract{}, &contract.QueryContract{}); err != nil {
		t.Fatal(err)
	}
}
