# Project Harvey — Trusted Asset & Settlement Rail

**Demo link:** https://www.youtube.com/watch?v=DYvgD1uR044

## About Project Harvey

Project Harvey helps businesses raise money against unpaid invoices and municipalities raise funds through bonds. Both use the same permissioned Drunix network. It gives participating institutions a shared record of each registered claim, who owns its units, and which units are already reserved. Those checks help prevent the same claim from being financed twice or the same units from being sold to two buyers.

For example, SteelCo submits an invoice, Tata acknowledges the amount it owes, and Citi verifies and values the claim. Once SteelCo accepts the valuation, it can offer units to public investors or seek financing from financial institutions. A municipal bond uses the same ownership and settlement rules and can also schedule interest payments. At payout, a snapshot identifies the holders entitled to the money collected.

## Unified architecture

The frontend gives originators, investors, Citi staff and regulators access to their respective workflows. Express coordinates verification, payment and background jobs. PostgreSQL tracks the application's progress, while Drunix records the shared asset and ownership history.

![Harvey unified architecture showing how the application, PostgreSQL, payment services and Drunix ledger work together](./harvey-unified-architecture.png)

## Run Harvey locally

For a fresh live demo, follow steps 1–5 in one Ubuntu/WSL Bash session. Start Docker Desktop with WSL integration enabled. Install Git, Go with toolchain switching, and Node.js 22.16+ with npm in WSL. On macOS, Docker Desktop supplies the Docker engine and Compose. The commands below use Ubuntu utilities.

**Already configured?** Keep the existing channel, database, identities and signing keys. Jump to [Start and verify the application](#5-start-and-verify-the-application).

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

## 3. Deploy the contract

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

## 4. Configure PostgreSQL, Gateway and signing

For a **fresh channel**, create the demo signing keys in a private directory. The backend bootstrap script reads these files, enrolls their public keys and records the key mappings in PostgreSQL. For an existing channel, use the original enrolled keys.

```bash
export HARVEY_DEMO_KEY_DIR="$HOME/work/harvey-demo-keys"
umask 077
mkdir -p "$HARVEY_DEMO_KEY_DIR"
for id in steelco-signing bharat-signing tata-signing chennai-signing investor-signing investor2-signing hdfc-signing citi-custody citi-valuation demo-issuer paysim-provider citi-agent; do
  key="$HARVEY_DEMO_KEY_DIR/$id.pem"
  if [ ! -e "$key" ]; then
    openssl genpkey -algorithm ED25519 -out "$key" || break
  fi
done
```

Run Express from the same WSL checkout so the certificate and key paths resolve. Install Node and npm on WSL. Create a separate local Harvey PostgreSQL database, for example with Docker:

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

Set `DATABASE_URL` in `.env` to the new database, with the password URL-encoded. Set a new `JWT_SECRET` and an explicit `HARVEY_DEMO_PASSWORD` (the team demo uses `Password123`). Set `DRUNIX_CHANNEL=harvey`, `DRUNIX_CHAINCODE=trusted-asset`, `DRUNIX_PEER_ENDPOINT=127.0.0.1:7051`, `DRUNIX_PEER_HOST_ALIAS=peer0.org1.example.com`, `HARVEY_FIXTURE_VERIFIER=true` and `HARVEY_DEMO_SIGNING=true`. Fill the remaining settings from:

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

Copy the printed assignments into `.env` in place of the existing values. Run the following schema setup against the new local demo database. The migrations and Prisma schema sync precede the seed. Keep `.env`, the identity file and private keys local.

```bash
npx prisma migrate deploy
npx prisma db push
npm run db:generate
npm run db:seed
npm run drunix:bootstrap
```

Bootstrap admits the demo trading participants, configures separate Citi custody and valuation signers, activates the payment provider and registers the invoice and municipal bond definitions. Check that bootstrap reports success before placing an order.

### Existing channel with the old municipal bond rules

A fresh channel uses `BOND_DEFINITION_VERSION=1` in `backend/.env`. If version 1 on your channel already uses the older `ISSUANCE` and `AT_REGISTRATION` rules, set `BOND_DEFINITION_VERSION=2` in the environment used by the API, worker and bootstrap. From `backend`, run:

```bash
npm run drunix:activate-bond
```

After activation succeeds, restart Express and any separate worker. Submit and sign a new bond so its statement includes the activated version. This setting selects the municipal bond rules on the channel independently of the chaincode deployment sequence.

## 5. Start and verify the application

Run from the repository root in separate terminals. Express starts the invoice workflow worker when it starts listening. For a dedicated worker process the command is `npm run worker` from `backend`.

```bash
cd backend
npm run dev
```

```bash
cd frontend
npm install --legacy-peer-deps
cp -n .env.example .env
npm run dev
```

Open the local URL printed by Vite. The frontend uses `VITE_USE_MOCK=false` and `VITE_API_BASE_URL=http://localhost:3001`. Use [Swagger](http://localhost:3001/api-docs/) for API testing, the [Drunix debug dashboard](http://localhost:3001/api/debug/drunix) to inspect records, and `npm run db:studio` in `backend` for a [PostgreSQL viewer](http://localhost:5555).

On Windows, `start.bat` is an alternative launcher for a disposable demo database. It installs dependencies, synchronizes and seeds the configured database, then launches the development processes. Its schema sync allows data loss and its fallback can reset the database. Set up the Drunix channel separately and use paths readable by the OS running Express.

## Demo accounts and smoke test

Log in with the password set in `HARVEY_DEMO_PASSWORD` when running `npm run db:seed`.

| Role | Demo login |
|---|---|
| Invoice originators | `steelco@harvey.demo`, `bharat@harvey.demo` |
| Invoice payer | `tata@harvey.demo` |
| Citi operations | `citi@harvey.demo` |
| Bank financier | `hdfc@harvey.demo` |
| Municipal issuer | `chennai@harvey.demo` |
| Public investors | `individual@harvey.demo`, `investor2@harvey.demo` |
| Network admin and regulator | `admin@harvey.demo`, `regulator@harvey.demo` |

The seed creates accounts, role assignments and demo INR balances for the two investors and the two financial institutions. Create fresh assets through the application to exercise the ledger.

1. As SteelCo, upload a unique invoice, review the extraction and submit it for verification. Check registration by asset ID using `QueryContract:ReadAsset`.
2. As Tata, acknowledge the invoice. As Citi, verify it and enter valuation terms. As SteelCo, accept the valuation and open an offering.
3. As a funded investor, buy available units and check the order and holding. For a bond, originate as Chennai, complete Citi valuation and issuer acceptance, then test a purchase and resale between the two investors.
4. For direct API testing, log in with `POST /api/auth/login`, use **Authorize** in Swagger, and supply the idempotency key on operations that require it.

## Troubleshooting and shutdown

- **Gateway connection** — Check `docker info`, `docker ps`, the TLS certificate path and the Gateway identities file. From the test-network shell initialized in step 3, use `peer lifecycle chaincode querycommitted -C harvey -n trusted-asset` to check the deployed definition.
- **Missing signer** — Check that Express and the worker can read the enrolled PEM file under `HARVEY_DEMO_KEY_DIR` and that the matching signing identity exists in PostgreSQL.
- **Database connection** — Compare the host, port, database name and credentials in `DATABASE_URL` with the PostgreSQL container. The WSL example publishes port 55432 on 127.0.0.1.
- **Stop and resume** — Press Ctrl+C in each application terminal. For the database container created above, use `docker stop harvey-postgres` and `docker start harvey-postgres`. Use `./network.sh down` from the test-network directory only for an intentional teardown of the disposable ledger.
