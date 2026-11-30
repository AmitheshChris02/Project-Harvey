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

# Helper: invoke without waitForEvent (avoids the event listener timeout)
invoke_nowait() {
  setGlobals 1 0 2>/dev/null
  local args
  args=$(jq -cn --args '$ARGS.positional | {Args:.}' -- "$@")
  peer chaincode invoke -o localhost:7050 \
    --ordererTLSHostnameOverride orderer.example.com --tls --cafile "$ORDERER_CA" \
    -C harvey -n trusted-asset \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
    -c "$args" 2>&1
  sleep 3  # give the block time to commit
}

query1() {
  setGlobals 1 0 2>/dev/null
  peer chaincode query -C harvey -n trusted-asset -c "{\"Args\":[\"$1\"]}" 2>&1
}

CMD="${1:-all}"
ORG1_ID="${2:-}"
ORG2_ID="${3:-}"

case "$CMD" in
  bootstrap)
    echo "=== BootstrapGovernance ==="
    invoke_nowait GovernanceContract:BootstrapGovernance
    ;;

  admit)
    echo "=== Admitting participants ==="
    participant() {
      local json
      json=$(jq -cn --arg id "$1" --arg registrar "$2" --arg relay "$ORG1_ID" --argjson fi "$3" \
        '{id:$id,admitted:true,registrarIdentity:$registrar,financialInstitution:$fi}
         + if $registrar == $relay then {} else {additionalRelays:[$relay]} end')
      echo "  Admitting $1..."
      invoke_nowait GovernanceContract:UpsertParticipant "$json"
    }
    participant steelco  "$ORG1_ID" false
    participant tata     "$ORG1_ID" false
    participant chennai  "$ORG1_ID" false
    participant investor "$ORG1_ID" false
    participant citi     "$ORG2_ID" true
    participant hdfc     "$ORG2_ID" true
    ;;

  enroll)
    HARVEY_DEMO_KEY_DIR="$HOME/work/harvey-demo-keys"
    umask 077
    mkdir -p "$HARVEY_DEMO_KEY_DIR"

    enroll() {
      local name="$1" owner="$2" contract_fn="$3"
      local key="$HARVEY_DEMO_KEY_DIR/$name.pem" pub key_json proof="" message
      echo "  Enrolling $name..."
      [ -f "$key" ] || openssl genpkey -algorithm ED25519 -out "$key"
      pub=$(openssl pkey -in "$key" -pubout -outform DER | tail -c 32 | base64 -w0)
      key_json=$(jq -cn --arg id "$name" --arg owner "$owner" --arg pub "$pub" \
        '{id:$id,ownerId:$owner,publicKeyBase64:$pub,revoked:false}')
      if [ "$contract_fn" = "IdentityContract:RegisterParticipantSigningKey" ]; then
        message=$(mktemp)
        printf 'harvey.enroll-signer.v1\0%s' "$key_json" > "$message"
        proof=$(openssl pkeyutl -sign -rawin -inkey "$key" -in "$message" | base64 -w0)
        rm -f "$message"
      fi
      invoke_nowait "$contract_fn" \
        "$(jq -cn --argjson key "$key_json" --arg proof "$proof" '{key:$key,proofOfPossession:$proof}')"
    }

    signer="IdentityContract:RegisterParticipantSigningKey"
    enroll steelco-signing   steelco   "$signer"
    enroll tata-signing      tata      "$signer"
    enroll chennai-signing   chennai   "$signer"
    enroll investor-signing  investor  "$signer"
    enroll hdfc-signing      hdfc      "$signer"
    enroll citi-custody      citi      "$signer"
    enroll citi-valuation    citi      "$signer"
    enroll demo-issuer       demo-verifier GovernanceContract:RegisterIssuerKey
    enroll paysim-provider   paysim    GovernanceContract:RegisterPaymentAttestor
    enroll citi-agent        citi      GovernanceContract:RegisterPaymentAttestor
    echo "  Activating paysim-provider..."
    invoke_nowait GovernanceContract:ActivatePaymentProvider paysim-provider
    ;;

  definitions)
    echo "=== Activating asset definitions ==="
    definition() {
      jq -cn --arg type "$1" --arg namespace "$2" --argjson bond "$3" \
        '{typeCode:$type,version:1,evidenceFormat:"HARVEY_RAIL_STATEMENT_V1",
          claimNamespace:$namespace,issuerKeyId:"demo-issuer",
          workflow:({requirePayerAcknowledgement:($bond|not),custodianOrgId:"citi",
            custodianKeyId:"citi-custody",valuationKeyId:"citi-valuation",
            unitSupplyRule:"AT_FIRST_OFFERING",minUnits:"1",maxUnits:"100000"}
            + if $bond then {requireCouponTerms:true} else {} end)}'
    }
    echo "  Activating INVOICE definition..."
    invoke_nowait GovernanceContract:ActivateDefinition "$(definition INVOICE GST_IRN false)"
    echo "  Activating MUNICIPAL_BOND definition..."
    invoke_nowait GovernanceContract:ActivateDefinition "$(definition MUNICIPAL_BOND SEBI_ISIN true)"
    ;;

  gen-env)
    HARVEY_DEMO_KEY_DIR="$HOME/work/harvey-demo-keys"
    HARVEY_REPO="$HOME/work/Project-Harvey"
    orgs="$NET/organizations/peerOrganizations"

    identity() {
      local org="$1" msp="$2" dir
      dir="$orgs/$org.example.com/users/Admin@$org.example.com/msp"
      jq -cn --arg msp "$msp" \
        --arg cert "$(find "$dir/signcerts" -maxdepth 1 -type f -name '*.pem' -print -quit)" \
        --arg key "$dir/keystore" '{mspId:$msp,certPath:$cert,keyPath:$key}'
    }

    # Write to Windows project path via /mnt/c
    WIN_BACKEND="/mnt/c/Users/amithesh02/Desktop/PROJECT HARVEY/backend"
    # Try WSL username variant
    WIN_USER=$(cmd.exe /c echo %USERNAME% 2>/dev/null | tr -d '\r' || echo '')
    WIN_BACKEND="/mnt/c/Users/$WIN_USER/Desktop/PROJECT HARVEY/backend"
    # Fallback: use the known path
    if [ ! -d "$WIN_BACKEND" ]; then
      WIN_BACKEND="/mnt/c/Users/Amithesh Christus A/Desktop/PROJECT HARVEY/backend"
    fi

    jq -n \
      --argjson one "$(identity org1 Org1MSP)" \
      --argjson two "$(identity org2 Org2MSP)" \
      '{governance:$one,relay:$one,checker:$two}' \
      > "$WIN_BACKEND/.drunix-identities.json"

    echo "Written: $WIN_BACKEND/.drunix-identities.json"
    echo ""
    echo "# Add these to backend/.env:"
    printf '%s\n' \
      "DRUNIX_CHANNEL=harvey" \
      "DRUNIX_CHAINCODE=trusted-asset" \
      "DRUNIX_PEER_ENDPOINT=127.0.0.1:7051" \
      "DRUNIX_PEER_HOST_ALIAS=peer0.org1.example.com" \
      "DRUNIX_PEER_TLS_CERT_PATH=$orgs/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt" \
      "DRUNIX_IDENTITIES_FILE=$HARVEY_REPO/backend/.drunix-identities.json" \
      "HARVEY_DEMO_KEY_DIR=$HARVEY_DEMO_KEY_DIR" \
      "HARVEY_FIXTURE_VERIFIER=true" \
      "HARVEY_DEMO_SIGNING=true" \
      "DEMO_ORG1_REGISTRAR_ID=$ORG1_ID" \
      "DEMO_ORG2_REGISTRAR_ID=$ORG2_ID"
    ;;

  all)
    echo "Run steps individually: bootstrap | admit <org1> <org2> | enroll <org1> <org2> | definitions | gen-env <org1> <org2>"
    ;;
esac
