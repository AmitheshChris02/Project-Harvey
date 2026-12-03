# Phase 3 – API surface & integrations
Mount points: `backend/src/app.ts:30-46`. Auth column: JWT = `authenticate` (`middleware/authentication.ts:6-19`); perm = `authorize(...)` any-of (`authorization.ts:5-19`).

## 3.1 Inbound HTTP APIs [Verified from route files; handler internals read only where noted]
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

## 3.2 Outbound / integration calls
| Target | Protocol | Config | Auth | Timeouts/retry | Source |
|---|---|---|---|---|---|
| Drunix Fabric Lite Peer (Org1) | gRPC, Fabric Gateway (evaluate/endorse/submit/commitStatus) | `DRUNIX_PEER_ENDPOINT` (def `localhost:7051`), `DRUNIX_PEER_HOST_ALIAS`, `DRUNIX_PEER_TLS_CERT_PATH`, `DRUNIX_CHANNEL` (def `harvey`), `DRUNIX_CHAINCODE` (def `trusted-asset`), `DRUNIX_IDENTITIES_FILE` | TLS + per-identity X.509 cert/key (`governance`,`relay`,`checker`) from identities file | evaluate 5 s, endorse 15 s, submit 15 s, commit 30 s; no auto retry in adapter – retries by outbox worker (backoff `min(attempts*5s,60s)`) | `gateway.ts:14-37`, `gateway.adapter.ts:40-131`, `workers/main.ts:36-43` |
| Ledger emulator | HTTP JSON | `LEDGER_MODE=emulator`, `LEDGER_EMULATOR_URL` (def http://127.0.0.1:7545) | none seen | [Unknown] | `gateway.ts:17-19`, `emulator.adapter.ts` |
| PostgreSQL | Prisma + `pg` (LISTEN/NOTIFY) | `DATABASE_URL` | URL creds | pg connect timeout 5 s (notifier) | `config/prisma.ts`, `workflow-notifier.ts:20` |
| Payment provider ("paysim") | in-process simulator via `PaymentPort` (no network) | `PAYMENT_PROVIDER_ID`, `PAYMENT_PROVIDER_KEY_ID`, `CITI_AGENT_KEY_ID` | signed receipts (domains `harvey.payment-receipt.v1`, `harvey.servicing-receipt.v1`) | n/a | `simulator.adapter.ts:1-30` |
| Local filesystem | fs | `PRIVATE_DOCUMENT_DIR` (def `.private-documents`) | file mode 0600 | — | `storage.ts:5-29` |
Real bank/KYC/verifier APIs: not present; verification & payments are fixtures/simulators [Verified: `HARVEY_FIXTURE_VERIFIER`, `HARVEY_DEMO_SIGNING` gates in `registration.service.ts:20,~95`].
Declared in `.env.example` but with NO usage in `backend/src` (grep): `REDIS_URL`, `OIDC_ISSUER/AUDIENCE`, `OBJECT_STORAGE_*`; deps `ioredis`, `bullmq`, `express-rate-limit` unused. [Verified by grep: no matches]

## 3.3 Ledger transaction catalogue (chaincode `chaincode/trusted-asset/contract/*.go`)
- AssetContract: RegisterAsset, RecordVerification, AnchorValuation, RecordValuationDecision, OpenOffering, CloseOffering, CreateResaleListing, ReserveUnits, BeginReservationCancellation, CancelReservation, TransferReservedUnits, ConfirmPaymentReleased, TakeRecordDateSnapshot, MarkPaymentDue, RecordPayerFunding, PreparePayoutBatch, ApprovePayoutBatch, RecordPayoutStatus, CloseScheduledPayment, RedeemAsset
- GovernanceContract: BootstrapGovernance, ActivateDefinition, RegisterIssuerKey/RevokeIssuerKey, LinkClaimAlias, UpsertParticipant, ActivatePaymentProvider, RegisterPaymentAttestor/Revoke…, AssignPaymentSchedule
- IdentityContract: ReadCallerIdentity, RegisterParticipantSigningKey, RevokeParticipantSigningKey
- QueryContract: ReadAsset, ReadClaimAsset, ReadHolding, ReadOffering, ReadOperationResult, ReadPaymentSchedule, ReadPayoutBatch, ReadRegistrationResult, ReadScheduledPayment, ReadSettlement, ReadSnapshot
Backend call sites: RegisterAsset `workers/register-invoice.ts:122-123`; ReadRegistrationResult `:91`; RecordVerification `payer.routes.ts:60`,`citi-invoices.routes.ts:74`; AnchorValuation `citi-invoices.routes.ts:119`; RecordValuationDecision `post-valuation.routes.ts:80`; AssignPaymentSchedule `:133` (GovernanceContract); OpenOffering `financing.service.ts:223`; CloseOffering `:269`; CreateResaleListing `:628`; Reserve/Transfer/Fence/Cancel/Confirm `settlement.service.ts:96,116,133,144,164`; servicing fns `servicing.service.ts:101,130,190,243,269,305,345,361`. Chaincode source for function semantics not read in depth [Inferred from names].

## 3.4 Async / messaging
- No MQ/Kafka/Redis queue [Verified by grep]. Async = Postgres **outbox table** `OutboxMessage` polled by worker (`outbox.repository.ts:6-25`, `workers/main.ts:11-50`; `prisma/schema.prisma:627`). Job types: EXTRACT_INVOICE, VERIFY_INVOICE, REGISTER_INVOICE, REGISTER_BOND, SETTLEMENT_ADVANCE, servicing: SNAPSHOT, DUE, COLLECTION, PREPARE, PAYOUT, CLOSE, REDEEM (`servicing.service.ts:23`). Payload schemas: zod in each handler (e.g. `workers/extract.ts:10`).
- Postgres NOTIFY channel `harvey_submission_changes` (`workflow-notifier.ts:8-17`) → `/api/workflow-events`.
- Fabric chaincode events: listener is a TODO stub (`integrations/drunix/events.ts:3-7`) [Verified]. `chaincode/.../events/events.go` emits events [Inferred]; nobody consumes.

## 3.5 Data stores
- PostgreSQL via Prisma (`backend/prisma/schema.prisma`, 40+ models incl. User/Organization/Role, Asset, BusinessTransaction, LedgerTransaction, SettlementWorkflow, MarketplaceListing/Order, AssetSubmission/Version/Evidence, Valuation*, Holding, PurchaseConsent, Payment*, Simulator*, ScheduledPayment, Snapshot*, CollectionReceipt, PayoutBatch/Item, OutboxMessage, FinancingRequest/Response, AuditEvent). Role: off-chain projection/cache of ledger state + app data. Accessed by all services.
- Fabric world state (channel `harvey`, chaincode `trusted-asset`) – system of record for asset/holding state [Inferred from design; ledgerState/ledgerVersion mirrored in `Asset`].
- Local FS document store. Redis/S3: configured only, unused.
- Drunix backing DB (YugabyteDB?) [Inferred from `scripts/fix-yugabyte.sh`; Unknown].

## 3.6 Third-party / secrets sourcing
All via env (`backend/.env.example`): `JWT_SECRET` (fallback literal default in code `authentication.ts:4` – value not reproduced), `DATABASE_URL`, Fabric identity file/paths, `HARVEY_DEMO_PASSWORD`, `HARVEY_DEMO_KEY_DIR`. No secret manager integration found.
