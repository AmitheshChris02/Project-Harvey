# Backend handoff: `feature/express_backend_end_to_end`

Read this page first. It says what the backend does today, what has been proven, what has not, and which documents to read next for your role.

## 1. What is built

An Express backend that runs the full asset lifecycle against the Go chaincode in `chaincode/trusted-asset`:

- **Invoice:** PDF upload, field extraction and review, source check against a simulated GST portal, originator signature, ledger registration, payer acknowledgement, custodian check, valuation and acceptance, public offering, purchase with delivery against payment, resale, record-date snapshot, collection from the payer, maker/checker payout, redemption.
- **Municipal bond:** registration with fixed units and a coupon schedule, custodian check, public issue, purchase, coupons, principal, redemption.
- **Platform:** ledger bootstrap (governance, participants, keys, definitions), tracked ledger operations with retry and reconciliation, discrepancy queue, workflow event stream, idempotent writes.

Every ledger write is recorded as an operation. The HTTP call returns an `operationId` straight away; the worker submits the transaction and records the result (`PENDING` → `COMMITTED` or `REJECTED`).

## 2. What is verified, and against what

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run build` | clean |
| Unit tests (`npm test`) | 66 / 66 |
| Integration tests (`npm run test:int`, Postgres + ledger emulator) | 57 / 57 |
| `npm run e2e:invoice`, `npm run e2e:bond` (API, worker and emulator as separate processes) | both complete |
| Chaincode and emulator `go test ./...` | pass |

The **ledger emulator** (`tools/ledger-emulator`) runs the unmodified chaincode package in-process, so contract rules, signatures, canonical JSON bytes and duplicate checks are the real ones. It is not a Fabric network: there are no peers, no endorsement policy, no TLS, and transactions run one at a time.

## 3. What is simulated or untested

| Area | Status |
|---|---|
| Drunix network (`LEDGER_MODE=gateway`, `src/integrations/drunix/gateway.adapter.ts`) | Written and type-checked; **never connected to a peer** |
| Chaincode deployment and `HARVEY_BOOTSTRAP_IDENTITY` on the peers | Not done; owned by the Drunix integrator |
| GST / source verification | Fixture verifier (`integrations/verification/fixture-verifier.adapter.ts`) |
| Bank payments | Simulator (`integrations/payments/simulator.adapter.ts`) |
| User signatures | Demo wallet signs with dev keys (`DEMO_WALLET_ENABLED`); a real wallet would sign the challenge in the browser |
| Frontend | **Not wired to the rail API.** It still calls the older routes, which keep working (section 6) |
| `start.bat` | Emulator start verified; the full script has not been run end to end on a reset database |

## 4. First run

1. Install Node 20+, Docker Desktop and Go 1.23+.
2. Copy `backend/.env.example` to `backend/.env` (section 5 says what to change), and `frontend/.env.example` to `frontend/.env`.
3. **One-time database reset.** A `tasr_dev` database created by `prisma db push` or by another branch will not accept these migrations. Reset it once; this deletes its data:
   ```bash
   cd backend && npx prisma migrate reset
   ```
4. Run `start.bat`, or the manual steps in the root `README.md`. Either way you need three backend processes: API (`npm run dev`), worker (`npm run dev:worker`) and the ledger emulator (`npm run emulator`).
5. Check it works: `cd backend && npm run e2e:invoice`.

Demo logins are in the root `README.md`; all use the password `Password123`.

## 5. What to set in `backend/.env`

Every variable is validated at start-up by `src/config/env.ts`; a bad value stops the process with the variable named. `backend/.env.example` lists all of them with defaults.

**Local development with the emulator.** Only `DATABASE_URL` is required; everything else has a working default.

```env
NODE_ENV=development
PORT=3001
DATABASE_URL="postgresql://postgres:password@127.0.0.1:5432/tasr_dev"   # 127.0.0.1, not localhost, on Windows
LEDGER_MODE=emulator
LEDGER_EMULATOR_URL=http://127.0.0.1:7545
```

An older `.env` copied from the previous example still works. Its `REDIS_URL`, `OIDC_*`, `OBJECT_STORAGE_*`, `DRUNIX_MSP_ID`, `DRUNIX_CERT_PATH`, `DRUNIX_KEY_PATH` and `DRUNIX_EVENT_PEER_ENDPOINT` entries are ignored and can be deleted.

**Integration tests.** Optional; the default is shown. The tests wipe this database on every run, so its name must end in `_test` or they refuse to start.

```env
DATABASE_URL_TEST="postgresql://postgres:password@127.0.0.1:5432/tasr_test"
```

**Drunix (gateway mode).** Change these together:

```env
LEDGER_MODE=gateway
DRUNIX_CHANNEL=mychannel                       # also signed into every payload; must match the channel
DRUNIX_CHAINCODE=trusted-asset
DRUNIX_PEER_ENDPOINT=localhost:7051            # Org1 Lite Peer
DRUNIX_PEER_HOST_ALIAS=peer0.org1.example.com  # TLS server name
DRUNIX_PEER_TLS_CERT_PATH=<path to the peer TLS ca.crt>
DRUNIX_IDENTITIES_FILE=./config/drunix-identities.json
```

`config/drunix-identities.json` is git-ignored and holds the three Fabric identities the backend signs with. `keyPath` may be a keystore directory; paths are relative to the file.

```json
{
  "governance": { "mspId": "Org1MSP", "certPath": "...", "keyPath": "..." },
  "relay":      { "mspId": "Org1MSP", "certPath": "...", "keyPath": "..." },
  "checker":    { "mspId": "Org1MSP", "certPath": "...", "keyPath": "..." }
}
```

`npm run ledger:bootstrap` needs the chaincode to have been deployed with `HARVEY_BOOTSTRAP_IDENTITY` set to the governance identity (`base64url(mspId).base64url(clientId)`). The emulator does this itself. Moving the ledger clock (`POST /api/operations/dev/clock`) is refused in gateway mode, so servicing demos on Drunix need near-term dates.

**Production.** The defaults are development-friendly. Set at least:

```env
NODE_ENV=production
JWT_SECRET=<at least 32 random characters>     # start-up fails if shorter
CORS_ORIGIN=<frontend origin>
DEMO_WALLET_ENABLED=false                      # default false in production
ALLOW_OPEN_ROLE_SIGNUP=false                   # default false in production
LEGACY_ROUTES_ENABLED=false                    # once the frontend uses the rail API
```

## 6. Reading list by role

**Everyone:** this page, then the root `README.md` (running, logins, tests).

**Frontend developer**

| Read | For |
|---|---|
| Swagger at `http://localhost:3001/api-docs` | Request and response shapes the server actually serves. Trust it over the plan where they differ |
| `backend/scripts/e2e-invoice.ts`, `e2e-bond.ts`, `e2e-lib.ts` | The exact call order for each screen flow, as working code |
| Plan §7 (state machines) | Every status a screen has to show: submission, asset, settlement, servicing |
| Plan §8 (HTTP API) and §9 (operations) | Which actor calls which route; why writes finish asynchronously |
| `frontend/README.md` | Frontend setup |

