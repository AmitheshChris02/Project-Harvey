package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"google.golang.org/protobuf/types/known/timestamppb"

	"trustedasset/contract"
)

// Outcomes reported to clients. They mirror what the Fabric Gateway client can observe.
const (
	OutcomeValid    = "VALID"
	OutcomeRejected = "ENDORSEMENT_REJECTED"
	OutcomeInvalid  = "INVALID"
	OutcomeUnknown  = "UNKNOWN"
	OutcomeEval     = "EVALUATED"
)

// Fault modes applied to the next submit calls.
const (
	FaultDropResponse = "DROP_RESPONSE_AFTER_COMMIT"
	FaultTransport    = "REJECT_BEFORE_COMMIT_TRANSPORT"
	FaultMVCC         = "MVCC_ONCE"
)

var errorCode = regexp.MustCompile(`ERR_[A-Z0-9_]+`)

type Invocation struct {
	Identity  string            `json:"identity"`
	Contract  string            `json:"contract"`
	Function  string            `json:"function"`
	Args      []string          `json:"args"`
	Transient map[string]string `json:"transient,omitempty"`
}

type Event struct {
	Name          string `json:"name"`
	PayloadBase64 string `json:"payloadBase64"`
}

type Result struct {
	TxID          string `json:"txId,omitempty"`
	Outcome       string `json:"outcome"`
	Code          string `json:"code,omitempty"`
	Message       string `json:"message,omitempty"`
	PayloadBase64 string `json:"payloadBase64,omitempty"`
	Events        []Event `json:"events,omitempty"`
}

type txRecord struct {
	TxID     string `json:"txId"`
	Outcome  string `json:"outcome"`
	Function string `json:"function"`
	Code     string `json:"code,omitempty"`
	At       string `json:"at"`
}

type Options struct {
	Channel    string
	MSPID      string
	Identities []string
	StateFile  string
}

type Ledger struct {
	mu         sync.Mutex
	channel    string
	mspID      string
	identities map[string]*identity
	order      []string
	state      map[string][]byte
	txs        map[string]txRecord
	clock      *time.Time
	faults     []string
	cc         *contractapi.ContractChaincode
	stateFile  string
}

type persisted struct {
	Identities []*identity          `json:"identities"`
	State      map[string]string    `json:"state"`
	Txs        map[string]txRecord  `json:"txs"`
	Clock      *string              `json:"clock,omitempty"`
}

func newChaincode(bootstrapCaller string) (*contractapi.ContractChaincode, error) {
	// Mirrors chaincode/trusted-asset/main.go exactly.
	return contractapi.NewChaincode(
		&contract.AssetContract{}, contract.NewGovernanceContract(bootstrapCaller),
		&contract.IdentityContract{}, &contract.QueryContract{},
	)
}

func NewLedger(opts Options) (*Ledger, error) {
	if opts.Channel == "" || opts.MSPID == "" || len(opts.Identities) == 0 {
		return nil, errors.New("channel, MSP ID and at least one identity are required")
	}
	l := &Ledger{channel: opts.Channel, mspID: opts.MSPID, identities: map[string]*identity{},
		state: map[string][]byte{}, txs: map[string]txRecord{}, stateFile: opts.StateFile}
	if err := l.load(); err != nil {
		return nil, err
	}
	for _, raw := range opts.Identities {
		name := strings.TrimSpace(raw)
		if name == "" || l.identities[name] != nil {
			continue
		}
		id, err := newIdentity(name, l.mspID)
		if err != nil {
			return nil, err
		}
		l.identities[name] = id
	}
	for name := range l.identities {
		l.order = append(l.order, name)
	}
	sort.Strings(l.order)
	if err := l.resolveCallers(); err != nil {
		return nil, err
	}
	bootstrap := ""
	if gov := l.identities["governance"]; gov != nil {
		bootstrap = gov.callerID
	}
	cc, err := newChaincode(bootstrap)
	if err != nil {
		return nil, err
	}
	l.cc = cc
	return l, l.save()
}

// resolveCallers asks the real authz code for each identity's caller ID.
func (l *Ledger) resolveCallers() error {
	probe, err := newChaincode("")
	if err != nil {
		return err
	}
	for _, name := range l.order {
		id := l.identities[name]
		if err := id.prepare(l.mspID); err != nil {
			return err
		}
		stub := l.newStub(id, "IdentityContract:ReadCallerIdentity", nil, nil, "probe")
		response := probe.Invoke(stub)
		if response.Status != 200 {
			return fmt.Errorf("resolve caller for %s: %s", name, response.Message)
		}
		id.callerID = string(response.Payload)
	}
	return nil
}

