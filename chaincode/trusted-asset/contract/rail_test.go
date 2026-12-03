package contract

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/v2/pkg/cid"
	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"google.golang.org/protobuf/types/known/timestamppb"

	"trustedasset/authz"
	"trustedasset/engine"
	"trustedasset/model"
)

type railStub struct {
	shim.ChaincodeStubInterface
	state     map[string][]byte
	transient map[string][]byte
}

func (s *railStub) GetState(key string) ([]byte, error)      { return s.state[key], nil }
func (s *railStub) PutState(key string, value []byte) error  { s.state[key] = value; return nil }
func (s *railStub) GetChannelID() string                     { return "test-rail" }
func (s *railStub) GetTxID() string                          { return "test-tx" }
func (s *railStub) GetTransient() (map[string][]byte, error) { return s.transient, nil }
func (s *railStub) SetEvent(string, []byte) error            { return nil }
func (s *railStub) GetTxTimestamp() (*timestamppb.Timestamp, error) {
	return timestamppb.New(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)), nil
}
func (s *railStub) CreateCompositeKey(category string, parts []string) (string, error) {
	return shim.CreateCompositeKey(category, parts)
}

type railIdentity struct{ cid.ClientIdentity }

func (railIdentity) GetID() (string, error)    { return "common-relay", nil }
func (railIdentity) GetMSPID() (string, error) { return "TestMSP", nil }

type railFixture struct {
	t          *testing.T
	ctx        contractapi.TransactionContext
	stub       *railStub
	signers    map[string]ed25519.PrivateKey
	asset      AssetContract
	governance *GovernanceContract
}

func newRailFixture(t *testing.T) *railFixture {
	f := &railFixture{t: t, stub: &railStub{state: map[string][]byte{}, transient: map[string][]byte{}},
		signers: map[string]ed25519.PrivateKey{}}
	f.ctx.SetStub(f.stub)
	f.ctx.SetClientIdentity(railIdentity{})
	caller, err := authz.Caller(&f.ctx)
	checkNoError(t, err)
	f.governance = NewGovernanceContract(caller)
	checkNoError(t, f.governance.BootstrapGovernance(&f.ctx))
	for _, party := range []string{"owner", "payer", "custodian"} {
		checkNoError(t, f.governance.UpsertParticipant(&f.ctx, model.Participant{ID: party, Admitted: true, RegistrarIdentity: caller}))
		f.enroll(party, party, false)
	}
	f.enroll("custodian", "valuation", false)
	f.enroll("source", "source", true)
	return f
}

func (f *railFixture) encode(v any) []byte {
	raw, err := json.Marshal(v)
	checkNoError(f.t, err)
	return raw
}

func (f *railFixture) sign(key, domain string, payload []byte) string {
	return base64.StdEncoding.EncodeToString(ed25519.Sign(f.signers[key], append([]byte(domain+"\x00"), payload...)))
}

func (f *railFixture) enroll(owner, id string, issuer bool) {
	pub, private, err := ed25519.GenerateKey(rand.Reader)
	checkNoError(f.t, err)
	f.signers[id] = private
	key := model.SigningKey{ID: id, OwnerID: owner, PublicKeyBase64: base64.StdEncoding.EncodeToString(pub)}
	if issuer {
		checkNoError(f.t, f.governance.RegisterIssuerKey(&f.ctx, KeyRequest{Key: key}))
		return
	}
	identity := IdentityContract{}
	checkNoError(f.t, identity.RegisterParticipantSigningKey(&f.ctx, KeyRequest{Key: key,
		ProofOfPossession: f.sign(id, "harvey.enroll-signer.v1", f.encode(key))}))
}

