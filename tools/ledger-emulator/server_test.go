package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"trustedasset/model"
)

func newTestLedger(t *testing.T) *Ledger {
	t.Helper()
	l, err := NewLedger(Options{Channel: "mychannel", MSPID: "Org1MSP", Identities: []string{"governance", "relay", "checker"}})
	if err != nil {
		t.Fatal(err)
	}
	return l
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func submit(t *testing.T, l *Ledger, identity, contract, function string, args []string, transient map[string]string) Result {
	t.Helper()
	result, err := l.Submit(Invocation{Identity: identity, Contract: contract, Function: function, Args: args, Transient: transient})
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func bootstrap(t *testing.T, l *Ledger) {
	t.Helper()
	if r := submit(t, l, "governance", "GovernanceContract", "BootstrapGovernance", nil, nil); r.Outcome != OutcomeValid {
		t.Fatalf("bootstrap: %+v", r)
	}
}

func TestCallersAreDistinctAndGovernanceBootstraps(t *testing.T) {
	l := newTestLedger(t)
	callers := l.Callers()
	if callers["governance"] == "" || callers["governance"] == callers["relay"] || callers["relay"] == callers["checker"] {
		t.Fatalf("caller IDs not distinct: %v", callers)
	}
	if r := submit(t, l, "relay", "GovernanceContract", "BootstrapGovernance", nil, nil); r.Outcome != OutcomeRejected || r.Code != "ERR_UNAUTHORIZED" {
		t.Fatalf("relay bootstrap should be rejected: %+v", r)
	}
	bootstrap(t, l)
	if r := submit(t, l, "governance", "GovernanceContract", "BootstrapGovernance", nil, nil); r.Code != "ERR_ALREADY_BOOTSTRAPPED" {
		t.Fatalf("second bootstrap: %+v", r)
	}
}

func TestRejectedTransactionWritesNothing(t *testing.T) {
	l := newTestLedger(t)
	bootstrap(t, l)
	before := len(l.Dump(""))
	participant := mustJSON(t, model.Participant{ID: "ORG-A", Admitted: true, RegistrarIdentity: l.Callers()["relay"]})
	// Relay is not governance, so the write must be discarded.
	if r := submit(t, l, "relay", "GovernanceContract", "UpsertParticipant", []string{participant}, nil); r.Code != "ERR_UNAUTHORIZED" {
		t.Fatalf("expected unauthorized: %+v", r)
	}
	if after := len(l.Dump("")); after != before {
		t.Fatalf("state changed after rejection: %d -> %d", before, after)
	}
	if r := submit(t, l, "governance", "GovernanceContract", "UpsertParticipant", []string{participant}, nil); r.Outcome != OutcomeValid {
		t.Fatalf("upsert: %+v", r)
	}
	if _, ok := l.Dump("PART")["PART~ORG-A"]; !ok {
		t.Fatalf("participant not written: %v", l.Dump(""))
	}
}

func TestUnknownFieldsAndMissingRequiredFieldsAreRejected(t *testing.T) {
	l := newTestLedger(t)
	bootstrap(t, l)
	relay := l.Callers()["relay"]
	extra := `{"id":"ORG-A","admitted":true,"registrarIdentity":"` + relay + `","unexpected":1}`
	if r := submit(t, l, "governance", "GovernanceContract", "UpsertParticipant", []string{extra}, nil); r.Outcome != OutcomeRejected {
		t.Fatalf("unknown field accepted: %+v", r)
	}
	missing := `{"id":"ORG-A","registrarIdentity":"` + relay + `"}`
	if r := submit(t, l, "governance", "GovernanceContract", "UpsertParticipant", []string{missing}, nil); r.Outcome != OutcomeRejected {
		t.Fatalf("missing required field accepted: %+v", r)
	}
}

func TestSignedKeyEnrollmentThroughContractAPI(t *testing.T) {
	l := newTestLedger(t)
	bootstrap(t, l)
	participant := mustJSON(t, model.Participant{ID: "ORG-A", Admitted: true, RegistrarIdentity: l.Callers()["relay"]})
	submit(t, l, "governance", "GovernanceContract", "UpsertParticipant", []string{participant}, nil)
	public, private, _ := ed25519.GenerateKey(rand.Reader)
	key := model.SigningKey{ID: "KEY-A-1", OwnerID: "ORG-A", PublicKeyBase64: base64.StdEncoding.EncodeToString(public)}
	payload := []byte(mustJSON(t, key))
	proof := base64.StdEncoding.EncodeToString(ed25519.Sign(private, append([]byte("harvey.enroll-signer.v1\x00"), payload...)))
	request := mustJSON(t, map[string]any{"key": key, "proofOfPossession": proof})
	if r := submit(t, l, "governance", "IdentityContract", "RegisterParticipantSigningKey", []string{request}, nil); r.Outcome != OutcomeValid {
		t.Fatalf("enroll: %+v", r)
	}
	if r := submit(t, l, "governance", "IdentityContract", "RegisterParticipantSigningKey", []string{request}, nil); r.Code != "ERR_KEY_EXISTS" {
		t.Fatalf("re-enroll: %+v", r)
	}
	badProof := mustJSON(t, map[string]any{"key": model.SigningKey{ID: "KEY-A-2", OwnerID: "ORG-A", PublicKeyBase64: key.PublicKeyBase64}, "proofOfPossession": proof})
	if r := submit(t, l, "governance", "IdentityContract", "RegisterParticipantSigningKey", []string{badProof}, nil); r.Code != "ERR_INVALID_SIGNATURE" {
		t.Fatalf("bad proof: %+v", r)
	}
}

func TestPartialScanOrderAndClock(t *testing.T) {
	l := newTestLedger(t)
	for _, owner := range []string{"C", "A", "B"} {
		if err := l.PutRaw("HOLD", []string{"ASSET-1", owner}, []byte(`{}`)); err != nil {
			t.Fatal(err)
		}
	}
	if err := l.PutRaw("HOLD", []string{"ASSET-2", "A"}, []byte(`{}`)); err != nil {
		t.Fatal(err)
	}
	stub := l.newStub(l.identities["relay"], "x", nil, nil, "tx")
	it, err := stub.GetStateByPartialCompositeKey("HOLD", []string{"ASSET-1"})
	if err != nil {
		t.Fatal(err)
	}
	var owners []string
	for it.HasNext() {
		kv, _ := it.Next()
		owners = append(owners, kv.Key[strings.LastIndex(strings.TrimSuffix(kv.Key, "\x00"), "\x00")+1:len(kv.Key)-1])
	}
	if strings.Join(owners, ",") != "A,B,C" {
		t.Fatalf("scan order %v", owners)
	}
	frozen := time.Date(2027, 1, 27, 0, 0, 0, 0, time.UTC)
	if err := l.SetClock(&frozen); err != nil {
		t.Fatal(err)
	}
	if got := l.newStub(l.identities["relay"], "x", nil, nil, "tx").timestamp.AsTime(); !got.Equal(frozen) {
		t.Fatalf("clock %v", got)
	}
}

func TestFaultsAndPersistence(t *testing.T) {
	file := filepath.Join(t.TempDir(), "state.json")
	l, err := NewLedger(Options{Channel: "mychannel", MSPID: "Org1MSP", Identities: []string{"governance", "relay"}, StateFile: file})
	if err != nil {
		t.Fatal(err)
	}
	if err := l.AddFault(FaultDropResponse, 1); err != nil {
		t.Fatal(err)
	}
	r := submit(t, l, "governance", "GovernanceContract", "BootstrapGovernance", nil, nil)
	if r.Outcome != OutcomeUnknown {
		t.Fatalf("expected unknown: %+v", r)
	}
	if tx, ok := l.Tx(r.TxID); !ok || tx.Outcome != OutcomeValid {
		t.Fatalf("dropped response must still commit: %+v", tx)
	}
	if err := l.AddFault(FaultMVCC, 1); err != nil {
		t.Fatal(err)
	}
	participant := mustJSON(t, model.Participant{ID: "ORG-A", Admitted: true, RegistrarIdentity: l.Callers()["relay"]})
	if r := submit(t, l, "governance", "GovernanceContract", "UpsertParticipant", []string{participant}, nil); r.Outcome != OutcomeInvalid {
		t.Fatalf("expected MVCC invalid: %+v", r)
	}
	reopened, err := NewLedger(Options{Channel: "mychannel", MSPID: "Org1MSP", Identities: []string{"governance", "relay"}, StateFile: file})
	if err != nil {
		t.Fatal(err)
	}
	if reopened.Callers()["governance"] != l.Callers()["governance"] {
		t.Fatal("identities not persisted")
	}
	if _, ok := reopened.Dump("GOV")["GOV~admin"]; !ok {
		t.Fatal("state not persisted")
	}
	if _, ok := reopened.Dump("PART")["PART~ORG-A"]; ok {
		t.Fatal("MVCC-invalid write was committed")
	}
}

func TestHTTPRoutes(t *testing.T) {
	server := httptest.NewServer(NewServer(newTestLedger(t)))
	defer server.Close()
	body, _ := json.Marshal(Invocation{Identity: "governance", Contract: "GovernanceContract", Function: "BootstrapGovernance"})
	response, err := http.Post(server.URL+"/submit", "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	var result Result
	_ = json.NewDecoder(response.Body).Decode(&result)
	if result.Outcome != OutcomeValid || result.TxID == "" {
		t.Fatalf("submit: %+v", result)
	}
	bad, _ := http.Post(server.URL+"/submit", "application/json", strings.NewReader(`{"identity":"nobody","contract":"X","function":"Y"}`))
	if bad.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown identity status %d", bad.StatusCode)
	}
	tx, _ := http.Get(server.URL + "/tx/" + result.TxID)
	if tx.StatusCode != http.StatusOK {
		t.Fatalf("tx lookup %d", tx.StatusCode)
	}
}
