# Project Harvey (TASR) – Architecture Discovery
Branch: `origin/feature/municipal-bonds-and-governance` @ `a6e51d3c` (read from a git snapshot; working tree untouched). Tags: [Verified] / [Inferred] / [Unknown].

## 1. Executive summary
- Monorepo for a tokenised-asset rail: tokenises GST invoices and municipal bonds, lists them on a marketplace, settles purchases delivery-vs-payment, and services coupon/maturity payments. [Verified]
- Three deployables: React/Vite SPA, Express/TypeScript API with an in-process (or standalone) outbox worker, and Go Hyperledger Fabric chaincode `trusted-asset` on the "Drunix" network (plus a Go HTTP emulator for dev). `app.ts`, `server.ts`, `chaincode/.../main.go`
- PostgreSQL (Prisma) holds users/RBAC, workflow state, outbox, and a projection of ledger state; Fabric is the system of record for asset/holding state [Inferred].
- All async work uses a Postgres outbox + polling worker; no Redis/MQ is used despite deps/env. Ledger writes are tracked as BusinessTransaction/LedgerTransaction attempts with UNKNOWN-outcome reconciliation.
- Branch additions: municipal bond issuance (`/api/bonds/submissions`, BOND type, coupon valuation/schedule, servicing) and Governance/regulator read views (`/api/governance/*`).
- Bank, verifier, KYC and payments are simulators/fixtures; no Docker/CI/IaC in repo; drunix submodule content absent.

## 2. Repository map
### Directory map

