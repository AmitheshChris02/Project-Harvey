#!/usr/bin/env bash
set -e

export PATH=~/work/drunix-harvey/build/bin:$PATH
NET=~/work/drunix-harvey/drunix-network/test-network
CA="$NET/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
CERT="$NET/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/tls/server.crt"
KEY="$NET/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/tls/server.key"
GENESIS="$NET/channel-artifacts/harvey.block"

echo "=== Step 1: osnadmin remove channel harvey ==="
osnadmin channel remove \
  --channelID harvey \
  -o localhost:7053 \
  --ca-file "$CA" \
  --client-cert "$CERT" \
  --client-key "$KEY"
echo "Remove status: $?"

echo ""
echo "=== Step 2: Stop orderer container ==="
docker stop orderer.example.com
echo "Orderer stopped"

echo ""
echo "=== Step 3: Wipe ALL ephemeral data ==="
docker run --rm \
  --volumes-from orderer.example.com \
  busybox sh -c \
  "rm -rf /tmp/drunix-sharding && echo 'Wiped /tmp/drunix-sharding'"

echo ""
echo "=== Step 4: Start orderer ==="
docker start orderer.example.com
sleep 5
echo "Orderer started"

echo ""
echo "=== Step 5: Re-join with genesis block ==="
osnadmin channel join \
  --channelID harvey \
  --config-block "$GENESIS" \
  -o localhost:7053 \
  --ca-file "$CA" \
  --client-cert "$CERT" \
  --client-key "$KEY"
echo "Join status: $?"

echo ""
echo "=== Step 6: Wait 15s for leader election ==="
sleep 15

echo ""
echo "=== Step 7: Check metrics ==="
curl -s http://localhost:9443/metrics | grep -E 'is_leader|active_nodes'

echo ""
echo "=== Step 8: Orderer logs ==="
docker logs orderer.example.com --tail 30 2>&1 | grep -v "ProcessMessage\|grpc\|streaming"
