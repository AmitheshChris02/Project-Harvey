package main

import (
	"errors"
	"sort"
	"strings"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// txStub implements the parts of the chaincode stub the trusted-asset contracts use.
// Reads see committed state only and writes are buffered until the ledger commits them,
// matching Fabric's read-set/write-set semantics. Unimplemented methods panic through
// the embedded nil interface, which flags any contract change that needs a new API.
type txStub struct {
	shim.ChaincodeStubInterface
	committed  map[string][]byte
	args       [][]byte
	txID       string
	channel    string
	transient  map[string][]byte
	timestamp  *timestamppb.Timestamp
	creator    []byte
	writes     map[string][]byte
	writeOrder []string
	eventName  string
	eventData  []byte
}

func (s *txStub) GetArgs() [][]byte { return s.args }

func (s *txStub) GetStringArgs() []string {
	out := make([]string, len(s.args))
	for i, arg := range s.args {
		out[i] = string(arg)
	}
	return out
}

func (s *txStub) GetFunctionAndParameters() (string, []string) {
	all := s.GetStringArgs()
	if len(all) == 0 {
		return "", nil
	}
	return all[0], all[1:]
}

func (s *txStub) GetTxID() string                        { return s.txID }
func (s *txStub) GetChannelID() string                   { return s.channel }
func (s *txStub) GetCreator() ([]byte, error)            { return s.creator, nil }
func (s *txStub) GetTransient() (map[string][]byte, error) { return s.transient, nil }

func (s *txStub) GetTxTimestamp() (*timestamppb.Timestamp, error) { return s.timestamp, nil }

func (s *txStub) GetState(key string) ([]byte, error) {
	if key == "" {
		return nil, errors.New("key must not be empty")
	}
	value, ok := s.committed[key]
	if !ok {
		return nil, nil
	}
	return append([]byte(nil), value...), nil
}

func (s *txStub) PutState(key string, value []byte) error {
	if key == "" {
		return errors.New("key must not be empty")
	}
	if value == nil {
		value = []byte{}
	}
	if _, seen := s.writes[key]; !seen {
		s.writeOrder = append(s.writeOrder, key)
	}
	s.writes[key] = append([]byte(nil), value...)
	return nil
}

func (s *txStub) DelState(key string) error {
	if _, seen := s.writes[key]; !seen {
		s.writeOrder = append(s.writeOrder, key)
	}
	s.writes[key] = nil
	return nil
}

func (s *txStub) CreateCompositeKey(objectType string, attributes []string) (string, error) {
	return shim.CreateCompositeKey(objectType, attributes)
}

func (s *txStub) GetStateByPartialCompositeKey(objectType string, keys []string) (shim.StateQueryIteratorInterface, error) {
	prefix, err := shim.CreateCompositeKey(objectType, keys)
	if err != nil {
		return nil, err
	}
	matches := make([]string, 0)
	for key := range s.committed {
		if strings.HasPrefix(key, prefix) {
			matches = append(matches, key)
		}
	}
	sort.Strings(matches)
	kvs := make([]*queryresult.KV, 0, len(matches))
	for _, key := range matches {
		kvs = append(kvs, &queryresult.KV{Namespace: "trusted-asset", Key: key, Value: append([]byte(nil), s.committed[key]...)})
	}
	return &kvIterator{items: kvs}, nil
}

func (s *txStub) SetEvent(name string, payload []byte) error {
	if name == "" {
		return errors.New("event name must not be empty")
	}
	// Fabric keeps only the last event set by a transaction.
	s.eventName = name
	s.eventData = append([]byte(nil), payload...)
	return nil
}

type kvIterator struct {
	items []*queryresult.KV
	next  int
}

func (it *kvIterator) HasNext() bool { return it.next < len(it.items) }

func (it *kvIterator) Next() (*queryresult.KV, error) {
	if !it.HasNext() {
		return nil, errors.New("iterator exhausted")
	}
	item := it.items[it.next]
	it.next++
	return item, nil
}

func (it *kvIterator) Close() error { return nil }
