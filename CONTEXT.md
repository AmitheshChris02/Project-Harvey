# Project Harvey — Conversation Context

## Drunix Network Setup

Project Harvey uses a Drunix (Hyperledger Fabric fork by NPCI) blockchain network running in WSL Ubuntu. The network is already fully set up with:
- Channel: `harvey`
- Chaincode: `trusted-asset` v1.3 sequence 2
- Participants admitted: steelco, tata, chennai, investor, citi, hdfc
- Signing keys enrolled
- Asset definitions activated: INVOICE/GST_IRN, MUNICIPAL_BOND/SEBI_ISIN

---

## Frontend-Backend-Drunix Integration

The primary task was to wire the frontend to the backend (Express APIs) and ensure the backend invokes real Drunix RPC calls. This involved a complete rewrite of `api-client.ts` and multiple frontend components to match actual backend endpoint shapes.

---

## Files and Code Summary

### `frontend/src/services/api-client.ts`
Completely rewritten. Removed all mock-backed methods. Added typed methods matching real backend routes:
- `api.payerInvoices()`, `api.payerDecision()`, `api.citiVerify()`, `api.citiValuate()`, `api.valuationDecision()`
- `api.createFinancingRequest()`, `api.listFinancingRequests()`, `api.respondToFinancingRequest()`, `api.listFinancingResponses()`, `api.selectFinancingResponse()`
- `api.listings()`, `api.buyUnits(offeringId, units)`, `api.myHoldings()`, `api.myOrders()`
- `api.verificationQueue()`, `api.uploadInvoice(formData)`, `api.getSubmission()`, `api.verifySubmission()`, `api.challengeSubmission()`, `api.attestSubmission()`

All amounts are strings (minor units). Added types: `BackendAsset`, `PublicListing`, `Holding`, `FinancingRequest`, `Submission`.

### `frontend/src/features/marketplace/MarketplacePage.tsx`
Rewritten to use `api.listings()` → `GET /api/marketplace/listings`. Renders `PublicListing` shape with `faceValueMinor` as string.

### `frontend/src/features/marketplace/InvoiceTokenDetail.tsx`
Rewritten to load listing by assetId, pass `offeringId/availableUnits/unitPriceMinor` to `PurchaseWizard`.

### `frontend/src/features/purchase/PurchaseWizard.tsx`
Rewritten with props `offeringId: string`, `availableUnits: string`, `unitPriceMinor: string`. Calls `api.buyUnits(offeringId, String(qty))`.

### `frontend/src/features/validation/payer/InvoicesToReview.tsx`
Uses `api.payerInvoices()` → `GET /api/invoices/payer`, filters on `ledgerState === 'AWAITING_PAYER_ACKNOWLEDGEMENT'`.

### `frontend/src/features/validation/payer/InvoiceReviewDetail.tsx`
Uses `api.invoiceDetails(id)` + `api.payerDecision(id, decision, ledgerVersion)` → `POST /api/invoices/payer/:id/decision`.

### `frontend/src/features/validation/custodian/ValidationQueue.tsx`
Uses `api.verificationQueue()` → `GET /api/operations/verification` + `api.citiVerify()` → `POST /api/assets/custodian/:id/verification`.

### `frontend/src/features/portfolio/PortfolioPage.tsx`
Uses `api.myHoldings()` → `GET /api/me/holdings`. Handles string unit values.

### `frontend/src/features/transactions/TransactionsPage.tsx`
Uses `amountMinor` (string), correct ledger state names (`VALID`, `IN_FLIGHT`).

### `frontend/src/features/dashboard/OrgDashboard.tsx`
Uses only `api.transactions()` (removed `api.assets()` which had no list endpoint).

### `frontend/src/features/dashboard/IndividualDashboard.tsx`
Uses `api.myHoldings()` + `api.transactions()`.

### `frontend/src/features/offers/IncomingOffers.tsx`
Uses `api.listFinancingRequests(scope)` for CITI_BUYER/BANK_FINANCIER roles.

### `frontend/src/features/offers/OfferDetail.tsx`
Uses `api.listFinancingResponses()` + `api.respondToFinancingRequest()` + `api.selectFinancingResponse()`.

### `frontend/src/features/offers/SendOfferForm.tsx`
Uses `api.createFinancingRequest()` with route/units/expiry.

### `frontend/src/features/invoice/upload/InvoiceUpload.tsx`
Rewritten to POST `FormData` to `api.uploadInvoice(fd)` → `POST /api/invoices/submissions` (multipart). Returns `submissionId` via `onUploaded` callback.

### `frontend/src/features/invoice/wizard/InvoiceWizard.tsx`
Rewritten to 2-step wizard: Upload → SubmissionTracker. Passes `submissionId` (not `File`) to next step.

### `frontend/src/features/invoice/wizard/SubmissionTracker.tsx`
New file. Polls `api.getSubmission(id)` every 2s while in processing states. Drives `VERIFY` → `api.verifySubmission()` and `SIGN` → `api.challengeSubmission()` + `api.attestSubmission(demo=true)`. Shows allowed actions from backend response.

