#!/usr/bin/env bash

echo "=== All files in /tmp/drunix-sharding ==="
docker exec orderer.example.com find /tmp/drunix-sharding -type f 2>/dev/null | sort | head -40

echo ""
echo "=== All files in /var/hyperledger/production ==="
docker exec orderer.example.com find /var/hyperledger/production -type f 2>/dev/null | sort | head -40

echo ""
echo "=== Orderer env vars related to storage ==="
docker exec orderer.example.com env | sort | grep -iE 'ORDERER|FILELEDGER|LEDGER|BLOCKS|KV|STORE|DATA'

echo ""
echo "=== Full orderer logs since rejoin ==="
docker logs orderer.example.com --since "2026-11-30T15:05:45" 2>&1 | grep -v "ProcessMessage\|grpc\|streaming\|Broadcast\|Deliver\|peer_address"