Things the frontend has to handle:

- **Asynchronous writes.** Approvals return `operationId`; poll `GET /api/operations/:operationId` until the status is no longer `PENDING`, or listen on the event stream.
- **Event stream.** `GET /api/workflow-events` is server-sent events and needs the `Authorization: Bearer` header. The browser's built-in `EventSource` cannot send headers, so use a fetch-based client (for example `@microsoft/fetch-event-source`) or polling. Resume with the `Last-Event-ID` header.
- **Idempotency.** Send a fresh `Idempotency-Key` header on every write; reuse it only when retrying the same request.
- **Signing.** Approvals are two steps: create a challenge (`POST .../challenges`), then approve with `{ challengeId, useDemoWallet: true }` in development.
- **Money and units** are strings of integers (paise and units), never floats.
- **Legacy routes.** The old `/api/assets`, `/api/invoices`, `/api/bonds`, `/api/marketplace` and `/api/settlements` write routes still work for assets that are not on the ledger. For a ledger asset they return `409 LEGACY_ROUTE_DISABLED_FOR_LEDGER_ASSET`; switch that screen to the rail route.

Rail route map (all under `/api`):

| Area | Routes |
|---|---|
| Intake | `POST /invoices/submissions` (multipart PDF), `POST /bonds/submissions` (PDF + `fields`), `GET /submissions/:id`, `PATCH /submissions/:id/draft`, `POST /submissions/:id/submit`, `POST /submissions/:id/challenges`, `POST /submissions/:id/attest`, `POST /submissions/:id/withdraw` |
| Asset actions | `GET /assets/:assetId/ledger`, `GET /assets/:assetId/offering-preview`, `POST /assets/:assetId/challenges`, then approve via `POST /assets/:assetId/{attestations, valuations, valuation-decisions, offerings, resale-listings}`, `POST /offerings/:offeringId/close` |
| Market | `GET /offerings`, `GET /offerings/:offeringId`, `POST /offerings/:offeringId/purchases`, `POST /purchases/:purchaseId/confirm`, `GET /purchases/:purchaseId`, quotes (`POST /offerings/:offeringId/quotes`, `/quotes/:purchaseId/{challenges, decision, confirm}`), `GET /settlements/:settlementId`, cancel (`/settlements/:settlementId/{cancel-challenges, cancel}`), `GET /holdings` |
| Servicing | `GET /assets/:assetId/servicing`, `POST /operations/collections`, `POST /operations/payouts/:assetId/:paymentId/{prepare, approve, retry}`, `POST /operations/servicing/tick`, `POST /operations/dev/clock` (emulator only) |
| Platform | `GET /operations/:operationId`, `GET /governance/ledger/status`, `POST /governance/ledger/{bootstrap, claim-aliases, keys/:keyId/revoke}`, `GET /operations/ledger-operations`, `POST /operations/ledger-operations/:operationId/reconcile`, `GET /operations/discrepancies`, `POST /operations/discrepancies/:id/resolve`, `GET /workflow-events`, `POST /wallet/sign` |