func (f *railFixture) prepareRegistration(typeCode, asset, namespace, reference, fixed string) model.RegisterAssetRequest {
	hash := engine.Digest([]byte("evidence"))
	req := model.RegisterAssetRequest{OperationID: "register-" + asset, AssetID: asset, AssetTypeCode: typeCode, DefinitionVersion: 1,
		SubmissionVersionID: "submission-" + asset, OriginatorOrgID: "owner", ClaimFingerprint: hash, DocumentHash: hash,
		AttributesHash: hash, FaceValueMinor: "100000", Currency: "INR", IssueDate: "2026-01-01", MaturityDate: "2026-12-31",
		SourceEvidence: model.EvidenceReference{IssuerID: "source", KeyID: "source", Format: engine.RailEvidenceFormat}}
	statement := model.RegistrationStatement{ChannelID: f.stub.GetChannelID(), Request: req, ClaimNamespace: namespace, VerifiedReference: reference}
	if fixed == "" {
		req.CounterpartyOrgID = "payer"
		statement.Request = req
	} else {
		statement.FixedUnits = fixed
		statement.IssueUnitPriceMinor = "900"
	}
	payload := f.encode(statement)
	envelope := f.encode(model.SignedEvidenceEnvelope{PayloadBase64: base64.StdEncoding.EncodeToString(payload),
		SignatureBase64: f.sign("source", engine.RailStatementDomain, payload)})
	req.SourceEvidence.Hash = engine.Digest(envelope)
	f.stub.transient[registrationProofKey] = f.encode(model.RegistrationProof{
		SupplierApproval:           model.Signature{KeyID: "owner", SignatureBase64: f.sign("owner", engine.RailOriginatorDomain, payload)},
		SignedSubmissionBase64:     base64.StdEncoding.EncodeToString(payload),
		IssuerSignedEvidenceBase64: base64.StdEncoding.EncodeToString(envelope)})
	return req
}

func (f *railFixture) approve(method, key string, req any) {
	payload := f.encode(struct {
		ChannelID string `json:"channelId"`
		Action    string `json:"action"`
		KeyID     string `json:"keyId"`
		Request   any    `json:"request"`
	}{f.stub.GetChannelID(), method, key, req})
	f.stub.transient["actionApproval"] = f.encode(model.Signature{KeyID: key, SignatureBase64: f.sign(key, AssetActionDomain, payload)})
}

