#!/usr/bin/env bash
set -euo pipefail

export PATH="/home/$USER/work/drunix-harvey/build/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export FABRIC_CFG_PATH="$HOME/work/drunix-harvey/drunix-network/config"
export HARVEY_REPO="$HOME/work/Project-Harvey"
export DRUNIX_ROOT="$HOME/work/drunix-harvey"
export HARVEY_DEMO_KEY_DIR="$HOME/work/harvey-demo-keys"

export OVERRIDE_ORG=""
export VERBOSE="false"

NET="$DRUNIX_ROOT/drunix-network/test-network"
cd "$NET"
source scripts/envVar.sh

ORDERER_CA="$DRUNIX_ROOT/drunix-network/test-network/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
PEER0_ORG1_CA="$DRUNIX_ROOT/drunix-network/test-network/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
PEER0_ORG2_CA="$DRUNIX_ROOT/drunix-network/test-network/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"

invoke() {
  local args
  args=$(jq -cn --args '$ARGS.positional | {Args:.}' -- "$@")
  peer chaincode invoke -o localhost:7050 \
    --ordererTLSHostnameOverride orderer.example.com --tls --cafile "$ORDERER_CA" \
    -C harvey -n trusted-asset \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
    --waitForEvent --waitForEventTimeout 60s -c "$args" 2>&1
}

query() {
  setGlobals 1 0 2>/dev/null
  peer chaincode query -C harvey -n trusted-asset -c "{\"Args\":[\"$1\"]}" 2>&1
}

caller() {
  setGlobals "$1" 0 2>/dev/null
  peer chaincode query -C harvey -n trusted-asset \
    -c '{"Args":["IdentityContract:ReadCallerIdentity"]}' 2>&1
}

CMD="${1:-}"
shift || true

case "$CMD" in
  check-governance)
    query "GovernanceContract:ReadGovernanceState"
    ;;
  get-caller-ids)
    echo "ORG1_ID=$(caller 1)"
    echo "ORG2_ID=$(caller 2)"
    ;;
  bootstrap)
    invoke GovernanceContract:BootstrapGovernance
    ;;
  admit-participants)
    org1_id="$1"; org2_id="$2"
    participant() {
      local json
      json=$(jq -cn --arg id "$1" --arg registrar "$2" --arg relay "$org1_id" --argjson fi "$3" \
        '{id:$id,admitted:true,registrarIdentity:$registrar,financialInstitution:$fi}
         + if $registrar == $relay then {} else {additionalRelays:[$relay]} end')
      invoke GovernanceContract:UpsertParticipant "$json"
    }
    participant steelco   "$org1_id" false
    participant tata      "$org1_id" false
    participant chennai   "$org1_id" false
    participant investor  "$org1_id" false
    participant citi      "$org2_id" true
    participant hdfc      "$org2_id" true
    ;;
  enroll-keys)
    org1_id="$1"; org2_id="$2"
    umask 077
    mkdir -p "$HARVEY_DEMO_KEY_DIR"
    enroll() {
      local key="$HARVEY_DEMO_KEY_DIR/$1.pem" pub key_json proof='' message
      [ -f "$key" ] || openssl genpkey -algorithm ED25519 -out "$key"
      pub=$(openssl pkey -in "$key" -pubout -outform DER | tail -c 32 | base64 -w0)
      key_json=$(jq -cn --arg id "$1" --arg owner "$2" --arg pub "$pub" \
        '{id:$id,ownerId:$owner,publicKeyBase64:$pub,revoked:false}')
      if [ "$3" = "IdentityContract:RegisterParticipantSigningKey" ]; then
        message=$(mktemp)
        trap 'rm -f -- "$message"' EXIT
        printf 'harvey.enroll-signer.v1\0%s' "$key_json" > "$message"
        proof=$(openssl pkeyutl -sign -rawin -inkey "$key" -in "$message" | base64 -w0)
      fi
      invoke "$3" "$(jq -cn --argjson key "$key_json" --arg proof "$proof" '{key:$key,proofOfPossession:$proof}')"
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
    invoke GovernanceContract:ActivatePaymentProvider paysim-provider
    ;;
  activate-definitions)
    definition() {
      jq -cn --arg type "$1" --arg namespace "$2" --argjson bond "$3" \
        '{typeCode:$type,version:1,evidenceFormat:"HARVEY_RAIL_STATEMENT_V1",
          claimNamespace:$namespace,issuerKeyId:"demo-issuer",
          workflow:({requirePayerAcknowledgement:($bond|not),custodianOrgId:"citi",
            custodianKeyId:"citi-custody",valuationKeyId:"citi-valuation",
            unitSupplyRule:"AT_FIRST_OFFERING",minUnits:"1",maxUnits:"100000"}
            + if $bond then {requireCouponTerms:true} else {} end)}'
    }
    invoke GovernanceContract:ActivateDefinition "$(definition INVOICE GST_IRN false)"
    invoke GovernanceContract:ActivateDefinition "$(definition MUNICIPAL_BOND SEBI_ISIN true)"
    ;;
  gen-env)
    org1_id="$1"; org2_id="$2"
    orgs="$DRUNIX_ROOT/drunix-network/test-network/organizations/peerOrganizations"
    identity() {
      local org="$1" msp="$2" dir
      dir="$orgs/$org.example.com/users/Admin@$org.example.com/msp"
      jq -cn --arg msp "$msp" \
        --arg cert "$(find "$dir/signcerts" -maxdepth 1 -type f -name '*.pem' -print -quit)" \
        --arg key "$dir/keystore" '{mspId:$msp,certPath:$cert,keyPath:$key}'
    }
    jq -n --argjson one "$(identity org1 Org1MSP)" --argjson two "$(identity org2 Org2MSP)" \
      '{governance:$one,relay:$one,checker:$two}' > "$HARVEY_REPO/backend/.drunix-identities.json"
    echo "Written: $HARVEY_REPO/backend/.drunix-identities.json"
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
      "DEMO_ORG1_REGISTRAR_ID=$org1_id" \
      "DEMO_ORG2_REGISTRAR_ID=$org2_id"
    ;;
  *)
    echo "Usage: $0 check-governance | get-caller-ids | bootstrap | admit-participants <org1_id> <org2_id> | enroll-keys <org1_id> <org2_id> | activate-definitions | gen-env <org1_id> <org2_id>"
    exit 1
    ;;
esac