**Drunix integrator**

| Read | For |
|---|---|
| Section 5 above | Gateway settings and the identities file |
| Plan §3 (ledger contract reference) | Contract names, function catalog, signature domains, bootstrap data |
| Plan §11 (configuration) and §15 (risks) | Includes the open question of setting `HARVEY_BOOTSTRAP_IDENTITY` on the peers (likely via `deployCCAAS`) and the AND(Org1, Org2) endorsement check |
| `backend/docs/Chaincode Build Plan and Architecture Corrections (Drunix facts applied).md` | Verified network facts: ports, MSP IDs, image tags, bring-up commands |
| `Drunix_network plan.md` (repo root) | Topology and the business mapping of each org |
| `src/integrations/drunix/gateway.adapter.ts`, `identities.ts` | The code that will make the first real connection |

Suggested first check on a running network: `LEDGER_MODE=gateway`, then `npm run ledger:bootstrap`, then `npm run e2e:invoice` up to the purchase step (the servicing part needs the clock).

**Backend developer**

| Read | For |
|---|---|
| `backend/docs/express_backend_end_to_end_plan.md` | The full design: decisions (§2), architecture (§4), file tree (§5), data model (§6), state machines (§7), API (§8), workers (§9), tests (§14). Section 0 and the progress log record how and when each phase was built |
| `src/container.ts`, `src/services/registry.ts` | How adapters and services are wired |
| `src/__tests__/integration/` | Behaviour and edge cases, as tests |

## 7. Code layout in one minute

```
backend/src/
  config/        env.ts (validated settings), ledger-catalog.ts, permissions, swagger
  domain/        pure rules: submission states, schedules, offerings, claims
  services/      intake, asset actions, purchases/settlement, servicing, projections, ledger operations
  ports/         interfaces for ledger, intake, payments
  integrations/  drunix (emulator + gateway adapters), documents, verification, wallet, payments
  routes/        rail routes (mounted before the legacy routers)
  workers/       outbox runner and scheduler (npm run dev:worker)
  lib/           canonical JSON, crypto, money, http helpers, pdf
tools/ledger-emulator/   Go HTTP server running the real chaincode
backend/scripts/         dev keys, ledger bootstrap, end-to-end journeys
```