func TestSharedRegistrationThroughOffering(t *testing.T) {
	for _, tc := range []struct{ code, namespace, reference, fixed, price string }{
		{"INVOICE", "GST_IRN", engine.Digest([]byte("irn")), "", "950"},
		{"MUNICIPAL_BOND", "ISSUANCE", "CITY-2026-01", "100", "900"},
	} {
		t.Run(tc.code, func(t *testing.T) {
			f := newRailFixture(t)
			workflow := model.Workflow{CustodianOrgID: "custodian", CustodianKeyID: "custodian",
				UnitSupplyRule: model.SupplyAtRegistration, MinUnits: "1", MaxUnits: "1000"}
			if tc.fixed == "" {
				workflow.RequirePayerAcknowledgement = true
				workflow.ValuationKeyID = "valuation"
				workflow.UnitSupplyRule = model.SupplyAtOffering
			}
			definition := model.Definition{TypeCode: tc.code, Version: 1, EvidenceFormat: engine.RailEvidenceFormat,
				ClaimNamespace: tc.namespace, IssuerKeyID: "source", Workflow: &workflow}
			checkNoError(t, f.governance.ActivateDefinition(&f.ctx, definition))
			req := f.prepareRegistration(tc.code, "asset", tc.namespace, tc.reference, tc.fixed)
			result, err := f.asset.RegisterAsset(&f.ctx, req)
			checkNoError(t, err)
			op := func(id string) model.AssetOperation {
				return model.AssetOperation{OperationID: id, AssetID: req.AssetID, ExpectedLedgerVersion: result.LedgerVersion}
			}
			if workflow.RequirePayerAcknowledgement {
				ack := model.RecordVerificationRequest{AssetOperation: op("ack"), GateCode: "PAYER_ACKNOWLEDGEMENT", Decision: "ACKNOWLEDGED", DocumentHash: req.DocumentHash}
				f.approve("RecordVerification", "payer", ack)
				result, err = f.asset.RecordVerification(&f.ctx, ack)
				checkNoError(t, err)
			}
			checkEqual(t, model.AwaitingCustodian, result.State)
			check := model.RecordVerificationRequest{AssetOperation: op("check"), GateCode: "CUSTODIAN_VERIFICATION", Decision: "PASSED", DocumentHash: req.DocumentHash}
			f.approve("RecordVerification", "owner", check)
			_, err = f.asset.RecordVerification(&f.ctx, check)
			checkErrorContains(t, err, "ERR_INVALID_APPROVAL")
			f.approve("RecordVerification", "custodian", check)
			result, err = f.asset.RecordVerification(&f.ctx, check)
			checkNoError(t, err)
			valuationID := ""
			if workflow.ValuationKeyID != "" {
				valuationID = "valuation-1"
				valuation := model.AnchorValuationRequest{AssetOperation: op("value"), ValuationID: valuationID,
					CustodianAttestationID: "check", AmountMinor: "95000", Currency: "INR",
					MinUnits: "1", MaxUnits: "100", UnitPriceMinor: "950"}
				atFaceValue := valuation
				atFaceValue.AmountMinor = req.FaceValueMinor
				f.approve("AnchorValuation", "valuation", atFaceValue)
				_, err = f.asset.AnchorValuation(&f.ctx, atFaceValue)
				checkErrorContains(t, err, "ERR_INVALID_VALUATION")
				f.approve("AnchorValuation", "valuation", valuation)
				result, err = f.asset.AnchorValuation(&f.ctx, valuation)
				checkNoError(t, err)
				decision := model.RecordValuationDecisionRequest{AssetOperation: op("accept"), ValuationID: valuationID, Decision: "ACCEPTED"}
				f.approve("RecordValuationDecision", "owner", decision)
				result, err = f.asset.RecordValuationDecision(&f.ctx, decision)
				checkNoError(t, err)
			}
			open := model.OpenOfferingRequest{AssetOperation: op("open"), OfferingID: "offer", ValuationID: valuationID,
				Mode: "PUBLIC", TotalUnits: "100", OfferedUnits: "30", ClosesAt: "2026-06-01T00:00:00Z"}
			if valuationID != "" {
				tooManyUnits := open
				tooManyUnits.TotalUnits = "125"
				f.approve("OpenOffering", "owner", tooManyUnits)
				_, err = f.asset.OpenOffering(&f.ctx, tooManyUnits)
				checkErrorContains(t, err, "ERR_INVALID_VALUED_SUPPLY")
			}
			f.approve("OpenOffering", "owner", open)
			result, err = f.asset.OpenOffering(&f.ctx, open)
			checkNoError(t, err)
			replay, err := f.asset.OpenOffering(&f.ctx, open)
			checkNoError(t, err)
			checkEqual(t, result, replay)
			query := QueryContract{}
			offer, err := query.ReadOffering(&f.ctx, "asset", "offer")
			checkNoError(t, err)
			checkEqual(t, tc.price, offer.UnitPriceMinor)
			hold, err := query.ReadHolding(&f.ctx, "asset", "owner")
			checkNoError(t, err)
			checkEqual(t, "100", hold.OwnedUnits)
			checkEqual(t, "30", hold.LockedUnits)
			close := model.CloseOfferingRequest{AssetOperation: op("close"), OfferingID: "offer"}
			f.approve("CloseOffering", "owner", close)
			_, err = f.asset.CloseOffering(&f.ctx, close)
			checkNoError(t, err)
			hold, err = query.ReadHolding(&f.ctx, "asset", "owner")
			checkNoError(t, err)
			checkEqual(t, "0", hold.LockedUnits)
		})
	}
}

func TestCanonicalClaimConflictsWithAliasedReferences(t *testing.T) {
	f := newRailFixture(t)
	irn := engine.Digest([]byte("invoice reference"))

	workflow := &model.Workflow{CustodianOrgID: "custodian", CustodianKeyID: "custodian", UnitSupplyRule: model.SupplyAtRegistration, MinUnits: "1", MaxUnits: "100"}
	checkNoError(t, f.governance.ActivateDefinition(&f.ctx, model.Definition{TypeCode: "RECEIVABLE", Version: 1,
		EvidenceFormat: engine.RailEvidenceFormat, ClaimNamespace: "ALT", IssuerKeyID: "source", Workflow: workflow}))
	checkNoError(t, f.governance.ActivateDefinition(&f.ctx, model.Definition{TypeCode: "INVOICE", Version: 1,
		EvidenceFormat: engine.RailEvidenceFormat, ClaimNamespace: "GST_IRN", IssuerKeyID: "source", Workflow: workflow}))
	first := f.prepareRegistration("INVOICE", "first", "GST_IRN", irn, "100")
	_, err := f.asset.RegisterAsset(&f.ctx, first)
	checkNoError(t, err)

	checkNoError(t, f.governance.LinkClaimAlias(&f.ctx, model.ClaimReference{Namespace: "ALT", Reference: "alternate-1"},
		model.ClaimReference{Namespace: "GST_IRN", Reference: irn}))
	req := f.prepareRegistration("RECEIVABLE", "second", "ALT", "alternate-1", "100")
	_, err = f.asset.RegisterAsset(&f.ctx, req)
	checkErrorContains(t, err, "ERR_DUPLICATE_REFERENCE")
}

