# Phase 2 – Component inventory
All paths under repo root of branch snapshot. Boundary: EXT = externally facing (HTTP), INT = internal.

## Frontend (`frontend/`) [Verified]
| Component | Location | Responsibility | Depends on | Boundary |
|---|---|---|---|---|
| App router / guards | `frontend/src/app/router.tsx:33-65`, `components/routing/ProtectedRoute.tsx` | Routes: landing, login/signup, dashboard, marketplace, portfolio, transactions, invoices (originator), bonds (originator), governance/admin (governance roles) | AuthContext | EXT (browser) |
| AuthContext | `frontend/src/contexts/AuthContext.tsx:53,89,113` | Login/register via `/api/auth/*`; persists session in localStorage (`tasr-token`/`tasr-user`) | backend | EXT |
| api-client | `frontend/src/services/api-client.ts:18-28,268-270` | fetch wrapper, base `VITE_API_BASE_URL` (default http://localhost:3001), adds `Authorization: Bearer`; mock switch `VITE_USE_MOCK` (:7) | backend | EXT |
| Feature modules | `frontend/src/features/{invoice,bond,marketplace,purchase,offers,portfolio,validation,governance,profile,notifications,transactions,dashboard}` | UI wizards/pages | api-client | EXT |
| usePolling | `frontend/src/hooks/usePolling.ts` | client polling [Inferred: used for status refresh] | api-client | INT |

## Backend API (`backend/src/`) [Verified unless tagged]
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

## Chaincode (`chaincode/trusted-asset/`) [Verified: `main.go:11-27`]
Contracts registered: `AssetContract`, `GovernanceContract` (bootstrap identity from `HARVEY_BOOTSTRAP_IDENTITY`), `IdentityContract`, `QueryContract`. Packages: `contract/` (tx fns), `engine/` (coupon, servicing, payment/consent/evidence verification, units), `model/`, `keys/`, `events/`, `authz/`. Functions enumerated in phase-3.

## Dev tool: `tools/ledger-emulator/main.go:41-107` – HTTP emulator (POST /submit, /evaluate, GET /tx/{id}, /identities, admin clock/fault/reset) running the same chaincode contracts [Inferred from `stub.go`/`ledger.go` names].