func (l *Ledger) now() time.Time {
	if l.clock != nil {
		return *l.clock
	}
	return time.Now().UTC()
}

func (l *Ledger) newStub(id *identity, function string, args []string, transient map[string][]byte, txID string) *txStub {
	all := make([][]byte, 0, len(args)+1)
	all = append(all, []byte(function))
	for _, arg := range args {
		all = append(all, []byte(arg))
	}
	if transient == nil {
		transient = map[string][]byte{}
	}
	return &txStub{committed: l.state, args: all, txID: txID, channel: l.channel, transient: transient,
		timestamp: timestamppb.New(l.now()), creator: id.creator, writes: map[string][]byte{}}
}

func newTxID() string {
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	return hex.EncodeToString(raw)
}

func decodeTransient(in map[string]string) (map[string][]byte, error) {
	out := map[string][]byte{}
	for key, value := range in {
		decoded, err := base64.StdEncoding.DecodeString(value)
		if err != nil {
			return nil, fmt.Errorf("transient %q is not base64", key)
		}
		out[key] = decoded
	}
	return out, nil
}

// requestError marks a malformed emulator request (as opposed to a contract rejection).
type requestError struct{ error }

func (l *Ledger) execute(inv Invocation, txID string) (*txStub, int32, string, []byte, error) {
	id := l.identities[inv.Identity]
	if id == nil {
		return nil, 0, "", nil, requestError{fmt.Errorf("unknown identity %q", inv.Identity)}
	}
	if inv.Contract == "" || inv.Function == "" {
		return nil, 0, "", nil, requestError{errors.New("contract and function are required")}
	}
	transient, err := decodeTransient(inv.Transient)
	if err != nil {
		return nil, 0, "", nil, requestError{err}
	}
	stub := l.newStub(id, inv.Contract+":"+inv.Function, inv.Args, transient, txID)
	response := l.cc.Invoke(stub)
	return stub, response.Status, response.Message, response.Payload, nil
}

// Evaluate runs a read-only call. Writes are discarded.
func (l *Ledger) Evaluate(inv Invocation) (Result, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	_, status, message, payload, err := l.execute(inv, newTxID())
	if err != nil {
		return Result{}, err
	}
	if status != 200 {
		return Result{Outcome: OutcomeRejected, Code: codeOf(message), Message: message}, nil
	}
	return Result{Outcome: OutcomeEval, PayloadBase64: base64.StdEncoding.EncodeToString(payload)}, nil
}

// Submit endorses and commits one transaction serially. Faults simulate lost responses and conflicts.
func (l *Ledger) Submit(inv Invocation) (Result, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	txID := newTxID()
	fault := ""
	if len(l.faults) > 0 {
		fault, l.faults = l.faults[0], l.faults[1:]
	}
	if fault == FaultTransport {
		return Result{TxID: txID, Outcome: OutcomeUnknown, Message: "simulated transport failure before endorsement"}, nil
	}
	stub, status, message, payload, err := l.execute(inv, txID)
	if err != nil {
		return Result{}, err
	}
	at := l.now().Format(time.RFC3339Nano)
	if status != 200 {
		l.txs[txID] = txRecord{TxID: txID, Outcome: OutcomeRejected, Function: inv.Function, Code: codeOf(message), At: at}
		return Result{TxID: txID, Outcome: OutcomeRejected, Code: codeOf(message), Message: message}, nil
	}
	if fault == FaultMVCC {
		l.txs[txID] = txRecord{TxID: txID, Outcome: OutcomeInvalid, Function: inv.Function, Code: "MVCC_READ_CONFLICT", At: at}
		return Result{TxID: txID, Outcome: OutcomeInvalid, Code: "MVCC_READ_CONFLICT", Message: "simulated MVCC read conflict"}, nil
	}
	for _, key := range stub.writeOrder {
		if value := stub.writes[key]; value == nil {
			delete(l.state, key)
		} else {
			l.state[key] = value
		}
	}
	l.txs[txID] = txRecord{TxID: txID, Outcome: OutcomeValid, Function: inv.Function, At: at}
	if err := l.save(); err != nil {
		return Result{}, err
	}
	result := Result{TxID: txID, Outcome: OutcomeValid, PayloadBase64: base64.StdEncoding.EncodeToString(payload)}
	if stub.eventName != "" {
		result.Events = []Event{{Name: stub.eventName, PayloadBase64: base64.StdEncoding.EncodeToString(stub.eventData)}}
	}
	if fault == FaultDropResponse {
		return Result{TxID: txID, Outcome: OutcomeUnknown, Message: "simulated lost response after commit"}, nil
	}
	return result, nil
}

