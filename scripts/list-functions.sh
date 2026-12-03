#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/$USER/work/drunix-harvey/build/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export FABRIC_CFG_PATH="$HOME/work/drunix-harvey/drunix-network/config"
export OVERRIDE_ORG="" VERBOSE="false"

NET="$HOME/work/drunix-harvey/drunix-network/test-network"
cd "$NET"
source scripts/envVar.sh
setGlobals 1 0 2>/dev/null

echo "=== Available contracts/functions ==="
peer chaincode query -C harvey -n trusted-asset \
  -c '{"Args":["org.hyperledger.fabric:GetMetadata"]}' 2>&1 | \
  python3 -c "
import sys, json
raw = sys.stdin.read().strip()
try:
    meta = json.loads(raw)
    for contract, info in meta.get('contracts', {}).items():
        print(f'Contract: {contract}')
        for tx in info.get('transactions', []):
            print(f'  - {tx[\"name\"]}')
except Exception as e:
    print('raw:', raw[:2000])
" 2>&1
