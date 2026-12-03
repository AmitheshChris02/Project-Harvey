# Harvey on Drunix from scratch

This runbook uses Ubuntu on WSL, Docker Desktop with WSL integration enabled, and a fresh two-organization Drunix test network. Run all shell blocks in the same WSL terminal. Use the team branch or commit containing the coupon-enabled Go contract and the matching Express backend.

## 1. Clone and build

```bash
sudo apt-get update
sudo apt-get install -y git make jq openssl build-essential
docker info
docker compose version
go version

mkdir -p ~/work
cd ~/work
git clone --recurse-submodules https://github.com/AmitheshChris02/Project-Harvey.git
cd Project-Harvey
git switch feature/backend_chaincode_express_integration
git submodule update --init --recursive

export HARVEY_REPO="$PWD"
export DRUNIX_ROOT="$HARVEY_REPO/drunix"
export GOTOOLCHAIN=go1.26.1
cd "$DRUNIX_ROOT"
go version
make native
```

The Drunix checkout used for this setup specifies Go 1.26.1. Install a Go distribution with toolchain switching if `go` is missing, and check the pinned submodule's `go.mod` if the team updates it. Confirm that `build/bin/peer` exists after the build.

## 2. Prepare images and create the channel

```bash
cd "$DRUNIX_ROOT"
for component in orderer peer vscc ccenv baseos; do
  docker image inspect "npcioss/drunix-$component:1.0.0" >/dev/null 2>&1 ||
    docker pull "npcioss/drunix-$component:1.0.0" || break
done
docker images --format '{{.Repository}}:{{.Tag}}' | grep drunix
```

If any release image is unavailable, build with `make docker` from the Drunix root and inspect `docker images`. Tag the locally built image for each component with its corresponding Compose name, for example `docker tag npcioss/drunix-peer:<built-tag> npcioss/drunix-peer:1.0.0` after replacing the placeholder. The chaincode runtime also looks up the two-digit image tags. Create them before installing chaincode.

```bash
docker tag npcioss/drunix-ccenv:1.0.0 npcioss/drunix-ccenv:1.0
docker tag npcioss/drunix-baseos:1.0.0 npcioss/drunix-baseos:1.0

cd "$DRUNIX_ROOT/drunix-network/test-network"
export PATH="$DRUNIX_ROOT/build/bin:$PATH"
export FABRIC_CFG_PATH="$DRUNIX_ROOT/drunix-network/config"
./network.sh up createChannel -c harvey
docker ps --format '{{.Names}}'
```

Check for the orderer, both organizations' peers, validation services and the world-state database containers. If the chaincode installer reports a missing `npcioss/drunix-ccenv:1.0`, check the local image tag before retrying. Keep the same network and channel throughout the runbook.

## 3. Deploy and bootstrap governance

The chaincode requires the exact governance caller identity at bootstrap. Use a first deployment to read that ID, then package a temporary source copy with the ID pinned. This avoids changing tracked source or relying on Docker passing a host environment variable into chaincode containers.

```bash
./network.sh deployCC -c harvey -ccn trusted-asset \
  -ccp "$HARVEY_REPO/chaincode/trusted-asset" -ccl go -ccv 1.0 -ccs 1

source scripts/envVar.sh
caller() {
  setGlobals "$1" 0 >&2
  peer chaincode query -C harvey -n trusted-asset \
    -c '{"Args":["IdentityContract:ReadCallerIdentity"]}'
}
org1_id=$(caller 1)
org2_id=$(caller 2)
[[ "$org1_id" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]] &&
[[ "$org2_id" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]] &&
[[ "$org1_id" != "$org2_id" ]]
```

Continue only if both identity queries succeeded and the validation above passed.

```bash
deploy_src=$(mktemp -d "$HOME/work/harvey-deploy.XXXXXX")
cp -a "$HARVEY_REPO/chaincode/trusted-asset/." "$deploy_src/"
sed -i '/^[[:space:]]*"os"$/d' "$deploy_src/main.go"
sed -i "s|os.Getenv(\"HARVEY_BOOTSTRAP_IDENTITY\")|\"$org1_id\"|" "$deploy_src/main.go"
./network.sh deployCC -c harvey -ccn trusted-asset \
  -ccp "$deploy_src" -ccl go -ccv 1.3 -ccs 2

setGlobals 1 0
peer lifecycle chaincode querycommitted -C harvey -n trusted-asset
```

