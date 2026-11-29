// Command harveyemulator runs the unmodified trusted-asset contracts behind a small HTTP API
// for development and integration tests. It is not a Fabric peer: execution is serial and
// every successful submit commits immediately. Bind address is loopback only.
package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func main() {
	ledger, err := NewLedger(Options{
		Channel:    env("EMULATOR_CHANNEL", "mychannel"),
		MSPID:      env("EMULATOR_MSP_ID", "Org1MSP"),
		Identities: strings.Split(env("EMULATOR_IDENTITIES", "governance,relay,checker"), ","),
		StateFile:  os.Getenv("EMULATOR_STATE_FILE"),
	})
	if err != nil {
		log.Fatal(err)
	}
	address := "127.0.0.1:" + env("EMULATOR_PORT", "7545")
	log.Printf("ledger emulator listening on http://%s (channel %s)", address, ledger.channel)
	server := &http.Server{Addr: address, Handler: NewServer(ledger), ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(server.ListenAndServe())
}

func NewServer(l *Ledger) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /submit", func(w http.ResponseWriter, r *http.Request) {
		var inv Invocation
		if !decode(w, r, &inv) {
			return
		}
		result, err := l.Submit(inv)
		reply(w, result, err)
	})
	mux.HandleFunc("POST /evaluate", func(w http.ResponseWriter, r *http.Request) {
		var inv Invocation
		if !decode(w, r, &inv) {
			return
		}
		result, err := l.Evaluate(inv)
		reply(w, result, err)
	})
	mux.HandleFunc("GET /tx/{txId}", func(w http.ResponseWriter, r *http.Request) {
		tx, ok := l.Tx(r.PathValue("txId"))
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"outcome": "NOT_FOUND"})
			return
		}
		writeJSON(w, http.StatusOK, tx)
	})
	mux.HandleFunc("GET /identities", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"channel": l.channel, "mspId": l.mspID, "callers": l.Callers()})
	})
	mux.HandleFunc("GET /admin/certificates", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, l.Certificates())
	})
	mux.HandleFunc("GET /admin/clock", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"now": l.Clock().Format(time.RFC3339)})
	})
	mux.HandleFunc("POST /admin/clock", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Now   string `json:"now"`
			Reset bool   `json:"reset"`
		}
		if !decode(w, r, &body) {
			return
		}
		if body.Reset {
			reply(w, map[string]string{"now": time.Now().UTC().Format(time.RFC3339)}, l.SetClock(nil))
			return
		}
		parsed, err := time.Parse(time.RFC3339, body.Now)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "now must be RFC3339"})
			return
		}
		reply(w, map[string]string{"now": parsed.UTC().Format(time.RFC3339)}, l.SetClock(&parsed))
	})
	mux.HandleFunc("POST /admin/fault", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Mode  string `json:"mode"`
			Count int    `json:"count"`
		}
		if !decode(w, r, &body) {
			return
		}
		if err := l.AddFault(body.Mode, body.Count); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"queued": body.Mode})
	})
	mux.HandleFunc("POST /admin/reset", func(w http.ResponseWriter, _ *http.Request) {
		reply(w, map[string]bool{"reset": true}, l.Reset())
	})
	mux.HandleFunc("GET /admin/state", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, l.Dump(r.URL.Query().Get("prefix")))
	})
	mux.HandleFunc("POST /admin/state", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ObjectType string          `json:"objectType"`
			Attributes []string        `json:"attributes"`
			Value      json.RawMessage `json:"value"`
		}
		if !decode(w, r, &body) {
			return
		}
		reply(w, map[string]bool{"written": true}, l.PutRaw(body.ObjectType, body.Attributes, body.Value))
	})
	return mux
}

func decode(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<20)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body: " + err.Error()})
		return false
	}
	return true
}

func reply(w http.ResponseWriter, value any, err error) {
	if err != nil {
		status := http.StatusInternalServerError
		var invalid requestError
		if errors.As(err, &invalid) {
			status = http.StatusBadRequest
		}
		writeJSON(w, status, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, value)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