| Dir | Purpose |
|---|---|
| `backend/` | Express+TS API, Prisma/Postgres, BullMQ-dep'd (but see note), outbox worker, Fabric Gateway client (`backend/package.json`, `backend/src/server.ts:1-12`) |
| `frontend/` | React 18 + Vite + Tailwind + TanStack Query SPA (`frontend/package.json`) |
| `chaincode/trusted-asset/` | Go Hyperledger Fabric chaincode ("trusted-asset"; contracts: Asset, Governance, Offering, Settlement, Servicing, Identity...) (`chaincode/trusted-asset/main.go`, `contract/*.go`) |
| `tools/ledger-emulator/` | Go HTTP ledger emulator for dev (`LEDGER_MODE=emulator`, default URL http://127.0.0.1:7545) (`backend/src/integrations/drunix/gateway.ts:17-19`) |
| `drunix/` | git submodule https://github.com/npci/drunix.git (Fabric network) – content NOT in repo (`.gitmodules:1-3`) [Verified]; contents [Unknown] |
| `scripts/` | shell/node helpers: chain-setup.sh, harvey-chain.sh, smoke-test.sh, open-browser.js, etc. |
| `backend/prisma/` | schema.prisma (≈40 models), 8 migrations, seed.ts, seed-demo.ts |
| `backend/docs/` | design docs + PlantUML (docs, not runtime) |
| root `*.md`, `*.png` | plans/overview docs and architecture images (not analysed in detail) |

## Stack [Verified]
- Backend: Node/TS, Express 4, Prisma 5 + `pg`, `jose` (JWT), zod, helmet, cors, morgan, express-rate-limit (dep only – see Phase 5), `@hyperledger/fabric-gateway` 1.13 + `@grpc/grpc-js`, `ioredis`+`bullmq` (declared deps; usage not found yet – see Unknown), busboy, pdf-parse (`backend/package.json`). Scripts: dev=`tsx watch src/server.ts`, worker, test (jest), test:integration.
- Frontend: React, react-router-dom 6, @tanstack/react-query, react-hook-form, zod, recharts, vite 5, vitest.
- Chaincode: Go (`chaincode/trusted-asset/go.mod`).
- Runtime versions (node/go): [Unknown] pinned? not checked in package.json engines.
- Root `package.json:4-6`: `npm run dev` runs backend, worker, frontend, prisma studio, browser concurrently.


Stack, infra and entry points: see `findings/phase-1-scoping.md` (React 18/Vite/Tailwind; Node/TS Express 4/Prisma 5; Go chaincode; no Docker/CI; entry points `server.ts:4-12`, `workers/main.ts:56-63`, `main.tsx`, `main.go`).

## 3. Component inventory
All paths under repo root of branch snapshot. Boundary: EXT = externally facing (HTTP), INT = internal.

### Frontend (`frontend/`) [Verified]
| Component | Location | Responsibility | Depends on | Boundary |
|---|---|---|---|---|
| App router / guards | `frontend/src/app/router.tsx:33-65`, `components/routing/ProtectedRoute.tsx` | Routes: landing, login/signup, dashboard, marketplace, portfolio, transactions, invoices (originator), bonds (originator), governance/admin (governance roles) | AuthContext | EXT (browser) |
| AuthContext | `frontend/src/contexts/AuthContext.tsx:53,89,113` | Login/register via `/api/auth/*`; persists session in localStorage (`tasr-token`/`tasr-user`) | backend | EXT |
| api-client | `frontend/src/services/api-client.ts:18-28,268-270` | fetch wrapper, base `VITE_API_BASE_URL` (default http://localhost:3001), adds `Authorization: Bearer`; mock switch `VITE_USE_MOCK` (:7) | backend | EXT |
| Feature modules | `frontend/src/features/{invoice,bond,marketplace,purchase,offers,portfolio,validation,governance,profile,notifications,transactions,dashboard}` | UI wizards/pages | api-client | EXT |
| usePolling | `frontend/src/hooks/usePolling.ts` | client polling [Inferred: used for status refresh] | api-client | INT |

### Backend API (`backend/src/`) [Verified unless tagged]
| Component | Location | Responsibility | Depends on |
|---|---|---|---|
| App bootstrap | `app.ts:23-51`, `server.ts:4-12` | helmet, cors (localhost:5173/5174 + `CORS_ORIGIN`), morgan, json, routes, error handler, Swagger | routes |
| Auth middleware | `middleware/authentication.ts:6-19` | HS256 JWT verify (jose) from `Bearer` header; user = payload | `JWT_SECRET` |
| Authorization | `middleware/authorization.ts:5-19`, `config/permissions.ts:3-54` | any-of permission check from role map + token `permissions` | — |
| Error handler | `middleware/error-handler.ts` | Zod→400, domain errors, Prisma P2002 idempotency replay via `Idempotency-Key`, else 500 | prisma |
| Routes (13 files) | `routes/*.ts` | HTTP handlers (some inline business logic: bonds, payer, post-valuation, citi-*) | services, prisma |
| Controllers | `controllers/{auth,governance,operations,submission,transaction}.controller.ts` | Auth/register; governance & ops read models from Postgres; invoice upload (busboy, 10 MiB) | prisma, services |
| submission.service | `services/submission.service.ts:48-128` | PDF upload, dedupe by sha256, draft edit; enqueue EXTRACT_INVOICE | storage, prisma |
| registration.service | `services/registration.service.ts:19-125` | queue VERIFY_INVOICE; registration challenge + originator attestation → enqueue REGISTER_INVOICE | prisma, signer |
| asset-action.service | `services/asset-action.service.ts:45-119` | Generic "sign as participant → ledger call → project to DB" with idempotency key `type:assetId:ledgerVersion` | ledger-call, participant-signer |
| ledger-call.service | `services/ledger-call.service.ts:1-90` | `submitTracked`: BusinessTransaction + LedgerTransaction attempt rows, submit via LedgerPort | gateway |
| participant-signer | `services/participant-signer.service.ts` | Signs payloads (Ed25519) with participant signing identity (demo PEM keys) | signing adapter, `SigningIdentity` table |
| financing.service | `services/financing.service.ts` (662 lines; fns at :110,:211,:260,:436,:485,:554,:611,:647) | Financing requests, OpenOffering/CloseOffering, public listings, purchases, holdings, resale | asset-action, settlement |
| settlement.service | `services/settlement.service.ts:21-207` | DvP state machine job `SETTLEMENT_ADVANCE` | payment port, ledger |
| servicing.service | `services/servicing.service.ts:23-375` | Scheduled payments: snapshot→due→collection→payout→close→redeem jobs | payment port, ledger |
| Outbox repo | `repositories/outbox.repository.ts:6-25` | `claimJob` with `FOR UPDATE SKIP LOCKED`, 120 s lease | prisma |
| Workers | `workers/main.ts:11-50`; `extract.ts`; `register-invoice.ts` | Poll outbox each 1 s; handlers EXTRACT_INVOICE, VERIFY_INVOICE, REGISTER_INVOICE, REGISTER_BOND, SETTLEMENT_ADVANCE, servicing jobs | outbox, ledger |
| Workflow events (SSE?) | `events/workflow-notifier.ts:1-30`, `routes/workflow-events.routes.ts:7`, `controllers` `streamWorkflow` | Postgres LISTEN/NOTIFY channel `harvey_submission_changes` → in-process EventEmitter → `/api/workflow-events` [Verified for pg_notify; SSE nature of streamWorkflow is Inferred from name – handler not read] | pg |
| Ledger port & adapters | `ports/ledger.port.ts`, `integrations/drunix/gateway.ts:14-37`, `gateway.adapter.ts`, `emulator.adapter.ts` | LedgerPort abstraction: Fabric Gateway (gRPC) or HTTP emulator, chosen by `LEDGER_MODE` | fabric-gateway |
| Payment port & simulator | `ports/payment.port.ts:18-31`, `integrations/payments/simulator.adapter.ts` | Simulated bank (hold/release/cancel, collection receipts) backed by SimulatorAccount tables; signs receipts | prisma |
| Document extract/storage | `integrations/documents/extractor.ts`, `storage.ts:5-29` | pdf-parse regex extraction (≤40 pages); local FS storage under `PRIVATE_DOCUMENT_DIR` | fs |
| Fixture verifier | `integrations/verification/fixture-verifier.adapter.ts` | Demo "issuer" attestation (flag `HARVEY_FIXTURE_VERIFIER`) | — |
| Canonical encoding | `lib/canonical/{go-json,specs}.ts`, `lib/crypto/*` | Go-compatible JSON bytes for signed payloads; sha256/ed25519 | — |
| Stubs | `integrations/drunix/events.ts:1-12`, `transaction-tracker.ts:1-26` | TODO stubs: chain event listener & commit tracker NOT implemented [Verified] | — |
| Debug | `routes/debug.routes.ts:182` | `GET /api/debug/drunix` diagnostic (route-level auth not confirmed – see Unknown) | — |

### Chaincode (`chaincode/trusted-asset/`) [Verified: `main.go:11-27`]
Contracts registered: `AssetContract`, `GovernanceContract` (bootstrap identity from `HARVEY_BOOTSTRAP_IDENTITY`), `IdentityContract`, `QueryContract`. Packages: `contract/` (tx fns), `engine/` (coupon, servicing, payment/consent/evidence verification, units), `model/`, `keys/`, `events/`, `authz/`. Functions enumerated in phase-3.

### Dev tool: `tools/ledger-emulator/main.go:41-107` – HTTP emulator (POST /submit, /evaluate, GET /tx/{id}, /identities, admin clock/fault/reset) running the same chaincode contracts [Inferred from `stub.go`/`ledger.go` names].

## 4–6. Inbound APIs, outbound integrations, messaging & data stores
Mount points: `backend/src/app.ts:30-46`. Auth column: JWT = `authenticate` (`middleware/authentication.ts:6-19`); perm = `authorize(...)` any-of (`authorization.ts:5-19`).

### 3.1 Inbound HTTP APIs [Verified from route files; handler internals read only where noted]
| Method Path | Handler | Auth / permission | Source |
|---|---|---|---|
| POST /api/auth/login, /api/auth/register | auth.controller | none (bcrypt cost 12; issues HS256 JWT) | `routes/auth.routes.ts:9-10`, `auth.controller.ts:40,108,126-129` |
| GET /api/me, /me/workspaces, /me/permissions, /me/kyc, /me/balance; POST /me/kyc; GET /notifications, /portfolio | inline | JWT | `auth.routes.ts:11-79` |
| GET /api/transactions, /:id | TransactionController | perm transactions:read | `transactions.routes.ts:8-10` |
| GET /api/operations/collections, /collections/exceptions, /payout-batches, /payout-batches/:a/:p | inline | perm operations:servicing | `citi-operations.routes.ts:37-119` |
| POST /api/operations/collections/:assetId/:paymentId/receipts | inline | operations:servicing | `:80` |
| POST /api/operations/payout-batches/:a/:p/approval | inline | operations:payout-approve | `:134` |
| POST /api/operations/payout-batches/:a/:p/retry | inline | operations:servicing | `:146` |
| GET /api/operations/verification, /settlements, /custody, /servicing, /reconciliation | OperationsController | per-route operations:* | `operations.routes.ts:9-13` |
| GET /api/governance/network, /organizations, /transactions, /audit, /compliance | GovernanceController | governance:* | `governance.routes.ts:8-13` |
| POST /api/invoices/submissions; GET /, /:id; PATCH /:id/draft; POST /:id/verify, /:id/challenges, /:id/attest | submission.controller | invoices:create (multipart, ≤10 MiB PDF) | `submissions.routes.ts:7-14`, `submission.controller.ts:13,68-80` |
| GET /api/invoices/payer; POST /api/invoices/payer/:id/decision | inline (ledger `RecordVerification`) | invoices:acknowledge | `payer.routes.ts:14,29,42,60` |
| POST /api/{assets,invoices}/custodian/:id/verification, /:id/valuation | inline (ledger `RecordVerification`, `AnchorValuation`) | operations:verification | `citi-invoices.routes.ts:62-119` (mounted twice, `app.ts:37,42`) |
| GET /api/assets/:id; GET /api/invoices/:id/details | inline | assets:read | `assets.routes.ts:9`, `invoice-details.routes.ts:14` |
| POST /api/bonds/submissions; GET /, /:id | inline | bonds:issue | `bonds.routes.ts:26-85` (zod schema :18-24) |
| POST /api/assets/:assetId/valuation-decisions, /payment-schedule | inline → ledger `RecordValuationDecision`, `AssignPaymentSchedule` | valuations:decide | `post-valuation.routes.ts:56,103` |
| POST /api/assets/:assetId/financing-requests; GET /api/institutions, /financing-requests, /financing-requests/mine | inline→financing.service | financing:request / respond | `:164-203` |
| GET /api/marketplace/listings | inline | marketplace:read | `:182` |
| POST /api/offerings/:id/purchases; POST /api/assets/:assetId/offerings/:id/close; GET /api/purchases/:id | inline | marketplace:order / financing:request / JWT | `:216-233` |
| GET /api/me/holdings, /me/orders; POST /api/me/holdings/:assetId/sell-orders | inline | JWT / marketplace:list | `:237-245` |
| GET /api/assets/:assetId/payments, /payments/:paymentId | inline | assets:read | `:296,305` |
| GET /api/workflow-events | streamWorkflow | invoices:create | `workflow-events.routes.ts:7` |
| GET /api/debug/drunix | inline | [Unknown – comment at `app.ts:44-46` says governance/admin; auth middleware not confirmed at `debug.routes.ts`] | |
| Swagger UI | `setupSwagger(app)` `app.ts:49`, `config/swagger*.ts` | [Unknown path] | |
Request/response schemas: zod in-route / `validators/*.ts`; OpenAPI in `config/swagger*.ts`.
Note: `app.use('/api', postValuationRoutes)` (`app.ts:38`) and `/api` authRoutes share the root prefix.

### 3.2 Outbound / integration calls
| Target | Protocol | Config | Auth | Timeouts/retry | Source |
|---|---|---|---|---|---|
| Drunix Fabric Lite Peer (Org1) | gRPC, Fabric Gateway (evaluate/endorse/submit/commitStatus) | `DRUNIX_PEER_ENDPOINT` (def `localhost:7051`), `DRUNIX_PEER_HOST_ALIAS`, `DRUNIX_PEER_TLS_CERT_PATH`, `DRUNIX_CHANNEL` (def `harvey`), `DRUNIX_CHAINCODE` (def `trusted-asset`), `DRUNIX_IDENTITIES_FILE` | TLS + per-identity X.509 cert/key (`governance`,`relay`,`checker`) from identities file | evaluate 5 s, endorse 15 s, submit 15 s, commit 30 s; no auto retry in adapter – retries by outbox worker (backoff `min(attempts*5s,60s)`) | `gateway.ts:14-37`, `gateway.adapter.ts:40-131`, `workers/main.ts:36-43` |
| Ledger emulator | HTTP JSON | `LEDGER_MODE=emulator`, `LEDGER_EMULATOR_URL` (def http://127.0.0.1:7545) | none seen | [Unknown] | `gateway.ts:17-19`, `emulator.adapter.ts` |
| PostgreSQL | Prisma + `pg` (LISTEN/NOTIFY) | `DATABASE_URL` | URL creds | pg connect timeout 5 s (notifier) | `config/prisma.ts`, `workflow-notifier.ts:20` |
| Payment provider ("paysim") | in-process simulator via `PaymentPort` (no network) | `PAYMENT_PROVIDER_ID`, `PAYMENT_PROVIDER_KEY_ID`, `CITI_AGENT_KEY_ID` | signed receipts (domains `harvey.payment-receipt.v1`, `harvey.servicing-receipt.v1`) | n/a | `simulator.adapter.ts:1-30` |
| Local filesystem | fs | `PRIVATE_DOCUMENT_DIR` (def `.private-documents`) | file mode 0600 | — | `storage.ts:5-29` |
Real bank/KYC/verifier APIs: not present; verification & payments are fixtures/simulators [Verified: `HARVEY_FIXTURE_VERIFIER`, `HARVEY_DEMO_SIGNING` gates in `registration.service.ts:20,~95`].
Declared in `.env.example` but with NO usage in `backend/src` (grep): `REDIS_URL`, `OIDC_ISSUER/AUDIENCE`, `OBJECT_STORAGE_*`; deps `ioredis`, `bullmq`, `express-rate-limit` unused. [Verified by grep: no matches]

### 3.3 Ledger transaction catalogue (chaincode `chaincode/trusted-asset/contract/*.go`)
- AssetContract: RegisterAsset, RecordVerification, AnchorValuation, RecordValuationDecision, OpenOffering, CloseOffering, CreateResaleListing, ReserveUnits, BeginReservationCancellation, CancelReservation, TransferReservedUnits, ConfirmPaymentReleased, TakeRecordDateSnapshot, MarkPaymentDue, RecordPayerFunding, PreparePayoutBatch, ApprovePayoutBatch, RecordPayoutStatus, CloseScheduledPayment, RedeemAsset
- GovernanceContract: BootstrapGovernance, ActivateDefinition, RegisterIssuerKey/RevokeIssuerKey, LinkClaimAlias, UpsertParticipant, ActivatePaymentProvider, RegisterPaymentAttestor/Revoke…, AssignPaymentSchedule
- IdentityContract: ReadCallerIdentity, RegisterParticipantSigningKey, RevokeParticipantSigningKey
- QueryContract: ReadAsset, ReadClaimAsset, ReadHolding, ReadOffering, ReadOperationResult, ReadPaymentSchedule, ReadPayoutBatch, ReadRegistrationResult, ReadScheduledPayment, ReadSettlement, ReadSnapshot
Backend call sites: RegisterAsset `workers/register-invoice.ts:122-123`; ReadRegistrationResult `:91`; RecordVerification `payer.routes.ts:60`,`citi-invoices.routes.ts:74`; AnchorValuation `citi-invoices.routes.ts:119`; RecordValuationDecision `post-valuation.routes.ts:80`; AssignPaymentSchedule `:133` (GovernanceContract); OpenOffering `financing.service.ts:223`; CloseOffering `:269`; CreateResaleListing `:628`; Reserve/Transfer/Fence/Cancel/Confirm `settlement.service.ts:96,116,133,144,164`; servicing fns `servicing.service.ts:101,130,190,243,269,305,345,361`. Chaincode source for function semantics not read in depth [Inferred from names].

### 3.4 Async / messaging
- No MQ/Kafka/Redis queue [Verified by grep]. Async = Postgres **outbox table** `OutboxMessage` polled by worker (`outbox.repository.ts:6-25`, `workers/main.ts:11-50`; `prisma/schema.prisma:627`). Job types: EXTRACT_INVOICE, VERIFY_INVOICE, REGISTER_INVOICE, REGISTER_BOND, SETTLEMENT_ADVANCE, servicing: SNAPSHOT, DUE, COLLECTION, PREPARE, PAYOUT, CLOSE, REDEEM (`servicing.service.ts:23`). Payload schemas: zod in each handler (e.g. `workers/extract.ts:10`).
- Postgres NOTIFY channel `harvey_submission_changes` (`workflow-notifier.ts:8-17`) → `/api/workflow-events`.
- Fabric chaincode events: listener is a TODO stub (`integrations/drunix/events.ts:3-7`) [Verified]. `chaincode/.../events/events.go` emits events [Inferred]; nobody consumes.

### 3.5 Data stores
- PostgreSQL via Prisma (`backend/prisma/schema.prisma`, 40+ models incl. User/Organization/Role, Asset, BusinessTransaction, LedgerTransaction, SettlementWorkflow, MarketplaceListing/Order, AssetSubmission/Version/Evidence, Valuation*, Holding, PurchaseConsent, Payment*, Simulator*, ScheduledPayment, Snapshot*, CollectionReceipt, PayoutBatch/Item, OutboxMessage, FinancingRequest/Response, AuditEvent). Role: off-chain projection/cache of ledger state + app data. Accessed by all services.
- Fabric world state (channel `harvey`, chaincode `trusted-asset`) – system of record for asset/holding state [Inferred from design; ledgerState/ledgerVersion mirrored in `Asset`].
- Local FS document store. Redis/S3: configured only, unused.
- Drunix backing DB (YugabyteDB?) [Inferred from `scripts/fix-yugabyte.sh`; Unknown].

### 3.6 Third-party / secrets sourcing
All via env (`backend/.env.example`): `JWT_SECRET` (fallback literal default in code `authentication.ts:4` – value not reproduced), `DATABASE_URL`, Fabric identity file/paths, `HARVEY_DEMO_PASSWORD`, `HARVEY_DEMO_KEY_DIR`. No secret manager integration found.

## 7. End-to-end flows
### Flow 1 – Invoice origination → ledger registration
Trigger: originator (ORIGINATOR role, e.g. SteelCo) uploads invoice PDF in `InvoiceWizard` (`frontend/src/features/invoice/*`).
1. SPA → API `POST /api/invoices/submissions` (multipart, Bearer JWT; perm `invoices:create`) — `submissions.routes.ts:7-8`, `submission.controller.ts:68-80`. 
2. API validates `%PDF-` magic, sha256, dedupe by `supplierDocumentKey`; writes file to local FS; in ONE DB tx creates `AssetSubmission`+`SubmissionDocument`+`OutboxMessage(EXTRACT_INVOICE)`+audit — `submission.service.ts:48-104`. Duplicate → 409 `DUPLICATE_PDF` (`submission.controller.ts:75-77`). Returns 202 with `statusUrl`, `eventsUrl=/api/workflow-events`.
3. Worker (same process as API via `server.ts:8-11`, or `npm run worker`) `claimJob` (SKIP LOCKED, 120 s lease) → `runExtraction`: read file, verify hash, `pdf-parse` regex extraction, set status `READY_FOR_REVIEW`/`REVIEW_REQUIRED`/`EXTRACTION_FAILED`, `pg_notify` — `workers/extract.ts:15-89`, `extractor.ts`. Retry ≤3 attempts for missing doc (`extract.ts:11,67-75`).
4. User edits draft `PATCH /:id/draft` (optimistic `revision`, 409 `DRAFT_CONFLICT`) — `submission.service.ts:106-128`.
5. `POST /:id/verify` → `queueVerification`: requires `HARVEY_FIXTURE_VERIFIER=true` else 503; demo restricts payer to "Tata*" (422 otherwise); creates `SubmissionVersion`, enqueue `VERIFY_INVOICE` — `registration.service.ts:19-66`. [Verified]. Real external verifier: none (fixture) .
6. Worker `verifyInvoice`: builds fixture-attested statement + `SignedEvidence(ISSUER_ENVELOPE)`, status → `AWAITING_SIGNATURE` or `REVIEW_REQUIRED` — `workers/register-invoice.ts:52-69`.
7. `POST /:id/challenges` returns statement bytes (key `steelco-signing`) — `registration.service.ts:69-76`; `POST /:id/attest` verifies originator signature (or demo-signs if `HARVEY_DEMO_SIGNING=true` & non-prod) → tx: status `REGISTRATION_PENDING`, `SignedEvidence(ORIGINATOR_APPROVAL)`, `BusinessTransaction(REGISTER_ASSET)`, outbox `REGISTER_INVOICE` — `registration.service.ts:78-125`.
8. Worker `registerInvoice`: first `evaluate QueryContract:ReadRegistrationResult` (reconcile prior attempt), else create `LedgerTransaction(IN_FLIGHT)` and `submit AssetContract:RegisterAsset` as identity `relay` with transient `registrationProof` — `register-invoice.ts:70-128`. **External boundary: Fabric peer (gRPC)**.
9. Outcomes: VALID → create `Asset` projection, mark COMPLETED, status `REGISTERED` (`:155-171`); ENDORSEMENT_REJECTED/INVALID → `REJECTED` (`:139-148`); UNKNOWN → throw → outbox back to PENDING w/ backoff, "reconcile before retry" unless `NOT_ORDERED` (`:129-138`, `workers/main.ts:36-43`).
10. SPA learns of changes via `GET /api/workflow-events` (pg LISTEN/NOTIFY, `workflow-notifier.ts`) [stream type Inferred] and/or polling.
11. Downstream gates (separate endpoints): payer acknowledgement `POST /api/invoices/payer/:id/decision` → `RecordVerification` (`payer.routes.ts:42-60`; demo-only: requires participant `tata` + `HARVEY_DEMO_SIGNING`); Citi verification `POST /api/{assets|invoices}/custodian/:id/verification` → `RecordVerification` (`citi-invoices.routes.ts:64-84`); Citi valuation `…/:id/valuation` → `AnchorValuation` (`:86-119`).

```mermaid
sequenceDiagram
  participant SPA as React SPA
  participant API as Express API
  participant PG as PostgreSQL
  participant FS as Local FS
  participant W as Outbox Worker
  participant FAB as Fabric peer (Drunix) [external]
  SPA->>API: POST /api/invoices/submissions (PDF, JWT)
  API->>FS: save PDF
  API->>PG: tx: AssetSubmission + Outbox EXTRACT_INVOICE
  API-->>SPA: 202 statusUrl
  W->>PG: claimJob (SKIP LOCKED)
  W->>FS: read PDF, pdf-parse
  W->>PG: draft fields, status READY_FOR_REVIEW, NOTIFY
  SPA->>API: PATCH draft, POST /verify
  API->>PG: Outbox VERIFY_INVOICE
  W->>PG: fixture evidence, AWAITING_SIGNATURE
  SPA->>API: POST /challenges, POST /attest
  API->>PG: REGISTRATION_PENDING + Outbox REGISTER_INVOICE
  W->>FAB: evaluate ReadRegistrationResult
  W->>FAB: submit RegisterAsset (relay id, transient proof)
  FAB-->>W: commit status + result
  W->>PG: Asset projection, status REGISTERED
  API-->>SPA: SSE/poll status
```
Sync/async: steps 1-2,4,5,7 sync HTTP; 3,6,8 async worker. Consistency: DB tx + outbox; ledger commit and DB projection are NOT atomic – handled via LedgerTransaction attempt records and read-before-submit reconciliation.

### Flow 2 – Municipal bond issuance (this branch's feature)
Trigger: MUNICIPAL_ISSUER (`bonds:issue`) submits `BondWizard` (`frontend/src/features/bond/wizard/*`).
1. SPA → `POST /api/bonds/submissions` JSON {issuanceReference, documentHash, faceValueMinor, currency INR, issueDate, maturityDate, definitionVersion} (zod strict) — `bonds.routes.ts:18-27`.
2. API checks `HARVEY_FIXTURE_VERIFIER==='true'` (else 503), builds registration request with `assetTypeCode=BOND_TYPE_CODE`, claim namespace `SEBI_ISIN`, encodes Go-canonical statement, fixture-attests, signs as issuer participant (`harvey.rail-originator.v1`) — `bonds.routes.ts:28-42`. No payer/counterparty (`counterpartyOrgId: ''`), no schedule at registration (`config/rail.ts:17-31`: schedule created on valuation acceptance).
3. One DB tx: `AssetSubmission(REGISTRATION_PENDING)`, `SubmissionVersion`+2 evidence rows, `BusinessTransaction(REGISTER_ASSET)`, `OutboxMessage(REGISTER_BOND)`, audit — `bonds.routes.ts:43-60`. 202 + `statusUrl` (`:62-65`).
4. Worker handler `REGISTER_BOND` = same `registerInvoice` → `AssetContract:RegisterAsset` on Fabric — `workers/main.ts:15`, `register-invoice.ts:70-172` (see Flow 1 steps 8-9). **External boundary: Fabric.**
5. Citi (CITI_OPERATIONS) verification then valuation with `couponTerms` → `RecordVerification`, `AnchorValuation` — `citi-invoices.routes.ts:64-119`; bond terms stored in `BondValuationTerms` (`schema.prisma:399`).
6. Issuer decides `POST /api/assets/:assetId/valuation-decisions` → `RecordValuationDecision`; on ACCEPTED coupon valuation the schedule is created in the same ledger tx, read via `QueryContract:ReadPaymentSchedule`, and projected as `ScheduledPayment` rows + enqueues SNAPSHOT/DUE jobs — `post-valuation.routes.ts:56-100`, `servicing.service.ts:62-79`.
7. Status: `GET /api/bonds/submissions[/:id]` (`bonds.routes.ts:69-85`).
```mermaid
sequenceDiagram
  participant SPA
  participant API
  participant PG as PostgreSQL
  participant W as Worker
  participant FAB as Fabric [external]
  SPA->>API: POST /api/bonds/submissions
  API->>PG: Submission+Version+Evidence+Outbox REGISTER_BOND
  API-->>SPA: 202
  W->>FAB: submit AssetContract:RegisterAsset
  W->>PG: Asset projection (REGISTERED)
  Note over SPA,FAB: Citi: POST custodian verification, valuation(couponTerms) -> RecordVerification, AnchorValuation
  SPA->>API: POST valuation-decisions (ACCEPTED)
  API->>FAB: RecordValuationDecision (relay, transient actionApproval)
  API->>FAB: evaluate ReadPaymentSchedule
  API->>PG: ScheduledPayment rows + servicing jobs
```
[Unknown] whether Citi valuation uses `GovernanceContract:ActivateDefinition` bond definition at deploy time – `bondDefinition()` exists (`config/rail.ts:22`) but its caller was not traced.

### Flow 3 – Financing/offering → purchase → DvP settlement
1. Originator `POST /api/assets/:assetId/financing-requests` (`financing:request`; honours `Idempotency-Key`) — `post-valuation.routes.ts:164`, `financing.service.ts:110-211`. Institutions respond/list via `GET /api/financing-requests` (`:194`). [Direct-offer response path not traced → Unknown].
2. Seller opens offering: `openOffering` → `executeAssetAction` → sign as participant (`harvey.asset-action.v1`) → `submit AssetContract:OpenOffering` (relay) → projection `MarketplaceListing` — `financing.service.ts:211-260`, `asset-action.service.ts:45-107`. Idempotency key `type:assetId:ledgerVersion` (`asset-action.service.ts:49`).
3. Buyer browses `GET /api/marketplace/listings` (`post-valuation.routes.ts:182`, `financing.service.ts:436`).
4. Buyer `POST /api/offerings/:id/purchases` {units}: checks listing/eligibility, builds `PurchaseInstruction`, signs it as buyer (`PUBLIC_PURCHASE_DOMAIN`), tx writes `MarketplaceOrder`, `PurchaseConsent`, `SettlementWorkflow`, outbox `SETTLEMENT_ADVANCE` — `financing.service.ts:485-534`.
5. Worker `runSettlement` loops (≤12 steps/job) over states (`settlement.service.ts:182-207`, `step()`):
   CREATED → `PaymentPort.placeHold` (simulator) → HELD → ledger `ReserveUnits` (transient purchaseConsent envelope [+sellerApproval]) → RESERVED → ledger `TransferReservedUnits` → TRANSFERRED → `releaseToSeller` → RELEASED → ledger `ConfirmPaymentReleased` (receipt hash proof) → COMPLETED. Fail branches: hold failed → FUNDS_HOLD_FAILED; reservation rejected → `BeginReservationCancellation` → CANCELLATION_PENDING → `cancelHold` + `CancelReservation` → CANCELLED; ambiguity → NEEDS_INVESTIGATION; ledger UNKNOWN → job retry (`RETRY_MS`). Lines: reserve :96, transfer :116, fence :133, cancel :144, confirm :164. [CREATED/HELD/RESERVED bodies partly read; transfer step body read by name only.]
6. After each ledger commit, `projectInventory` reads ledger (QueryContract: ReadOffering/ReadHolding/ReadAsset [Inferred]) and upserts `MarketplaceListing`, `Holding`, `Asset` (`settlement.service.ts` ~:60-75). Order status mapped (`ORDER_STATUS` :172-175).
7. Seller `POST /api/assets/:id/offerings/:id/close` → `CloseOffering` (`post-valuation.routes.ts:226`, `financing.service.ts:260`). Secondary: `POST /api/me/holdings/:assetId/sell-orders` → `CreateResaleListing` (`financing.service.ts:611-646`).
```mermaid
sequenceDiagram
  participant B as Buyer SPA
  participant API
  participant PG as PostgreSQL
  participant W as Settlement worker
  participant PAY as PaymentPort (simulator, in-process)
  participant FAB as Fabric [external]
  B->>API: POST /api/offerings/:id/purchases
  API->>PG: Order+PurchaseConsent(buyer-signed)+SettlementWorkflow+Outbox
  API-->>B: purchaseId, statusUrl
  W->>PAY: placeHold
  W->>FAB: ReserveUnits
  W->>FAB: TransferReservedUnits
  W->>PAY: releaseToSeller
  W->>FAB: ConfirmPaymentReleased
  W->>PG: Holding/Listing projection, state COMPLETED
  B->>API: GET /api/purchases/:id
```
Consistency: DvP is an orchestrated saga (hold → reserve → transfer → release → confirm), not atomic; compensation via cancel path.

### Flow 4 – Scheduled payment (coupon/maturity) servicing & payout
Trigger: scheduled-payment rows created at schedule acceptance enqueue SNAPSHOT and DUE jobs with `dedupeKey` (`servicing.service.ts:62-79`). Jobs: `JOBS` `servicing.service.ts:23`; handlers `:372-375`.
1. `runSnapshot` → ledger `TakeRecordDateSnapshot` (`:90-135`, call :101) → `RecordDateSnapshot/SnapshotEntry`.
2. `runDue` → ledger `MarkPaymentDue` (:130) → enqueue COLLECTION check (:148).
3. Funding evidence: Citi ops `POST /api/operations/collections/:assetId/:paymentId/receipts` (`operations:servicing`) → `recordCollection` verifies signed receipt, ledger `RecordPayerFunding` (:162-200); or `runCollectionCheck` polls `PaymentPort.collectionReceipt(s)` (:210-235).
4. `runPrepare` → `PreparePayoutBatch` (:240-257, call :243) → `PayoutBatch/Item`.
5. Human approval: `POST /api/operations/payout-batches/:a/:p/approval` (`operations:payout-approve`, digest) → `approveBatch` → `ApprovePayoutBatch` (:259-289), enqueues PAYOUT per item.
6. `runPayout` → payment provider pays holder, ledger `RecordPayoutStatus` (:291-325); failures → `…/retry` endpoint (`retryFailedPayouts` :326).
7. `runClose` → `CloseScheduledPayment` (:342); when no open payments → `runRedeem` → `RedeemAsset` (:358-370) at maturity.
```mermaid
sequenceDiagram
  participant W as Worker
  participant FAB as Fabric [external]
  participant PAY as Payment simulator
  participant OPS as Citi Ops SPA
  participant API
  W->>FAB: TakeRecordDateSnapshot
  W->>FAB: MarkPaymentDue
  OPS->>API: POST collections receipts
  API->>FAB: RecordPayerFunding
  W->>FAB: PreparePayoutBatch
  OPS->>API: POST payout-batches approval
  API->>FAB: ApprovePayoutBatch
  W->>PAY: pay holders
  W->>FAB: RecordPayoutStatus
  W->>FAB: CloseScheduledPayment
  W->>FAB: RedeemAsset
```
[Unknown] exact scheduling trigger time source (`nextAttemptAt` set from payment dates presumably; not verified). Money movement is simulated.

### Flow 5 – Governance / regulator read views (this branch's feature)
Trigger: REGULATOR_OBSERVER / NETWORK_ADMIN opens `/governance` (`router.tsx:59-62`, `GovernancePage.tsx`).
1. SPA → `GET /api/governance/{network|organizations|transactions|audit|compliance}` with JWT (`governance.routes.ts:8-13`; perms `governance:*`, `permissions.ts:40-49`).
2. `GovernanceController` reads ONLY PostgreSQL via Prisma (LedgerParticipant, Asset groupBy, LedgerTransaction, Organization, AuditEvent top 200, SettlementWorkflow, assets in states REGISTRATION_REJECTED/DISPUTED/VALUATION_*) — `governance.controller.ts:6-83`. No ledger call [Verified: no gateway usage in file].
3. Response JSON to SPA. Similar read-only ops views: `operations.controller.ts:9-75`.
```mermaid
sequenceDiagram
  SPA->>API: GET /api/governance/network (JWT)
  API->>API: authenticate + authorize governance:network
  API->>PostgreSQL: Prisma reads
  API-->>SPA: JSON
```
Note: on-chain governance (GovernanceContract) is only invoked by setup tooling/`AssignPaymentSchedule`; the "Governance" UI is a read model of the DB projection, not of chaincode [Inferred].


## 8. Suggested architecture diagram elements
**Layers & boxes**
- Client: Browser SPA (React; roles Originator, Municipal Issuer, Public Investor, Bank/Citi Buyer, Obligor/Payer, Citi Operations, Regulator/Admin).
- API tier: Express API (helmet, CORS, JWT authn, RBAC authz, routes→services), Swagger, Outbox Worker (same process or separate).
- Integration adapters: LedgerPort (Gateway adapter | Emulator adapter), PaymentPort (simulator), Document store/extractor, Fixture verifier, Participant signer.
- Data: PostgreSQL (app DB + outbox + LISTEN/NOTIFY), Local FS PDFs.
- Ledger/external: Fabric Lite Peer Org1 (gRPC) → chaincode `trusted-asset` (Asset/Governance/Identity/Query contracts) on channel `harvey`; Ledger emulator (dev); (not wired: Redis, S3, OIDC).

**Labeled arrows**: SPA→API HTTPS/JSON+Bearer JWT (+multipart upload, SSE/poll); API→PG Prisma tx; API→PG outbox insert; Worker→PG claim (SKIP LOCKED); PG→API NOTIFY→SPA; API/Worker→Fabric gRPC (evaluate/endorse/submit/commit, TLS, identities relay/governance/checker, transient signed approvals); Worker→PaymentPort (hold/release/cancel, signed receipts); Worker→FS read PDF.

```mermaid
flowchart LR
  subgraph Client
    SPA["React SPA (Vite)"]
  end
  subgraph API["Backend (Node/Express)"]
    MW["helmet/CORS/JWT/RBAC"]
    RT["Routes + Controllers"]
    SV["Services: submission, registration, asset-action, financing, settlement, servicing"]
    WK["Outbox Worker (1s poll)"]
    SG["Participant signer (Ed25519)"]
    LP["LedgerPort"]
    PP["PaymentPort (simulator)"]
  end
  subgraph Data
    PG[("PostgreSQL / Prisma")]
    FS[("Local FS PDFs")]
  end
  subgraph Ledger["Drunix / Fabric"]
    PEER["Lite Peer Org1"]
    CC["chaincode trusted-asset"]
    EMU["Ledger emulator (dev)"]
  end
  SPA -->|"HTTPS JSON + Bearer JWT"| MW --> RT --> SV
  SPA -.->|"GET /api/workflow-events"| RT
  SV -->|"Prisma tx + outbox insert"| PG
  WK -->|"claim jobs SKIP LOCKED"| PG
  PG -.->|"LISTEN/NOTIFY"| RT
  SV --> SG
  WK --> SG
  SV --> LP
  WK --> LP
  WK --> PP
  PP --> PG
  RT -->|"save/read PDF"| FS
  WK -->|"read PDF"| FS
  LP -->|"gRPC Gateway, TLS, relay/governance/checker"| PEER --> CC
  LP -.->|"HTTP /submit /evaluate (LEDGER_MODE=emulator)"| EMU
```
Consistency check: all arrows above correspond to sections 4-7 (Gateway §5 row 1; outbox §6; PaymentPort §5 row 4; FS §5 row 5; SSE §4).

## 9. Cross-cutting concerns
- **AuthN** [Verified]: email/password, bcrypt(12) (`auth.controller.ts:40,108`); JWT HS256 via jose with claims id, role, organizationId, mspId, permissions, allowedWorkspaces (`:126-129`); verified per request (`authentication.ts:6-19`). Secret from `JWT_SECRET` with an in-code dev fallback (`authentication.ts:4`) – risk if unset in prod. OIDC vars in `.env.example` are unused. Token stored in browser localStorage (`AuthContext.tsx:53`).
- **AuthZ** [Verified]: RBAC; 10 roles→permission strings (`permissions.ts:3-54`), any-of check merges role perms + token perms (`authorization.ts:9-12`). Workspace gating (`ROLE_ALLOWED_WORKSPACES`). Frontend `ProtectedRoute roles` (`router.tsx:50,59`). Row-level scope via `originatorScope(user)` (participant/channel) in handlers.
- **Ledger identity / signing** [Verified]: backend submits to Fabric with 3 service identities (`governance`,`relay`,`checker`) (`gateway.adapter.ts:124`); end-user intent is proven by participant Ed25519 signatures over domain-separated Go-canonical payloads (`harvey.asset-action.v1`, `harvey.rail-originator.v1`, public-purchase, payment/servicing receipts) passed as transient data; keys are demo PEMs (`signing/demo-pem.adapter.ts`, `HARVEY_DEMO_KEY_DIR`). Production custody of participant keys [Unknown].
- **Idempotency / consistency** [Verified]: `OutboxMessage` dedupeKey + lease; `BusinessTransaction.idempotencyKey`; `Idempotency-Key` header replay (`error-handler.ts` P2002 path, `financing.service.ts:113`); `LedgerTransaction` attempts with commit statuses VALID/INVALID/ENDORSEMENT_REJECTED/UNKNOWN/NOT_ORDERED; optimistic `revision` and `expectedLedgerVersion` (409 STALE_ASSET).
- **Logging/observability** [Verified]: `morgan('dev')` access log (`app.ts:27`), console logging; `AuditEvent` table via `utils/audit.ts`. Correlation IDs/tracing/metrics: none found (grep for x-request-id/correlation: no match).
- **Config** [Verified]: dotenv, env-only (`.env.example`); modes: `LEDGER_MODE=emulator|gateway`, `HARVEY_FIXTURE_VERIFIER`, `HARVEY_DEMO_SIGNING` (blocked when `NODE_ENV=production`, `registration.service.ts`), `VITE_USE_MOCK`.
- **Errors** [Verified]: central `errorHandler` (Zod→400 details; NotFound/Conflict/Forbidden; P2002→cached replay/409; else 500) but many routes use local `handle()`/`SubmissionError` with `{error:{code,message}}` – two error shapes coexist (`bonds.routes.ts:67`, `error-handler.ts`). Ledger error codes parsed from `ERR_*` (`lib/ledger/errors.ts`).
- **Rate limiting** [Verified absent]: `express-rate-limit` declared, never used.
- **Security controls**: helmet, CORS allow-list (`app.ts:25-26`), upload limits 10 MiB/1 file, PDF magic check, doc key regex, files 0600; zod strict schemas; `/api/debug/drunix` exposure [Unknown auth]; TLS to peer w/ host alias override (`gateway.adapter.ts:42-47`). Event listener/commit tracker unimplemented (stubs).
- **Testing**: jest unit + integration (`backend/src/__tests__`), Go tests in chaincode, vitest in frontend. CI: none found.

## 10. Gaps, assumptions, open questions
**[Unknown]**
- `drunix` submodule (network topology, orderers, peers, backing DB) – not in repo; ask platform team. Deployment topology, CI/CD, runtime versions: none in repo.
- Auth on `GET /api/debug/drunix` and Swagger mount path (`debug.routes.ts`, `config/swagger.ts` not read).
- `streamWorkflow` implementation (assumed SSE); `usePolling` usage; direct invoice-offer path (`invoices:offer`/`accept-offer`) and `financing:respond` handling; KYC/notifications/portfolio route internals.
- Who calls `bondDefinition()` / `ActivateDefinition` and how participants/keys are bootstrapped (`scripts/chain-setup.sh`, `seed*.ts` not read).
- Scheduler source for due/snapshot job timing; real payment/verification providers for production.
**[Inferred]**
- Fabric = system of record, Postgres = projection; Yugabyte behind Drunix (script names); emulator runs same contracts (file names); chaincode events emitted but unconsumed; governance UI is DB-derived; `projectInventory` uses QueryContract reads.
**Observations to raise with owners**: unused deps/env (`bullmq`, `ioredis`, `express-rate-limit`, Redis/OIDC/S3 vars); event listener & commit tracker are TODO stubs; JWT secret dev fallback; two error shapes; no correlation IDs; no rate limiting; demo-only gates (`HARVEY_FIXTURE_VERIFIER`, `HARVEY_DEMO_SIGNING`) hard-wire Tata/SteelCo/Citi participants; user was on `main` while analysing a remote-only branch.

## 11. Expressing all flows in one unified diagram (recommendation)

### 11.1 Recommended approach
Sequence diagrams do not combine well (five flows, ~6 participants each). Use **one structural diagram with numbered flow overlays**, plus a **lifecycle ribbon**:
1. **Fixed layered skeleton (columns/lanes)**: Actors → SPA → API → PostgreSQL (incl. outbox) → Worker → Adapters (Ledger/Payment/Signer/FS) → Fabric. This is the section 8 skeleton; do not add boxes beyond it, so the diagram stays consistent with sections 3-7.
2. **Flow overlay = edge labels and colour**: every arrow carries a flow tag `F1`..`F5` (F1 invoice, F2 bond, F3 financing/DvP, F4 servicing, F5 governance) and a step number. Colour one hue per flow; use dashed lines for async (outbox/worker) hops and solid for synchronous HTTP. Mark edges that leave the repo as "external boundary" (only the Fabric gRPC edge).
3. **Shared-path emphasis**: F1 and F2 share the `REGISTER_*` worker path (`workers/main.ts:14-15`); F3 and F4 share the `executeAssetAction`/signer and the Worker→Fabric path. Draw these once, with multi-tag labels (e.g. `F1,F2`), rather than repeating them.
4. **Lifecycle ribbon beneath the diagram** (the one thing the structure cannot show): the asset states in order, each tagged with the ledger call and flow that advances it:
   `Registered (RegisterAsset, F1/F2)` → `Verified (RecordVerification, F1/F2)` → `Valued (AnchorValuation, F1/F2)` → `Valuation decided (RecordValuationDecision, F2/F3)` → `Offered (OpenOffering, F3)` → `Sold (Reserve→Transfer→ConfirmPaymentReleased, F3)` → `Serviced (Snapshot→Due→Funding→Payout, F4)` → `Redeemed (RedeemAsset, F4)`. F5 is a read-only side lane over Postgres.
5. **Deliver as two views** if one is too dense: (a) the unified diagram above; (b) a "who calls the ledger" table (section 3.3 call sites) as a legend.

### 11.2 Draft diagram
```mermaid
flowchart TB
  subgraph ACT["Actors"]
    ORG["Originator / Issuer"]
    INV["Investor / Bank buyer"]
    OPS["Citi Operations / Verifier"]
    REG["Regulator / Admin"]
  end
  SPA["React SPA"]
  subgraph API["Express API (JWT + RBAC)"]
    RT["Routes / Services"]
    SIG["Participant signer"]
  end
  subgraph DATA["PostgreSQL"]
    DB[("App tables + projections")]
    OB[("OutboxMessage")]
  end
  FS[("Local FS PDFs")]
  WK["Outbox Worker"]
  PAY["PaymentPort simulator"]
  LP["LedgerPort adapter"]
  FAB["Fabric peer + chaincode (external boundary)"]

  ORG -->|"F1,F2 upload / issue"| SPA
  INV -->|"F3 browse, buy"| SPA
  OPS -->|"F1,F2,F4 verify, value, receipts, approve"| SPA
  REG -->|"F5 view"| SPA
  SPA -->|"F1-F5 HTTPS + Bearer JWT"| RT
  RT -->|"F1 save PDF"| FS
  RT -->|"F1-F4 tx + enqueue"| DB
  RT --> OB
  RT -->|"F5 read-only"| DB
  RT -->|"F1-F4 sign approvals"| SIG
  RT -->|"F1-F4 sync ledger calls (valuation, offering, approvals)"| LP
  OB -.->|"F1-F4 claim job"| WK
  WK -.->|"F1 read PDF"| FS
  WK -->|"F3,F4 hold / release / payout"| PAY
  WK -->|"F1-F4 RegisterAsset, Reserve..., Payout..."| LP
  LP ==>|"F1-F4 gRPC endorse / submit / commit"| FAB
  WK -->|"F1-F4 project result"| DB
  DB -.->|"NOTIFY status"| RT
  RT -.->|"workflow-events"| SPA
```
Notes: edge tags are the overlay; recolour per flow in the drawing tool (Mermaid `linkStyle` is index-based and brittle). Sync ledger calls from API handlers are real (e.g. `post-valuation.routes.ts:80`, `citi-invoices.routes.ts:74,119`, `financing.service.ts:223`); registration, settlement and servicing go through the worker.

### 11.3 Rendered diagrams
- Unified architecture diagram (HTML/SVG, `reveal` animation + Drunix vs. Harvey split): `.arch-discovery/diagrams/harvey-unified-architecture.html`
- Interactive flow explorer (`step` mode, linked views):
  - `01 · Cross-Flow System Context`: `.arch-discovery/diagrams/harvey-interactive-flows.html`
  - `02 · F1 Invoice vs. F2 Municipal Bond Origination`: `.arch-discovery/diagrams/harvey-flow-origination.html`
  - `03 · F3 DvP Settlement & F4 Coupon Servicing`: `.arch-discovery/diagrams/harvey-flow-post-valuation.html`

## 12. Ownership split: Drunix platform rails vs. Harvey-built components

Because the `drunix` git submodule (`https://github.com/npci/drunix.git`, `.gitmodules:1-3`) is not populated in this repository snapshot, Drunix platform capabilities below are **[Inferred]** from Project Harvey's own Drunix investigation and setup docs (`backend/docs/Chaincode Build Plan and Architecture Corrections (Drunix facts applied).md:1-120`, `backend/drunix-setup.md:1-80`), whereas Harvey-built components are **[Verified]** directly in code.

| Layer / Capability | Supplied by Drunix platform (`DRUNIX`) | Independently implemented in this repo (`HARVEY`) |
|---|---|---|
| **Network & consensus** | Hyperledger Fabric–style 2-org network (`Org1MSP`, `Org2MSP`) on channel `harvey`: Orderer (`orderer.example.com:7050`), Lite Peers (`lp1.org1:7051`, `lp1.org2:9051`), Committing Peers (`cp.org1:7061`, `cp.org2:9061`), and VSCC (`vs1.org1:7071`, `vs1.org2:9071`) — `Chaincode Build Plan...:25` **[Inferred]** | Bootstrap/helper shell scripts (`scripts/chain-setup.sh`, `scripts/harvey-chain.sh`, `scripts/fix-orderer.sh`, `scripts/fix-yugabyte.sh`) **[Verified]** |
| **World state & caching** | World state backed by YugabyteDB (`yugabyte-org1`, `yugabyte-org2`) and KeyDB (`hlf_keydb_org1msp`, `hlf_keydb_org2msp`) — `Chaincode Build Plan...:25` **[Inferred]** | Off-chain PostgreSQL via Prisma (`backend/prisma/schema.prisma`) storing users/RBAC, workflow state, `OutboxMessage`, `AuditEvent`, and ledger read projections (`Asset`, `Holding`, `MarketplaceListing`, etc.) + local FS PDF store (`backend/src/integrations/documents/storage.ts:5-29`) **[Verified]** |
| **Gateway & submission protocol** | Fabric Gateway gRPC endpoint on Org1 Lite Peer (`:7051`, TLS) supporting `evaluate`, `endorse`, `submit`, and commit status forwarded to CP (`:7061`) — `Chaincode Build Plan...:18-19` **[Inferred]** | `LedgerPort` abstraction (`backend/src/ports/ledger.port.ts`), `GatewayLedgerAdapter` (`backend/src/integrations/drunix/gateway.adapter.ts:34-138`) wiring `@hyperledger/fabric-gateway` with 3 service identities (`governance`, `relay`, `checker`), `submitTracked` attempt/reconciliation tracking (`backend/src/services/ledger-call.service.ts:28-50`), and a standalone Go HTTP `ledger-emulator` for dev (`tools/ledger-emulator/main.go:34-107`, `LEDGER_MODE=emulator`) **[Verified]** |
| **Chaincode & domain rules** | Chaincode lifecycle tooling (`network.sh up`, `createChannel`, `deployCC`) supporting Go chaincode with a single chaincode-wide endorsement policy (`AND(Org1MSP.member, Org2MSP.member)`) — `Chaincode Build Plan...:15`, `drunix-setup.md:45-64` **[Inferred]** | Entire `trusted-asset` Go chaincode (`chaincode/trusted-asset/`): 4 contracts (`AssetContract`, `GovernanceContract`, `IdentityContract`, `QueryContract`), `engine/` (coupon, servicing, consent/evidence/payment verification, units), composite-key schema (`keys/keys.go`), and deterministic `WriteResult` outputs **[Verified]** |
| **Identity, authz & signing** | Base MSP / X.509 channel identities and optional CA mode (`up -ca`, plain users only; custom certificate attributes / `ClientIdentity` not found) — `Chaincode Build Plan...:16` **[Inferred]** | App-level JWT (HS256) + 10-role RBAC (`backend/src/middleware/{authentication,authorization}.ts`, `config/permissions.ts:3-54`), on-ledger participant/issuer/signing-key registries (`IdentityContract`, `GovernanceContract`), participant Ed25519 signing over Go-canonical payloads passed in Fabric transient data (`backend/src/services/participant-signer.service.ts`, `lib/canonical/go-json.ts`) **[Verified]** |
| **Queries, history & events** | Key reads and bounded composite-key scans only; Yugabyte rich queries (`GetQueryResult`), key history (`GetAssetHistory`), and proven event replay from LP were not found — `Chaincode Build Plan...:17-18` **[Inferred]** | PostgreSQL read projections updated directly from commit results (`Asset`, `Holding`, `GovernanceController` read models), `AuditEvent` history table, Postgres `OutboxMessage` polling worker (`workers/main.ts:11-50`), and Postgres `LISTEN/NOTIFY` (`events/workflow-notifier.ts:8-30`). Chaincode event listener (`integrations/drunix/events.ts:1-12`) remains a TODO stub **[Verified]** |
| **External rails & UI** | Not supplied by Drunix | React 18 SPA (`frontend/`), PDF text extraction (`integrations/documents/extractor.ts`), simulated bank/payment rail (`integrations/payments/simulator.adapter.ts`), and fixture verifier (`integrations/verification/fixture-verifier.adapter.ts`) **[Verified]** |