On this fresh network the result should show version `1.3`, sequence `2`. The sequence increases from the channel's own committed definition, so it can differ from another developer's network.

```bash
invoke() {
  local args
  args=$(jq -cn --args '$ARGS.positional | {Args:.}' -- "$@") || return
  peer chaincode invoke -o localhost:7050 \
    --ordererTLSHostnameOverride orderer.example.com --tls --cafile "$ORDERER_CA" \
    -C harvey -n trusted-asset \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
    --waitForEvent --waitForEventTimeout 60s -c "$args"
}
invoke GovernanceContract:BootstrapGovernance
```

Wait for a valid commit before the next block. If the event waiter times out, verify commit using the transaction ID and the committing peers before repeating a write.

## 4. Admit participants and enroll signing keys

Express uses Org1 as the transaction relay and Org2 as Citi's independent payout checker. Citi and HDFC also authorize the Express relay. Each action uses its participant's own signing key for business consent.

```bash
export HARVEY_DEMO_KEY_DIR="$HOME/work/harvey-demo-keys"
umask 077
mkdir -p "$HARVEY_DEMO_KEY_DIR"
participant() {
  local json
  json=$(jq -cn --arg id "$1" --arg registrar "$2" --arg relay "$org1_id" --argjson fi "$3" '
    {id:$id,admitted:true,registrarIdentity:$registrar,financialInstitution:$fi}
    + if $registrar == $relay then {} else {additionalRelays:[$relay]} end')
  invoke GovernanceContract:UpsertParticipant "$json"
}

participant steelco "$org1_id" false &&
participant tata "$org1_id" false &&
participant chennai "$org1_id" false &&
participant investor "$org1_id" false &&
participant citi "$org2_id" true &&
participant hdfc "$org2_id" true
```

```bash
enroll() (
  set -eo pipefail
  local key="$HARVEY_DEMO_KEY_DIR/$1.pem" pub key_json proof='' message
  [ -f "$key" ] || openssl genpkey -algorithm ED25519 -out "$key"
  pub=$(openssl pkey -in "$key" -pubout -outform DER | tail -c 32 | base64 -w0)
  key_json=$(jq -cn --arg id "$1" --arg owner "$2" --arg pub "$pub" \
    '{id:$id,ownerId:$owner,publicKeyBase64:$pub,revoked:false}')
  if [ "$3" = IdentityContract:RegisterParticipantSigningKey ]; then
    message=$(mktemp)
    trap 'rm -f -- "$message"' EXIT
    printf 'harvey.enroll-signer.v1\0%s' "$key_json" > "$message"
    proof=$(openssl pkeyutl -sign -rawin -inkey "$key" -in "$message" | base64 -w0)
  fi
  invoke "$3" "$(jq -cn --argjson key "$key_json" --arg proof "$proof" '{key:$key,proofOfPossession:$proof}')"
)
signer=IdentityContract:RegisterParticipantSigningKey
enroll steelco-signing steelco "$signer" &&
enroll tata-signing tata "$signer" &&
enroll chennai-signing chennai "$signer" &&
enroll investor-signing investor "$signer" &&
enroll hdfc-signing hdfc "$signer" &&
enroll citi-custody citi "$signer" &&
enroll citi-valuation citi "$signer" &&
enroll demo-issuer demo-verifier GovernanceContract:RegisterIssuerKey &&
enroll paysim-provider paysim GovernanceContract:RegisterPaymentAttestor &&
enroll citi-agent citi GovernanceContract:RegisterPaymentAttestor &&
invoke GovernanceContract:ActivatePaymentProvider paysim-provider
```

