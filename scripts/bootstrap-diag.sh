#!/usr/bin/env bash
set -euo pipefail

export PATH="/home/$USER/work/drunix-harvey/build/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export FABRIC_CFG_PATH="$HOME/work/drunix-harvey/drunix-network/config"
export OVERRIDE_ORG="" VERBOSE="false"

NET="$HOME/work/drunix-harvey/drunix-network/test-network"
ORDERER_CA="$NET/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
PEER0_ORG1_CA="$NET/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
PEER0_ORG2_CA="$NET/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"

cd "$NET"
source scripts/envVar.sh
setGlobals 1 0 2>/dev/null

echo "=== MSP path ==="
echo "$CORE_PEER_MSPCONFIGPATH"
echo "=== Signcerts ==="
ls "$CORE_PEER_MSPCONFIGPATH/signcerts/"

echo "=== Caller identity via query ==="
peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["IdentityContract:ReadCallerIdentity"]}' 2>&1

echo "=== Bootstrap invoke ==="
peer chaincode invoke -o localhost:7050 \
  --ordererTLSHostnameOverride orderer.example.com --tls --cafile "$ORDERER_CA" \
  -C harvey -n trusted-asset \
  --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
  --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
  --waitForEvent --waitForEventTimeout 60s \
  -c '{"Args":["GovernanceContract:BootstrapGovernance"]}' 2>&1
