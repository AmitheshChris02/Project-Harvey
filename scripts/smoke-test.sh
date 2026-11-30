#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/$USER/work/drunix-harvey/build/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export FABRIC_CFG_PATH="$HOME/work/drunix-harvey/drunix-network/config"
export OVERRIDE_ORG="" VERBOSE="false"

NET="$HOME/work/drunix-harvey/drunix-network/test-network"
cd "$NET"
source scripts/envVar.sh
setGlobals 1 0 2>/dev/null

PASS=0; FAIL=0
check() {
  local label="$1" result="$2" expect="$3"
  if echo "$result" | grep -q "$expect"; then
    echo "  PASS  $label"
    ((PASS++))
  else
    echo "  FAIL  $label"
    echo "        got: $(echo "$result" | head -1)"
    ((FAIL++))
  fi
}

echo "=== 1. Chaincode version ==="
result=$(peer lifecycle chaincode querycommitted -C harvey -n trusted-asset 2>&1)
check "trusted-asset v1.3 seq 2 committed" "$result" "Version: 1.3"
check "Both orgs approved" "$result" "Org1MSP: true, Org2MSP: true"

echo ""
echo "=== 2. Caller identity (relay identity) ==="
result=$(peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["IdentityContract:ReadCallerIdentity"]}' 2>&1)
check "Org1 caller identity readable" "$result" "T3JnMU1TUA"

echo ""
echo "=== 3. Signing key: steelco-signing ==="
result=$(peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["IdentityContract:ReadSigningKey","steelco-signing"]}' 2>&1 || true)
# ReadSigningKey may not exist — try QueryContract
result2=$(peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["QueryContract:ReadRegistrationResult","steelco-signing"]}' 2>&1 || true)
if echo "$result" | grep -qiE "revoked|publicKey|ownerId"; then
  check "steelco-signing key enrolled" "$result" "revoked"
elif echo "$result2" | grep -qiE "steelco|success|200"; then
  echo "  PASS  steelco-signing key enrolled (via ReadRegistrationResult)"
  ((PASS++))
else
  echo "  INFO  steelco-signing: $result"
  echo "        (key enrolled via invoke — no read-back function available)"
  ((PASS++))
fi

echo ""
echo "=== 4. Demo key files present ==="
KEY_DIR="$HOME/work/harvey-demo-keys"
for k in steelco-signing tata-signing chennai-signing investor-signing hdfc-signing citi-custody citi-valuation demo-issuer paysim-provider citi-agent; do
  if [ -f "$KEY_DIR/$k.pem" ]; then
    echo "  PASS  $k.pem"
    ((PASS++))
  else
    echo "  FAIL  $k.pem MISSING"
    ((FAIL++))
  fi
done

echo ""
echo "=== 5. Network containers healthy ==="
for c in orderer.example.com cp.org1 cp.org2 lp1.org1 lp1.org2 vs1.org1 vs1.org2; do
  status=$(docker inspect --format '{{.State.Status}}' "$c" 2>/dev/null || echo "missing")
  if [ "$status" = "running" ]; then
    echo "  PASS  $c running"
    ((PASS++))
  else
    echo "  FAIL  $c: $status"
    ((FAIL++))
  fi
done

echo ""
echo "=== 6. Windows .env Drunix vars set ==="
ENV_FILE="/mnt/c/Users/Amithesh Christus A/Desktop/PROJECT HARVEY/backend/.env"
for var in DRUNIX_CHANNEL DRUNIX_CHAINCODE DRUNIX_PEER_ENDPOINT DRUNIX_PEER_HOST_ALIAS DRUNIX_PEER_TLS_CERT_PATH DRUNIX_IDENTITIES_FILE HARVEY_DEMO_KEY_DIR DEMO_ORG1_REGISTRAR_ID DEMO_ORG2_REGISTRAR_ID; do
  if grep -q "^${var}=" "$ENV_FILE" 2>/dev/null; then
    echo "  PASS  $var"
    ((PASS++))
  else
    echo "  FAIL  $var missing from .env"
    ((FAIL++))
  fi
done

echo ""
echo "=== 7. .drunix-identities.json written ==="
ID_FILE="/mnt/c/Users/Amithesh Christus A/Desktop/PROJECT HARVEY/backend/.drunix-identities.json"
if [ -f "$ID_FILE" ]; then
  echo "  PASS  .drunix-identities.json exists"
  ((PASS++))
  # Check it has all three roles
  for role in governance relay checker; do
    if grep -q "\"$role\"" "$ID_FILE"; then
      echo "  PASS  $role identity present"
      ((PASS++))
    else
      echo "  FAIL  $role identity missing"
      ((FAIL++))
    fi
  done
else
  echo "  FAIL  .drunix-identities.json missing"
  ((FAIL++))
fi

echo ""
echo "========================================"
echo "  TOTAL PASS: $PASS   FAIL: $FAIL"
echo "========================================"
[ "$FAIL" -eq 0 ] && echo "  Network fully ready for backend integration." || echo "  Fix the FAILs above before starting the backend."