```bash
definition() {
  jq -cn --arg type "$1" --arg namespace "$2" --argjson bond "$3" '
    {typeCode:$type,version:1,evidenceFormat:"HARVEY_RAIL_STATEMENT_V1",
    claimNamespace:$namespace,issuerKeyId:"demo-issuer",
    workflow:({requirePayerAcknowledgement:($bond|not),custodianOrgId:"citi",
      custodianKeyId:"citi-custody",valuationKeyId:"citi-valuation",
      unitSupplyRule:"AT_FIRST_OFFERING",minUnits:"1",maxUnits:"100000"}
      + if $bond then {requireCouponTerms:true} else {} end)}'
}
invoke GovernanceContract:ActivateDefinition "$(definition INVOICE GST_IRN false)" &&
invoke GovernanceContract:ActivateDefinition "$(definition MUNICIPAL_BOND SEBI_ISIN true)"
```

## 5. Connect Express

Run the API and worker from the WSL checkout to use Linux paths throughout. Install Node and npm on WSL. Create a separate local Harvey PostgreSQL database, for example with Docker:

```bash
read -r -s -p 'Password for the local Harvey database: ' pg_password
echo
docker run -d --name harvey-postgres -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=harvey -e POSTGRES_DB=harvey_dev -e POSTGRES_PASSWORD="$pg_password" postgres:16
unset pg_password

cd "$HARVEY_REPO/backend"
npm ci
cp -n .env.example .env
```

Set `DATABASE_URL` in `.env` to the new database, with the password URL-encoded. Set a new `JWT_SECRET` and a `HARVEY_DEMO_PASSWORD` of at least 12 characters. Set `DRUNIX_CHANNEL=harvey`, `DRUNIX_CHAINCODE=trusted-asset`, `DRUNIX_PEER_ENDPOINT=127.0.0.1:7051`, `DRUNIX_PEER_HOST_ALIAS=peer0.org1.example.com`, `HARVEY_FIXTURE_VERIFIER=true` and `HARVEY_DEMO_SIGNING=true`. Fill the remaining settings from:

```bash
orgs="$DRUNIX_ROOT/drunix-network/test-network/organizations/peerOrganizations"
identity() {
  local org="$1" msp="$2" dir
  dir="$orgs/$org.example.com/users/Admin@$org.example.com/msp"
  jq -cn --arg msp "$msp" \
    --arg cert "$(find "$dir/signcerts" -maxdepth 1 -type f -name '*.pem' -print -quit)" \
    --arg key "$dir/keystore" '{mspId:$msp,certPath:$cert,keyPath:$key}'
}
jq -n --argjson one "$(identity org1 Org1MSP)" --argjson two "$(identity org2 Org2MSP)" \
  '{governance:$one,relay:$one,checker:$two}' > .drunix-identities.json

printf '%s\n' \
  "DRUNIX_IDENTITIES_FILE=$PWD/.drunix-identities.json" \
  "DRUNIX_PEER_TLS_CERT_PATH=$orgs/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt" \
  "HARVEY_DEMO_KEY_DIR=$HARVEY_DEMO_KEY_DIR" \
  "DEMO_ORG1_REGISTRAR_ID=$org1_id" \
  "DEMO_ORG2_REGISTRAR_ID=$org2_id"
```

Copy the printed assignments into `.env` in place of the existing values. Keep `.env`, the identity file and private keys local.

```bash
npx prisma migrate deploy
npm run db:generate
npm run db:seed
npm run dev
```

In another WSL terminal run `cd ~/work/Project-Harvey/backend && npm run worker`. Open [Swagger](http://localhost:3001/api-docs/). The seed provisions the demo investor's INR balance. Configure funding for any extra simulated payer or financier before testing a debit. The fresh seed's user list may not include a municipal issuer login. Check `prisma/seed.ts` and ensure the issuer account maps to the admitted `chennai` participant before bond submission. A PostgreSQL seed and a Drunix enrollment are separate steps.

Smoke test with the newly created demo accounts. Register a unique invoice, confirm the registered asset with `QueryContract:ReadAsset`, and verify a public purchase as the funded buyer. Use separate Citi maker and checker identities for servicing.