func codeOf(message string) string {
	if code := errorCode.FindString(message); code != "" {
		return code
	}
	return "ERR_CHAINCODE_INPUT"
}

func (l *Ledger) Tx(txID string) (txRecord, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	tx, ok := l.txs[txID]
	return tx, ok
}

func (l *Ledger) Callers() map[string]string {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := map[string]string{}
	for name, id := range l.identities {
		out[name] = id.callerID
	}
	return out
}

func (l *Ledger) Certificates() map[string]string {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := map[string]string{}
	for name, id := range l.identities {
		out[name] = id.CertPEM
	}
	return out
}

// SetClock freezes the transaction clock at now; a nil value returns to real time.
func (l *Ledger) SetClock(now *time.Time) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now != nil {
		utc := now.UTC()
		now = &utc
	}
	l.clock = now
	return l.save()
}

func (l *Ledger) Clock() time.Time {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.now()
}

func (l *Ledger) AddFault(mode string, count int) error {
	if mode != FaultDropResponse && mode != FaultTransport && mode != FaultMVCC {
		return fmt.Errorf("unknown fault mode %q", mode)
	}
	if count <= 0 {
		count = 1
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	for i := 0; i < count; i++ {
		l.faults = append(l.faults, mode)
	}
	return nil
}

// Reset clears world state, transactions, faults and the clock. Identities are kept.
func (l *Ledger) Reset() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.state = map[string][]byte{}
	l.txs = map[string]txRecord{}
	l.faults = nil
	l.clock = nil
	return l.save()
}

// Dump returns readable keys (composite separators replaced) and JSON values for debugging.
func (l *Ledger) Dump(prefix string) map[string]json.RawMessage {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := map[string]json.RawMessage{}
	for key, value := range l.state {
		readable := strings.Trim(strings.ReplaceAll(key, "\x00", "~"), "~")
		if prefix != "" && !strings.HasPrefix(readable, prefix) {
			continue
		}
		if json.Valid(value) {
			out[readable] = value
		} else {
			quoted, _ := json.Marshal(string(value))
			out[readable] = quoted
		}
	}
	return out
}

// PutRaw overwrites one composite key. Used only by drift and discrepancy tests.
func (l *Ledger) PutRaw(objectType string, attributes []string, value []byte) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	stub := &txStub{}
	key, err := stub.CreateCompositeKey(objectType, attributes)
	if err != nil {
		return err
	}
	l.state[key] = append([]byte(nil), value...)
	return l.save()
}

func (l *Ledger) load() error {
	if l.stateFile == "" {
		return nil
	}
	raw, err := os.ReadFile(l.stateFile)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var saved persisted
	if err := json.Unmarshal(raw, &saved); err != nil {
		return fmt.Errorf("state file %s: %w", l.stateFile, err)
	}
	for _, id := range saved.Identities {
		l.identities[id.Name] = id
	}
	for key, value := range saved.State {
		decodedKey, err := base64.StdEncoding.DecodeString(key)
		if err != nil {
			return err
		}
		decodedValue, err := base64.StdEncoding.DecodeString(value)
		if err != nil {
			return err
		}
		l.state[string(decodedKey)] = decodedValue
	}
	if saved.Txs != nil {
		l.txs = saved.Txs
	}
	if saved.Clock != nil {
		parsed, err := time.Parse(time.RFC3339Nano, *saved.Clock)
		if err != nil {
			return err
		}
		l.clock = &parsed
	}
	return nil
}

func (l *Ledger) save() error {
	if l.stateFile == "" {
		return nil
	}
	saved := persisted{State: map[string]string{}, Txs: l.txs}
	for _, name := range l.order {
		saved.Identities = append(saved.Identities, l.identities[name])
	}
	for key, value := range l.state {
		saved.State[base64.StdEncoding.EncodeToString([]byte(key))] = base64.StdEncoding.EncodeToString(value)
	}
	if l.clock != nil {
		formatted := l.clock.Format(time.RFC3339Nano)
		saved.Clock = &formatted
	}
	raw, err := json.Marshal(saved)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(l.stateFile), 0o700); err != nil {
		return err
	}
	tmp := l.stateFile + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, l.stateFile)
}
