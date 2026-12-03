#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/$USER/work/drunix-harvey/build/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export FABRIC_CFG_PATH="$HOME/work/drunix-harvey/drunix-network/config"
export OVERRIDE_ORG="" VERBOSE="false"

NET="$HOME/work/drunix-harvey/drunix-network/test-network"
cd "$NET"
source scripts/envVar.sh
setGlobals 1 0 2>/dev/null

echo "=== Chaincode version ==="
peer lifecycle chaincode querycommitted -C harvey -n trusted-asset 2>&1 | grep -E "Version|Sequence"

echo ""
echo "=== steelco participant (raw) ==="
peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["GovernanceContract:ReadParticipant","steelco"]}' 2>&1

echo ""
echo "=== INVOICE definition (raw) ==="
peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["GovernanceContract:ReadDefinition","INVOICE"]}' 2>&1

echo ""
echo "=== steelco-signing key (raw) ==="
peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["IdentityContract:ReadSigningKey","steelco-signing"]}' 2>&1
