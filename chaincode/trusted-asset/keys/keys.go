package keys

import "fmt"

// CompositeKeyCreator is the part of the Fabric stub used to encode ledger keys.
type CompositeKeyCreator interface {
	CreateCompositeKey(objectType string, attributes []string) (string, error)
}

func Asset(stub CompositeKeyCreator, assetID string) (string, error) {
	return Composite(stub, "ASSET", assetID)
}

func Claim(stub CompositeKeyCreator, assetTypeCode, fingerprint string) (string, error) {
	return Composite(stub, "CLAIM", assetTypeCode, fingerprint)
}

func ExternalReference(stub CompositeKeyCreator, namespace, verifiedReference string) (string, error) {
	return Composite(stub, "EXTREF", namespace, verifiedReference)
}

func RegistrationReceipt(stub CompositeKeyCreator, submitterScope, operationID string) (string, error) {
	return Composite(stub, "IDEM", submitterScope, operationID)
}

// Composite encodes a ledger key for a named record category.
func Composite(stub CompositeKeyCreator, objectType string, parts ...string) (string, error) {
	for index, part := range parts {
		if part == "" {
			return "", fmt.Errorf("%s key component %d is empty", objectType, index+1)
		}
	}
	return stub.CreateCompositeKey(objectType, parts)
}