func checkNoError(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func checkEqual(t *testing.T, want, got any) {
	t.Helper()
	if !reflect.DeepEqual(want, got) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func checkErrorContains(t *testing.T, err error, code string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), code) {
		t.Fatalf("got %v, want %s", err, code)
	}
}

func TestCustodianFailureBlocksValuationAndOffering(t *testing.T) {
	f := newRailFixture(t)
	workflow := &model.Workflow{
		CustodianOrgID: "custodian", CustodianKeyID: "custodian", ValuationKeyID: "valuation",
		UnitSupplyRule: model.SupplyAtRegistration, MinUnits: "1", MaxUnits: "100",
	}
	definition := model.Definition{TypeCode: "MUNICIPAL_BOND", Version: 1, EvidenceFormat: engine.RailEvidenceFormat,
		ClaimNamespace: "ISSUANCE", IssuerKeyID: "source", Workflow: workflow}
	checkNoError(t, f.governance.ActivateDefinition(&f.ctx, definition))
	req := f.prepareRegistration(definition.TypeCode, "asset", definition.ClaimNamespace, "CITY-2026-01", "100")
	result, err := f.asset.RegisterAsset(&f.ctx, req)
	checkNoError(t, err)
	operation := func(id string) model.AssetOperation {
		return model.AssetOperation{OperationID: id, AssetID: req.AssetID, ExpectedLedgerVersion: result.LedgerVersion}
	}
	reject := model.RecordVerificationRequest{AssetOperation: operation("check"), GateCode: "CUSTODIAN_VERIFICATION",
		Decision: "FAILED", DocumentHash: req.DocumentHash, ReasonCode: "TERMS_MISMATCH"}
	f.approve("RecordVerification", "custodian", reject)
	result, err = f.asset.RecordVerification(&f.ctx, reject)
	checkNoError(t, err)
	checkEqual(t, model.CustodianFailed, result.State)
	valuation := model.AnchorValuationRequest{AssetOperation: operation("value"), ValuationID: "value",
		AmountMinor: "95000", Currency: "INR", CustodianAttestationID: "check"}
	f.approve("AnchorValuation", "valuation", valuation)
	_, err = f.asset.AnchorValuation(&f.ctx, valuation)
	checkErrorContains(t, err, "ERR_VALUATION_NOT_DUE")
	open := model.OpenOfferingRequest{AssetOperation: operation("open"), OfferingID: "offer", Mode: "PUBLIC",
		TotalUnits: "100", OfferedUnits: "30", ClosesAt: "2026-06-01T00:00:00Z"}
	f.approve("OpenOffering", "owner", open)
	_, err = f.asset.OpenOffering(&f.ctx, open)
	checkErrorContains(t, err, "ERR_OFFERING_NOT_ALLOWED")
}

func TestRegistrationRejectsUnsupportedFormatAndTamperedRequest(t *testing.T) {
	f := newRailFixture(t)
	definition := model.Definition{
		TypeCode: "INVOICE", Version: 1, ClaimNamespace: "GST_IRN", IssuerKeyID: "source",
		EvidenceFormat: "UNSUPPORTED_FORMAT",
		Workflow: &model.Workflow{CustodianOrgID: "custodian", CustodianKeyID: "custodian",
			UnitSupplyRule: model.SupplyAtRegistration, MinUnits: "1", MaxUnits: "100"},
	}
	checkErrorContains(t, f.governance.ActivateDefinition(&f.ctx, definition), "ERR_UNSUPPORTED_DEFINITION")
	definition.EvidenceFormat = engine.RailEvidenceFormat
	checkNoError(t, f.governance.ActivateDefinition(&f.ctx, definition))

	req := f.prepareRegistration(definition.TypeCode, "asset", definition.ClaimNamespace, "verified-reference", "100")
	req.FaceValueMinor = "200000"
	_, err := f.asset.RegisterAsset(&f.ctx, req)
	checkErrorContains(t, err, "ERR_STATEMENT_MISMATCH")
}
