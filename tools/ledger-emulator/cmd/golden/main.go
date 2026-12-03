// Command golden writes Go encoding/json bytes for every structure the backend signs or
// sends, so the TypeScript canonical encoder can be checked byte for byte.
//
// Usage: go run ./cmd/golden <output-dir>
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"os"
	"path/filepath"

	"trustedasset/contract"
	"trustedasset/model"
)

type fixture struct {
	Name   string          `json:"name"`
	Input  json.RawMessage `json:"input"`
	JSON   string          `json:"json"`
	SHA256 string          `json:"sha256"`
}

type actionPayload struct {
	ChannelID string `json:"channelId"`
	Action    string `json:"action"`
	KeyID     string `json:"keyId"`
	Request   any    `json:"request"`
}

type schedulePayload struct {
	ChannelID string                      `json:"channelId"`
	Request   contract.ScheduleAssignment `json:"request"`
}

func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: golden <output-dir>")
	}
	op := model.AssetOperation{OperationID: "op-1", AssetID: "INV-2026-000143", ExpectedLedgerVersion: "3"}
	digest := "aa" + hex.EncodeToString(make([]byte, 31))
	request := model.RegisterAssetRequest{OperationID: "op-reg", AssetID: "INV-2026-000143", AssetTypeCode: "INVOICE",
		DefinitionVersion: 1, SubmissionVersionID: "sv-1", OriginatorOrgID: "ORG-STEELCO", CounterpartyOrgID: "ORG-TATA",
		ClaimFingerprint: digest, DocumentHash: digest, AttributesHash: digest, FaceValueMinor: "725000000", Currency: "INR",
		IssueDate: "2026-11-01", MaturityDate: "2027-01-30",
		SourceEvidence: model.EvidenceReference{IssuerID: "ORG-IRP", KeyID: "KEY-IRP-1", Format: "HARVEY_RAIL_STATEMENT_V1"}}
	schedule := &model.PaymentSchedule{PayerID: "ORG-TATA", AgentID: "ORG-CITI", CollectionAccount: "CITI-COLL-INV-2026-000143",
		Payments: []model.PaymentTerms{{ID: "PRINCIPAL-1", Kind: "PRINCIPAL", RecordDate: "2027-01-27", DueDate: "2027-01-30", AmountMinor: "725000000"}}}
	instruction := model.PurchaseInstruction{ChannelID: "mychannel", PurchaseID: "p-1", OfferingID: "o-1", AssetID: "INV-2026-000143",
		BuyerID: "ORG-PRIYA", SellerID: "ORG-STEELCO", Units: "100", UnitPriceMinor: "70000", TotalMinor: "7000000", Currency: "INR",
		ExpiresAt: "2026-12-01T10:00:00Z", KeyID: "KEY-PRIYA-1"}
	institutional := instruction
	institutional.UnitPriceMinor = ""
	institutional.Units = "10000"
	institutional.TotalMinor = "695000000"

	cases := []struct {
		name  string
		value any
	}{
		{"signingKey", model.SigningKey{ID: "KEY-A-1", OwnerID: "ORG-A", PublicKeyBase64: "AAAA"}},
		{"keyRequest", contract.KeyRequest{Key: model.SigningKey{ID: "KEY-A-1", OwnerID: "ORG-A", PublicKeyBase64: "AAAA"}, ProofOfPossession: "c2ln"}},
		{"participant", model.Participant{ID: "ORG-A", Admitted: true, RegistrarIdentity: "cmVsYXk.aWQ"}},
		{"participantInstitution", model.Participant{FinancialInstitution: true, AdditionalRelays: []string{"Y2hlY2tlcg"}, ID: "ORG-CITI", Admitted: true, RegistrarIdentity: "cmVsYXk.aWQ"}},
		{"definitionInvoice", model.Definition{TypeCode: "INVOICE", Version: 1, EvidenceFormat: "HARVEY_RAIL_STATEMENT_V1", ClaimNamespace: "GST_IRN", IssuerKeyID: "KEY-IRP-1",
			Workflow: &model.Workflow{RequirePayerAcknowledgement: true, CustodianOrgID: "ORG-CITI", CustodianKeyID: "KEY-CITI-CUSTODY-1", ValuationKeyID: "KEY-CITI-VALUATION-1", UnitSupplyRule: "AT_FIRST_OFFERING", MinUnits: "1", MaxUnits: "100000"}}},
		{"definitionBond", model.Definition{TypeCode: "MUNICIPAL_BOND", Version: 1, EvidenceFormat: "HARVEY_RAIL_STATEMENT_V1", ClaimNamespace: "SEBI_ISIN", IssuerKeyID: "KEY-IRP-1",
			Workflow: &model.Workflow{CustodianOrgID: "ORG-CITI", CustodianKeyID: "KEY-CITI-CUSTODY-1", UnitSupplyRule: "AT_REGISTRATION", MinUnits: "1", MaxUnits: "10000000"}}},
		{"registerAssetRequest", request},
		{"statementInvoice", model.RegistrationStatement{Schedule: schedule, ChannelID: "mychannel", Request: request, ClaimNamespace: "GST_IRN", VerifiedReference: "IRN-abc123"}},
		{"statementBondNoSchedule", model.RegistrationStatement{ChannelID: "mychannel", Request: request, ClaimNamespace: "SEBI_ISIN", VerifiedReference: "INE0CHN20414", FixedUnits: "1000000", IssueUnitPriceMinor: "10000"}},
		{"envelope", model.SignedEvidenceEnvelope{PayloadBase64: "e30=", SignatureBase64: "c2ln"}},
		{"registrationProof", model.RegistrationProof{SupplierApproval: model.Signature{KeyID: "KEY-STEELCO-1", SignatureBase64: "c2ln"}, SignedSubmissionBase64: "e30=", IssuerSignedEvidenceBase64: "e30="}},
		{"actionVerificationMinimal", actionPayload{"mychannel", "RecordVerification", "KEY-TATA-1", model.RecordVerificationRequest{AssetOperation: op, GateCode: "PAYER_ACKNOWLEDGEMENT", Decision: "ACKNOWLEDGED", DocumentHash: digest}}},
		{"actionVerificationFull", actionPayload{"mychannel", "RecordVerification", "KEY-CITI-CUSTODY-1", model.RecordVerificationRequest{AssetOperation: op, GateCode: "CUSTODIAN_VERIFICATION", Decision: "FAILED", DocumentHash: digest, EvidenceHash: digest, ReasonCode: "KYC_MISMATCH"}}},
		{"actionValuation", actionPayload{"mychannel", "AnchorValuation", "KEY-CITI-VALUATION-1", model.AnchorValuationRequest{AssetOperation: op, ValuationID: "val-1", CustodianAttestationID: "op-c", AmountMinor: "700000000", Currency: "INR", MinUnits: "1", MaxUnits: "100", UnitPriceMinor: "7000000", CalculationHash: digest}}},
		{"actionDecision", actionPayload{"mychannel", "RecordValuationDecision", "KEY-STEELCO-1", model.RecordValuationDecisionRequest{AssetOperation: op, ValuationID: "val-1", Decision: "ACCEPTED"}}},
		{"actionOpenPublic", actionPayload{"mychannel", "OpenOffering", "KEY-STEELCO-1", model.OpenOfferingRequest{AssetOperation: op, OfferingID: "o-1", ValuationID: "val-1", Mode: "PUBLIC", TotalUnits: "10000", OfferedUnits: "6000", ClosesAt: "2026-12-15T00:00:00Z"}}},
		{"actionOpenSingleNoValuation", actionPayload{"mychannel", "OpenOffering", "KEY-STEELCO-1", model.OpenOfferingRequest{AssetOperation: op, OfferingID: "o-2", Mode: "SINGLE", TotalUnits: "1", OfferedUnits: "1", ClosesAt: "2026-12-15T00:00:00Z", InviteeID: "ORG-HDFC"}}},
		{"actionClose", actionPayload{"mychannel", "CloseOffering", "KEY-STEELCO-1", model.CloseOfferingRequest{AssetOperation: op, OfferingID: "o-1"}}},
		{"actionResalePublic", actionPayload{"mychannel", "CreateResaleListing", "KEY-PRIYA-1", model.ResaleListingRequest{AssetOperation: op, OfferingID: "o-3", SellerID: "ORG-PRIYA", Mode: "PUBLIC", Units: "50", UnitPriceMinor: "71000", ClosesAt: "2026-12-20T00:00:00Z"}}},
		{"actionResaleSingle", actionPayload{"mychannel", "CreateResaleListing", "KEY-HDFC-1", model.ResaleListingRequest{AssetOperation: op, OfferingID: "o-4", SellerID: "ORG-HDFC", Mode: "SINGLE", Units: "10000", DealTotalMinor: "700000000", InviteeID: "ORG-CITI", ClosesAt: "2026-12-20T00:00:00Z"}}},
		{"actionCancel", actionPayload{"mychannel", "BeginReservationCancellation", "KEY-PRIYA-1", model.BeginCancellationRequest{SettlementID: "p-1", ReasonCode: "BUYER_CANCELLED"}}},
		{"purchasePublic", instruction},
		{"purchaseInstitutional", institutional},
		{"paymentReceiptHeld", model.PaymentReceipt{ChannelID: "mychannel", Purpose: model.PaymentHeld, ProviderID: "ORG-PAYSIM", KeyID: "KEY-PAYSIM-1", SettlementID: "p-1", ConsentDigest: digest, BuyerID: "ORG-PRIYA", SellerID: "ORG-STEELCO", TotalMinor: "7000000", Currency: "INR", HoldRef: "hold-1", OperationRef: "simop-1"}},
		{"paymentReceiptCancelNoHold", model.PaymentReceipt{ChannelID: "mychannel", Purpose: model.PaymentCancelled, ProviderID: "ORG-PAYSIM", KeyID: "KEY-PAYSIM-1", SettlementID: "p-1", ConsentDigest: digest, BuyerID: "ORG-PRIYA", SellerID: "ORG-STEELCO", TotalMinor: "7000000", Currency: "INR", OperationRef: "simop-2"}},
		{"servicingReceipt", model.ServicingReceipt{PostedAt: "2027-01-30T09:00:00Z", PaymentID: model.PaymentID{AssetID: "INV-2026-000143", PaymentID: "PRINCIPAL-1"}, ChannelID: "mychannel", AgentID: "ORG-CITI", KeyID: "KEY-CITI-AGENT-1", Reference: "coll-1", Purpose: "COLLECTION", Account: "CITI-COLL-INV-2026-000143", PartyID: "ORG-TATA", AmountMinor: "725000000", Currency: "INR"}},
		{"servicingProof", contract.ServicingProof{PaymentID: model.PaymentID{AssetID: "INV-2026-000143", PaymentID: "PRINCIPAL-1"}, ProofHash: digest}},
		{"scheduleAssignment", schedulePayload{"mychannel", contract.ScheduleAssignment{AssetID: "INV-2026-000143", Schedule: *schedule, KeyID: "KEY-STEELCO-1"}}},
		{"claimReference", model.ClaimReference{Namespace: "GST_IRN", Reference: "IRN-abc123"}},
		{"lookup", model.RegistrationLookupRequest{SubmitterScope: "cmVsYXk.aWQ", OperationID: "op-1"}},
		{"escaping", model.SigningKey{ID: "a<b>&c", OwnerID: "₹ தமிழ்   ", PublicKeyBase64: `quote" back\slash`}},
	}

	fixtures := make([]fixture, 0, len(cases))
	for _, c := range cases {
		raw, err := json.Marshal(c.value)
		if err != nil {
			log.Fatalf("%s: %v", c.name, err)
		}
		sum := sha256.Sum256(raw)
		fixtures = append(fixtures, fixture{Name: c.name, Input: raw, JSON: string(raw), SHA256: hex.EncodeToString(sum[:])})
	}
	out, err := json.MarshalIndent(fixtures, "", "  ")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(os.Args[1], 0o755); err != nil {
		log.Fatal(err)
	}
	target := filepath.Join(os.Args[1], "go-json.golden.json")
	if err := os.WriteFile(target, append(out, '\n'), 0o644); err != nil {
		log.Fatal(err)
	}
	log.Printf("wrote %d fixtures to %s", len(fixtures), target)
}
