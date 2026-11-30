#!/usr/bin/env bash
BASE="$HOME/work/drunix-harvey/drunix-network/test-network/organizations/peerOrganizations"
ok=0; fail=0
check() { if [ -e "$1" ]; then echo "OK  $1"; ((ok++)); else echo "MISSING  $1"; ((fail++)); fi; }

check "$BASE/org1.example.com/users/Admin@org1.example.com/msp/signcerts/Admin@org1.example.com-cert.pem"
check "$BASE/org1.example.com/users/Admin@org1.example.com/msp/keystore"
check "$BASE/org2.example.com/users/Admin@org2.example.com/msp/signcerts/Admin@org2.example.com-cert.pem"
check "$BASE/org2.example.com/users/Admin@org2.example.com/msp/keystore"
check "$BASE/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
check "$HOME/work/harvey-demo-keys"

echo ""
echo "OK: $ok  MISSING: $fail"
ls "$HOME/work/harvey-demo-keys/" 2>/dev/null | head -15