### `backend/src/controllers/operations.controller.ts`
Rewritten from returning empty arrays to real Prisma queries:
- `getVerificationQueue` → assets in `AWAITING_CUSTODIAN_VERIFICATION`/`AWAITING_VALUATION`
- `getSettlements` → active settlement workflows
- `getServicing` → open scheduled payments
- `getReconciliation` → in-flight ledger transactions

### `backend/src/integrations/drunix/gateway.ts`
Singleton `getGatewayConnection()`. Uses `GatewayLedgerAdapter` (real Drunix) when `LEDGER_MODE !== 'emulator'`, reads from `DRUNIX_IDENTITIES_FILE` and `DRUNIX_PEER_TLS_CERT_PATH`.

### `backend/src/integrations/drunix/gateway.adapter.ts`
`GatewayLedgerAdapter` — connects to Drunix peer via gRPC, one Gateway per signing identity (governance/relay/checker), implements `evaluate()` and `submit()` with full commit tracking.

### `backend/src/workers/main.ts`
Worker process handling: `EXTRACT_INVOICE`, `VERIFY_INVOICE`, `REGISTER_INVOICE`, `REGISTER_BOND`, `SETTLEMENT_ADVANCE`, and all servicing handlers.

### `backend/src/workers/register-invoice.ts`
Calls `AssetContract.RegisterAsset` on Drunix with `registrationProof` transient data. Handles idempotent retry via `QueryContract.ReadRegistrationResult`.

### `backend/src/services/settlement.service.ts`
Full DvP state machine: CREATED → HELD → RESERVED → TRANSFERRED → RELEASED → COMPLETED. Calls `ReserveUnits`, `TransferReservedUnits`, `ConfirmPaymentReleased` on Drunix.

### `backend/src/services/asset-action.service.ts`
`executeAssetAction()` — signs with participant key, submits to `AssetContract` via `submitTracked()`, projects result to PostgreSQL.

### `backend/src/services/ledger-call.service.ts`
`submitTracked()` — creates `BusinessTransaction` + `LedgerTransaction`, calls `ledger.submit()`, handles VALID/REJECTED/UNKNOWN outcomes.

### `backend/src/app.ts`
Route mounts:
- `/api/invoices/submissions`
- `/api/invoices/payer`
- `/api/assets/custodian`
- `/api` (post-valuation routes)
- `/api/assets`
- `/api/invoices`
- `/api/bonds/submissions`
- `/api/operations`
- `/api/transactions`
- `/api/workflow-events`

### `backend/docs/` (planning documents)
- **Blueprint**: Full architecture. 45 chaincode functions, full state machines, DvP orchestration, data model, 10 vertical slices. Ledger authoritative for ownership/holdings/state; PostgreSQL for workflow/projections. Registry-first identity. Single AND endorsement policy.
- **Chaincode Build Plan**: Drunix-specific corrections. No `GetQueryResult`/`GetHistoryForKey`. Events optional. Docker Engine 28 required.
- **invoice_flow.md**: Upload through valuation decision. Defines `HARVEY_RAIL_STATEMENT_V1` wire format, `RegisterAsset`, `RecordAttestation`, `AnchorValuation`, `DecideValuation` types.
- **post-valuation-financing-and-maturity.md**: Financing request/response schema, DvP payment ordering, maturity/payout flow, Citi Operations endpoints.

---

## Key Insights

- The Drunix network is already running. `LEDGER_MODE` env var controls gateway vs emulator. Real network uses `DRUNIX_IDENTITIES_FILE` (`.drunix-identities.json`) with Windows UNC paths to WSL crypto material.
- The backend has **NO `/api/assets` list endpoint** — only `GET /api/assets/:id` (single asset). The frontend must never call a list-all-assets endpoint.
- All money amounts travel as **strings (minor units / paise)**. Unit counts are also strings. The frontend must divide by 100 for display.
- `registration.service.ts` is hardcoded for `steelco` as originator and `tata` as payer for the demo. `HARVEY_DEMO_SIGNING=true` enables demo signing. `HARVEY_FIXTURE_VERIFIER=true` enables the mock verifier.
- The worker process (`workers/main.ts`) must be running separately from the API server for invoice registration and settlement to work. `npm run dev` starts both via the root `package.json`.
- TypeScript compiles cleanly (exit 0) for both frontend and backend after all changes. Pre-existing backend errors (busboy types, pg types, pdf-parse) are unrelated to the integration work.
- `SubmissionTracker` uses `demo: true` in `attestSubmission` — requires `HARVEY_DEMO_SIGNING=true` in backend `.env` and only works for `steelco` originator with `steelco-signing` key.

---

## Not Yet Implemented (planned in blueprint)

- Secondary market
- Pledge flow
- Discrepancy queue
- Controllable clock
- KYC port
- Governance UI
- Maker-checker approval UI
