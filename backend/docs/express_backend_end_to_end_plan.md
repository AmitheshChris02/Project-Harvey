# Harvey Express backend, end to end, on the current ledger contracts

> **New to this branch? Start with [HANDOFF.md](HANDOFF.md).** It says what is built, what is verified, what to set in `.env`, and which sections of this plan matter for your role. This file is the full design and build record. Section 0 and the progress log were written to resume an automated build session; all phases are complete.

Build plan for the branch `feature/express_backend_end_to_end`. Written so a fresh session can resume from this file alone.

Sources of truth, in priority order:

1. The Go chaincode in `chaincode/trusted-asset` (do not change contract behaviour; this plan only adds a separate emulator module).
2. `backend/docs/planning_and_integration/invoice_express_backend_plan.md` and `invoice_flow.md`.
3. `backend/docs/Chaincode Build Plan and Architecture Corrections (Drunix facts applied).md`.

Where this plan deviates from 2 or 3, the reason is stated in section 2.

---

## 0. Resume protocol (read first in a new session)

1. `git branch --show-current` must print `feature/express_backend_end_to_end`. If not, run section 1.
2. Read the progress tracker below. The first unchecked phase is the current one. Inside a phase, check which listed files already exist before writing anything.
3. Run the phase's exit checks for every phase marked done. Fix regressions before continuing.
4. Update the tracker (tick boxes, add a dated line to the log) at the end of every phase.

Prompt to paste into a new session:

> Read `backend/docs/express_backend_end_to_end_plan.md`, follow its resume protocol, and continue building from the first unfinished phase.

### Progress tracker

| Phase | Scope | Status |
| --- | --- | --- |
| P0 | Branch, dependencies, config loader, test infrastructure | [x] |
| P1 | Go ledger emulator + golden canonical-bytes fixtures | [x] |
| P2 | Core libraries: canonical JSON, Ed25519, money, errors, idempotency v2, audit v2, outbox, workflow events | [~] all done except `middleware/idempotency.ts` (do it in P5 with the first new route) |
| P3 | Prisma schema, migration, seed (participants, keys, balances) | [x] |
| P4 | Ledger layer: port, emulator adapter, Gateway adapter, tracker, contract wrappers, bootstrap script | [x] (governance HTTP status endpoint moved to P11) |
| P5 | Invoice intake: upload, extract, review, verify, sign, register | [x] (bond intake also done early: `uploadBond`, bond draft validation, coupon schedule) |
| P6 | Gates: payer, custodian, valuation, valuation decision | [x] |
| P7 | Payment simulator + offerings (PUBLIC, SINGLE) + close | [x] |
| P8 | Purchases, quotes, settlement, cancellation, expiry, resale | [x] (expiry is `PurchaseService.expire()`; the scheduler that calls it is P9) |
| P9 | Servicing: schedule, snapshot, due, collection, payout, close, redeem | [x] |
| P10 | Municipal bond intake on the same rail | [x] |
| P11 | Read APIs, operations, governance, SSE, legacy guard, Swagger | [x] |
| P12 | Full end-to-end script, hardening, docs | [x] backend done: e2e scripts pass on the emulator; README + .env.example updated; start.bat emulator step verified from a path with spaces. Drunix deployment is out of scope for the backend owner (gateway mode written, run by the network team) |

Log (append one line per session: date, phase, what finished, what is next):

- 2026-11-28: plan written. Next: P0.
- 2026-11-28: P0 done (deps, config/env.ts, jest projects unit/integration, lib/http, request-id; old drunix stubs deleted; swagger duplicate key merged). P1 done (tools/ledger-emulator: go test green, 31 golden fixtures at backend/src/__tests__/fixtures/golden). P2 lib/canonical, lib/crypto, lib/money, lib/time, lib/ids, lib/ledger/{errors,patterns} done with 62 unit tests green. Next: P3 schema, then the rest of P2.
- 2026-11-28: P3 done: migration `prisma/migrations/20261128120000_express_backend_e2e` (generated with `prisma migrate diff`, since `migrate dev` refuses non-interactive shells; raw SQL partial index + checks appended). Applied to `tasr_test` only. **`tasr_dev` untouched**: it has 2 extra applied migrations from another branch (`citi_operations_governance`, `servicing_controls`), so it needs `npx prisma migrate reset` (user decision) before use. Catalog in `src/config/ledger-catalog.ts`; rail seed in `src/seed/rail-seed.ts` (hooked into prisma/seed.ts); dev keys `src/config/dev-keys.ts` + `scripts/gen-dev-keys.ts`. Added role CITI_VALUATION, users citival@ and citichecker@, signup restriction (D12).
- 2026-11-28: P4 done: `src/ports/ledger.port.ts`, `integrations/drunix/{emulator.adapter,gateway.adapter (lazy-loaded; fabric-gateway is ESM-heavy),identities,calls,types}.ts`, `services/ledger-operation.service.ts` (INTENT→SUBMITTED→COMMITTED/INVALID/UNKNOWN, replay reconcile, commit/reject handler registry), `repositories/{outbox,workflow-event}.repository.ts`, `workers/runner.ts` (JobRegistry, drainOutbox), `container.ts`, `services/registry.ts` (empty, extend per phase), `services/governance-ledger.service.ts`, `scripts/ledger-bootstrap.ts`. Bootstrap verified live against emulator (TS signatures accepted by Go). Integration harness `__tests__/helpers/{global-setup,global-teardown,context}.ts`; `integration/ledger-tracker.int.test.ts` 10/10 green. Design change: LedgerOperation.transientRefs stores the transient payloads base64 (signatures/proofs only, never private keys). Next: P5.
- 2026-11-29: P5 done. New: `ports/intake.ports.ts`, `integrations/documents/{local-storage,pdf-extractor}.adapter.ts`, `lib/pdf/{simple-pdf,text}.ts` (own stream-walking text extractor; pdf-parse 1.1.1 / pdf.js 1.10 rejected valid PDFs, kept only as fallback), `integrations/verification/fixture-verifier.adapter.ts` (lookupReference then attest = signs statement), `integrations/wallet/demo-wallet.adapter.ts`, `domain/{claim,schedule.rules,submission.state}.ts`, `services/{challenge,submission}.service.ts`, `middleware/{idempotency,legacy-guard}.ts`, `lib/http/{actor,validate}.ts`, `routes/{submissions,rail}.routes.ts`, `app.ts` now `createApp(container)`, `server.ts` builds container. Error handler maps AppError/Multer/InvalidTransition/QuantityError to the ErrorBody shape. Tests: `__tests__/helpers/actors.ts`, `integration/intake.int.test.ts` 13/13 green; unit 66/66. Rail routes run before legacy routers; GET /operations/:id falls through for non-UUIDs. Next: P6 (generic asset-action service: challenge over harvey.asset-action.v1 payload, approval → LedgerOperation; actions PAYER_DECISION, CUSTODIAN_DECISION, RECORD_VALUATION, VALUATION_DECISION; P7/P8 add OPEN_OFFERING, CLOSE_OFFERING, CREATE_RESALE to the same registry).
- 2026-11-29: P6 done + P7 offerings. `services/asset-action.service.ts` (one challenge/approval flow for PAYER_DECISION, CUSTODIAN_DECISION, RECORD_VALUATION, VALUATION_DECISION, OPEN_OFFERING, CLOSE_OFFERING, CREATE_RESALE; records AssetAttestation/ValuationRecord/ValuationDecision/Offering; commit + reject handlers), `services/projection.service.ts` (PROJECTION_REFRESH job: ReadAsset/ReadOffering/ReadHolding/ReadSettlement/ReadScheduledPayment → projections), `domain/offering.rules.ts`, `routes/asset-actions.routes.ts` (GET /assets/:id/ledger, GET /assets/:id/offering-preview, POST /assets/:id/challenges, POST /assets/:id/{attestations,valuations,valuation-decisions,offerings,resale-listings}, POST /offerings/:id/close). `integration/gates-offerings.int.test.ts` 10/10. Next: payment simulator (sim tables exist), purchases (PUBLIC consent + SINGLE quotes), settlement saga, cancellation, expiry; then servicing.
- 2026-11-29: P7 + P8 done. `ports/payment.port.ts`, `integrations/payments/simulator.adapter.ts` (Sim* tables, Serializable tx, idempotent per key, signs payment and servicing receipts; also `collect`/`payout` for P9), `services/purchase.service.ts` (PUBLIC purchase consent, SINGLE quote + seller sale approval, saga RESERVED→HOLD_PENDING→TRANSFER_PENDING→RELEASE_PENDING→RELEASED_PENDING_CONFIRM→COMPLETED; hold failure → CANCEL_PENDING (no-hold receipt); transfer rejected after hold → CANCEL_REQUIRED, buyer-signed BeginReservationCancellation → cancelHold → CancelReservation; cancel refused while a TransferReservedUnits op is in flight; `expire()`), `routes/purchases.routes.ts` (GET /offerings, GET /offerings/:id, POST /offerings/:id/purchases, /purchases/:id/confirm, GET /purchases/:id, /offerings/:id/quotes, /quotes/:id/{confirm,challenges,decision}, GET /settlements/:id, /settlements/:id/{cancel-challenges,cancel}, GET /holdings). `integration/settlement.int.test.ts` 12/12. **All integration suites: 45/45 green.** Next: P9 servicing (services/servicing.service.ts + scheduler tick + routes /assets/:id/servicing, /operations/collections, /operations/payouts/:assetId/:paymentId/{prepare,approve}, /operations/servicing/tick; maker = relay identity, checker = checker identity + different user).
- 2026-11-29: P9 + P10 done. `services/servicing.service.ts` (tick(asOf) → TakeRecordDateSnapshot / MarkPaymentDue with deterministic op IDs, fresh ID after a rejection; collect → simulator COLLECTION receipt → RecordPayerFunding; prepare (relay) / approve (checker identity, different user, digest check) → PAYOUT_EXECUTE per item → RecordPayoutStatus → CloseScheduledPayment → RedeemAsset; retryFailed; failNextPayoutFor test hook), `routes/servicing.routes.ts` (GET /assets/:id/servicing, POST /operations/collections, /operations/payouts/:a/:p/{prepare,approve,retry}, /operations/servicing/tick {asOf?}, /operations/dev/clock), `services.ledgerClock()`. Bond flow tested end to end. `integration/servicing.int.test.ts` 5/5. **Totals: unit 66/66, integration 50/50.** Next: P11 (governance ledger routes, SSE /workflow-events, ops ledger-operations + discrepancies, wallet sign, workers/main.ts process, swagger) then P12 (start.bat, README, e2e scripts, .env.example).
- 2026-11-29: P11 done. `routes/platform.routes.ts` (GET /governance/ledger/status, POST /governance/ledger/{bootstrap,claim-aliases,keys/:keyId/revoke}, GET /operations/ledger-operations, POST /operations/ledger-operations/:id/reconcile, GET/POST /operations/discrepancies[/:id/resolve], GET /workflow-events SSE with Last-Event-ID, POST /wallet/sign), `workers/main.ts` (outbox loop + scheduler interval), `config/swagger.rail.ts` merged in `config/swagger.ts`. `integration/platform.int.test.ts` 7/7. **Totals: unit 66/66, integration 57/57.** Next: P12 (scripts/e2e-invoice.ts + e2e-bond.ts against running emulator + API + worker on a separate `tasr_e2e` DB, start.bat, README, .env.example).
- 2026-11-29: P12 partial. `scripts/{e2e-lib,e2e-invoice,e2e-bond}.ts` both pass against separate API (:3011) + worker + emulator (:7545) processes on DB `tasr_e2e` (emulator only, not Drunix). start.bat: builds/starts emulator with persisted state (`tools/ledger-emulator/.state/`), `prisma migrate deploy` (no more `db push --accept-data-loss`/`--force-reset`), keys:dev, seed, ledger:bootstrap; root `npm run dev` now also starts the worker. Remaining: README + .env.example (LEDGER_MODE, DRUNIX_IDENTITIES_FILE, etc.), run start.bat once, and the Drunix gateway-mode run (needs drunix submodule checkout, network up, `deployCCAAS` or a way to set HARVEY_BOOTSTRAP_IDENTITY, `config/drunix-identities.json` with governance/relay/checker certs).
- 2026-11-29: P12 closed for the backend. README (prereqs, rail section, tests, manual setup, troubleshooting) and backend/.env.example (every env.ts variable) rewritten. Integration global-setup now refuses to reset a DATABASE_URL_TEST whose name does not end in _test. start.bat waits use ping instead of timeout. Re-verified: tsc clean, build OK, unit 66/66, integration 57/57. Drunix work (WSL clone at ~/drunix, images npcioss/drunix-{peer,orderer,vscc}:1.0.0 pulled) stopped: chaincode deployment belongs to another owner.
- Run integration tests: Docker `tasr-postgres` running, then `DATABASE_URL_TEST=postgresql://postgres:password@127.0.0.1:5432/tasr_test npx jest --selectProjects integration --runInBand` (global setup builds `tools/ledger-emulator/bin/ledger-emulator.exe` and starts it on :7546).
- Note: Go is at `C:\Program Files\Go\bin`; in Git Bash run `export PATH="$PATH:/c/Program Files/Go/bin"` first. Emulator go.mod pins genproto to the chaincode's version (copy of chaincode go.sum) to avoid an ambiguous import.

---

## 1. Branch commands

```bash
cd "c:/Users/ASUS/Downloads/PROJECT HARVEY/Project-Harvey"
git checkout feature/backend_planning_integration
git pull --ff-only            # skip if there is no upstream
git checkout -b feature/express_backend_end_to_end
git branch --show-current     # feature/express_backend_end_to_end
```

Uncommitted edits (for example `backend/.env.example`) move to the new branch with `checkout -b`. Commit only when the user asks.

Toolchain verified on 2026-11-28: Node v24.22.3, npm 11.19.1, Go 1.27.4 at `C:\Program Files\Go\bin\go.exe`. Backend Jest suites passed (7/16). `go vet` clean, `go test ./...` green in `chaincode/trusted-asset`. npm 11 skips install scripts, so always run `npx prisma generate` after `npm install`.

---

## 2. Scope and decisions

### In scope

Every chaincode function in `chaincode/trusted-asset/contract` is reachable from Express through a typed wrapper, a tracked ledger operation and, where a person acts, an HTTP endpoint:

- Governance and identity: bootstrap, participants, signer, issuer and payment keys, definitions, payment provider, claim aliases, schedule assignment.
- Asset: RegisterAsset, RecordVerification (payer and custodian gates), AnchorValuation, RecordValuationDecision.
- Offering: OpenOffering (PUBLIC, SINGLE), CloseOffering, CreateResaleListing (PUBLIC, SINGLE).
- Settlement: ReserveUnits, BeginReservationCancellation, CancelReservation, TransferReservedUnits, ConfirmPaymentReleased.
- Servicing: TakeRecordDateSnapshot, MarkPaymentDue, RecordPayerFunding, PreparePayoutBatch, ApprovePayoutBatch, RecordPayoutStatus, CloseScheduledPayment, RedeemAsset.
- Queries: ReadAsset, ReadClaimAsset, ReadRegistrationResult, ReadOperationResult, ReadHolding, ReadOffering, ReadSettlement, ReadPaymentSchedule, ReadScheduledPayment, ReadSnapshot, ReadPayoutBatch, ReadCallerIdentity.

### Out of scope

- Primary auctions (deferred in the docs and absent from the chaincode).
- Halt, pledge, dispute-revoke flows (not in the chaincode).
- Frontend changes. Existing frontend routes keep working (D9).
- A production payment provider or GST portal. Both are simulated behind ports.

### Decisions

| ID | Decision | Reason |
| --- | --- | --- |
| D1 | **Lookup before sign.** The source check (verifier adapter) runs after review and before SteelCo signs. SteelCo signs the final `RegistrationStatement`, then the issuer adapter co-signs the same bytes. | `RegistrationStatement` contains `verifiedReference` (the IRN), which only the verifier knows, and both signatures cover identical bytes (`engine/statement.go`). The Express plan's sign-then-verify order cannot produce a valid proof. A verifier mismatch still returns the submission to review. |
| D2 | **Relay model.** The backend submits every transaction. Each ledger participant's `registrarIdentity` is the backend's `relay` Fabric identity. `ORG-CITI` also lists the `checker` identity in `additionalRelays`. | Chaincode authorizes `participant.RegistrarIdentity == caller` or `AdditionalRelays` (`contract/lifecycle.go`, `reservation.go`). `ApprovePayoutBatch` requires a caller different from the maker. |
| D3 | **Three Fabric identities**: `governance` (bootstrap admin), `relay` (all business writes), `checker` (second payout approver). Names map to cert/key files via config. | `GOV~admin` is a single caller; maker/checker needs a second caller. |
| D4 | **Business consent by Ed25519 signatures** over the exact domain-prefixed bytes the chaincode verifies. A **demo wallet** (dev only, `DEMO_WALLET_ENABLED=true`) holds seeded users' private keys and signs challenges on request. Real clients can instead return their own signature. | No browser wallet exists. The chaincode only verifies signatures; it does not care where they were produced. |
| D5 | **Ledger emulator** for development and integration tests: a Go HTTP server in `tools/ledger-emulator` that runs the real `trustedasset/contract` package in-process with a buffered, serial world state. | Tests then exercise the real contract rules without Docker or Drunix. The real Gateway adapter is used against Drunix. |
| D6 | **Reconciliation by replay.** Every chaincode write is replay-safe (operation receipts, consent digests, proof hashes, existing-record returns). An UNKNOWN outcome is resolved by re-submitting the identical request, after `ReadOperationResult` where available. | Avoids depending on commit-status queries, which the build plan marks unproven on Lite Peers. |
| D7 | **PostgreSQL outbox** with a polling worker process (`FOR UPDATE SKIP LOCKED`, leases). BullMQ/ioredis stay unused. | Express plan section "Worker and adapter contracts". |
| D8 | **Money and units are bigint** in Postgres (`BigInt`), `bigint` in TypeScript, decimal strings on HTTP and on the ledger. No floats in new code. | Chaincode uses canonical decimal strings parsed to int64. |
| D9 | **Legacy routes stay** (`/api/invoices` create/acknowledge/verify/offer/accept, bonds, marketplace) for the existing frontend, but cannot touch assets that have a ledger registration (`Asset.ledgerVersion != null`): they return 409 `LEGACY_ROUTE_DISABLED_FOR_LEDGER_ASSET`. Controlled by `LEGACY_ROUTES_ENABLED` (default `true`). | Express plan: prevent legacy handlers from bypassing signatures and commits. |
| D10 | **Ledger participant IDs** are readable codes stored on `Organization.ledgerParticipantId` (`ORG-STEELCO`, `ORG-TATA`, `ORG-CITI`, `ORG-HDFC`, `ORG-CHENNAI`, `ORG-PRIYA`, `ORG-IRP`, `ORG-PAYSIM`). | Stable IDs that satisfy the chaincode's reference pattern and read well in logs. |
| D11 | **Schedules are part of the registration statement** (single PRINCIPAL payment for invoices; INTEREST payments plus final PRINCIPAL for bonds). `AssignPaymentSchedule` is wired for legacy assets only. | `RegisterAsset` validates and stores `statement.Schedule`; servicing needs a schedule. |
| D12 | **Signup no longer grants privileged roles.** `POST /api/register` may only create `PUBLIC_INVESTOR` accounts unless `ALLOW_OPEN_ROLE_SIGNUP=true` (dev). | Express plan: roles come from governance, not the caller. |
| D13 | Migrations via `prisma migrate dev` (partial unique index needs raw SQL). `start.bat` switches from `db push` to `migrate deploy`. Existing dev databases are reset once with `npx prisma migrate reset`. | `db push` cannot create the partial index. |

---

## 3. Ledger contract reference (must match the Go code exactly)

### 3.1 Contract names and call shape

Chaincode name `trusted-asset`, channel `mychannel`. Contracts are registered under their Go type names: `AssetContract` (default), `GovernanceContract`, `IdentityContract`, `QueryContract`. Gateway: `network.getContract('trusted-asset', '<ContractName>')`. Emulator: same names.

Argument rules (contractapi v2):

- A struct parameter is one JSON string argument. Send exactly the struct's JSON fields; metadata rejects unknown fields. Fields without `metadata:",optional"` are required even when empty, so always send them (for example `expectedLedgerVersion`, `fixedUnits`).
- A `string` parameter is sent raw (not JSON-quoted).
- Multiple parameters are multiple arguments in order.
- Functions that return only `error` return an empty payload on success.
- Verified in `fabric-contract-api-go/v2@v2.2.0` source: function name is `<Contract>:<Function>` (split on the last `:`), struct schemas set `additionalProperties: false`, anonymous embedded structs are flattened into the parent schema, and only fields tagged `metadata:",optional"` may be absent. `fabric-chaincode-go/v2` has no `shimtest`, so the emulator implements its own stub.
- Errors come back as the message text. Extract the code with `/ERR_[A-Z0-9_]+/`. Non-coded messages (JSON or metadata errors) map to `ERR_CHAINCODE_INPUT`.

### 3.2 Function catalog

`B` = `AssetOperation` = `{operationId, assetId, expectedLedgerVersion}` (flattened first in every request that embeds it). `W` = `WriteResult` = `{operationId, assetId?, ledgerVersion, state, recordId}`. Transient keys are exact.

| Contract.Function | Args | Transient | Caller rule | Result | Replay behaviour |
| --- | --- | --- | --- | --- | --- |
| GovernanceContract.BootstrapGovernance | none | | caller == bootstrap identity | none | `ERR_ALREADY_BOOTSTRAPPED` once done (treat as success if caller is that admin) |
| GovernanceContract.UpsertParticipant | Participant `{financialInstitution?, additionalRelays?, id, admitted, registrarIdentity}` | | governance | none | overwrite, idempotent |
| IdentityContract.RegisterParticipantSigningKey | KeyRequest `{key:{id,ownerId,publicKeyBase64,revoked:false}, proofOfPossession}` | | governance; owner admitted | none | `ERR_KEY_EXISTS` → success if the public key matches the seeded one |
| IdentityContract.RevokeParticipantSigningKey | keyId | | governance | none | idempotent |
| GovernanceContract.RegisterIssuerKey / RegisterPaymentAttestor | KeyRequest (proof ignored, send `""`) | | governance | none | `ERR_KEY_EXISTS` → success |
| GovernanceContract.RevokeIssuerKey / RevokePaymentAttestor | keyId | | governance | none | idempotent |
| GovernanceContract.ActivatePaymentProvider | keyId | | governance | none | idempotent |
| GovernanceContract.ActivateDefinition | Definition (3.5) | | governance | none | `ERR_DEFINITION_VERSION` when already active → success in bootstrap |
| GovernanceContract.LinkClaimAlias | alias ClaimReference, canonical ClaimReference | | governance | none | `ERR_CLAIM_ALIAS_CONFLICT` |
| GovernanceContract.AssignPaymentSchedule | ScheduleAssignment `{assetId, schedule, keyId}` | `scheduleApproval` = Signature JSON | governance; originator signs | none | `ERR_SCHEDULE_ALREADY_SET_OR_ASSET_MISSING` |
| AssetContract.RegisterAsset | RegisterAssetRequest | `registrationProof` (≤256 KiB) | relay of originator | W, state AWAITING_PAYER_ACKNOWLEDGEMENT or AWAITING_CUSTODIAN_VERIFICATION | receipt by (caller, operationId) + request digest; changed content → `ERR_OPERATION_CONFLICT` |
| AssetContract.RecordVerification | B + `{gateCode, decision, documentHash, evidenceHash?, reasonCode?}` | `actionApproval` (≤2048 B) | payer relay (PAYER_ACKNOWLEDGEMENT, any payer key) or custodian relay with `custodianKeyId` | W | receipt |
| AssetContract.AnchorValuation | B + `{valuationId, custodianAttestationId, amountMinor, currency, calculationHash?}` | `actionApproval` with `valuationKeyId` | custodian relay | W (recordId = valuationId) | receipt |
| AssetContract.RecordValuationDecision | B + `{valuationId, decision, reasonCode?}` | `actionApproval` (originator key) | originator relay | W | receipt |
| AssetContract.OpenOffering | B + `{offeringId, valuationId?, mode, totalUnits, offeredUnits, closesAt, inviteeId?}` | `actionApproval` (originator key) | originator relay | W (recordId = offeringId) | receipt |
| AssetContract.CloseOffering | B + `{offeringId}` | `actionApproval` (offering owner key) | owner relay | W | receipt |
| AssetContract.CreateResaleListing | B + `{offeringId, sellerId, mode, units, unitPriceMinor?, dealTotalMinor?, inviteeId?, closesAt}` | `actionApproval` (seller key) | seller relay | W | receipt |
| AssetContract.ReserveUnits | purchaseId (string) | `purchaseConsent` = SignedEvidenceEnvelope; SINGLE primary also `sellerApproval` = Signature | buyer relay | ReservationResult `{purchaseId, consentDigest, reservationTxId}` | same consent digest → original result; different → `ERR_PURCHASE_CONFLICT` |
| AssetContract.BeginReservationCancellation | `{settlementId, reasonCode}` | `actionApproval` (buyer key, action `BeginReservationCancellation`) | buyer or seller relay | Settlement | same reason → returns settlement |
| AssetContract.CancelReservation | `{settlementId, proofHash}` | `paymentReceipt` envelope, purpose SETTLEMENT_CANCELLED | buyer or seller relay | Settlement | same proofHash → settlement |
| AssetContract.TransferReservedUnits | `{settlementId, proofHash}` | `paymentReceipt`, purpose FUNDS_HELD | buyer or seller relay | Settlement (state PAYMENT_RELEASE_PENDING, transferTxId) | same proofHash → settlement |
| AssetContract.ConfirmPaymentReleased | `{settlementId, proofHash}` | `paymentReceipt`, purpose FUNDS_RELEASED | buyer or seller relay | Settlement COMPLETED | same proofHash → settlement |
| AssetContract.TakeRecordDateSnapshot | PaymentID `{assetId, paymentId}` | | agent relay | RecordSnapshot | existing snapshot returned |
| AssetContract.MarkPaymentDue | PaymentID | | agent relay | ScheduledPayment | idempotent unless it newly becomes overdue |
| AssetContract.RecordPayerFunding | ServicingProof `{assetId, paymentId, proofHash}` | `servicingReceipt` envelope, purpose COLLECTION | (none beyond receipt) | ScheduledPayment | same receipt reference + hash → replay |
| AssetContract.PreparePayoutBatch | PaymentID | | agent relay (maker = caller) | PayoutBatch | existing batch returned |
| AssetContract.ApprovePayoutBatch | PaymentID, digest | | agent relay, caller ≠ maker | PayoutBatch | already approved → batch |
| AssetContract.RecordPayoutStatus | ServicingProof | `servicingReceipt`, purpose PAID / FAILED / UNKNOWN, batchDigest set | (receipt) | PayoutBatch | replay by reference |
| AssetContract.CloseScheduledPayment | PaymentID | | agent relay | ScheduledPayment CLOSED | idempotent |
| AssetContract.RedeemAsset | assetId | | agent relay | Asset REDEEMED | idempotent |
| QueryContract.* | see list in 2 | | any caller; ReadSettlement needs buyer or seller relay; ReadRegistrationResult needs caller == submitterScope or governance | | |
| IdentityContract.ReadCallerIdentity | none | | any | caller ID string | used at startup to learn `submitterScope` for each identity |

Asset states (`model/asset.go`): `AWAITING_PAYER_ACKNOWLEDGEMENT`, `PAYER_DISPUTED`, `AWAITING_CUSTODIAN_VERIFICATION`, `CUSTODIAN_VERIFICATION_FAILED`, `AWAITING_VALUATION`, `AWAITING_VALUATION_DECISION`, `VALUATION_REJECTED`, `VALUATION_ACCEPTED`, `ELIGIBLE_FOR_OFFERING`, `REDEEMED`. Offering status: `OPEN`, `CLOSING`, `CLOSED`. Settlement state: `RESERVED`, `CANCELLATION_PENDING`, `CANCELLED`, `PAYMENT_RELEASE_PENDING`, `COMPLETED`. Scheduled payment status: `SCHEDULED`, `AWAITING_COLLECTION`, `OVERDUE`, `PARTIALLY_FUNDED`, `FUNDED`, `CLOSED`. Payout item status: `PENDING`, `ZERO`, `PAID`, `FAILED`, `UNKNOWN`.

### 3.3 Signature domains and signed bytes

Message signed = UTF-8(domain) + `0x00` + payload bytes. Ed25519, public keys standard padded Base64 (32 bytes), signatures standard padded Base64.

| Domain | Payload (canonical Go JSON, field order fixed) | Signer key |
| --- | --- | --- |
| `harvey.enroll-signer.v1` | SigningKey `{id, ownerId, publicKeyBase64, revoked:false}` | the key being enrolled |
| `harvey.rail-statement.v1` | RegistrationStatement (3.4) | issuer key (definition.issuerKeyId) |
| `harvey.rail-originator.v1` | same RegistrationStatement bytes | originator signer key |
| `harvey.asset-action.v1` | `{channelId, action, keyId, request}`; `action` = Go function name; `request` = the exact request struct JSON | owner's signer key |
| `harvey.public-purchase.v1` | PurchaseInstruction | buyer key (PUBLIC offering) |
| `harvey.institutional-purchase.v1` | PurchaseInstruction with `unitPriceMinor: ""` | buyer key (SINGLE) |
| `harvey.institutional-sale.v1` | same PurchaseInstruction bytes | seller key (SINGLE primary only) |
| `harvey.payment-receipt.v1` | PaymentReceipt | payment provider key (PAYMENTKEY, owner = provider) |
| `harvey.servicing-receipt.v1` | ServicingReceipt | agent key (PAYMENTKEY, owner = schedule.agentId) |
| `harvey.assign-schedule.v1` | `{channelId, request: ScheduleAssignment}` | originator key |

### 3.4 Canonical JSON rules (Go `encoding/json` compatible)

The chaincode re-marshals envelopes, statements, instructions and receipts and rejects any byte difference (`ERR_NONCANONICAL_JSON`). The TypeScript encoder (`src/lib/canonical/go-json.ts`) must:

1. Emit fields in Go struct declaration order. Embedded structs are flattened in place (for example `Offering` emits `secondary?, dealTotalMinor?`, then all `OpenOfferingRequest` fields, then its own).
2. Apply `omitempty` exactly: omit `""`, `false`, `0`, nil pointer, empty slice. Without `omitempty` an empty string is emitted as `""` and a nil slice as `null`; the encoder treats a declared-but-unset slice as `null` only where the Go field has no `omitempty`.
3. Emit no whitespace.
4. Escape strings like Go: `"` `\\`, `<` → `\u003c`, `>` → `\u003e`, `&` → `\u0026`, U+2028 → `\u2028`, U+2029 → `\u2029`. Reject control characters (< 0x20) and lone surrogates in any signed field with `INVALID_SIGNED_FIELD`, so the Go version-specific escapes for `\b` and `\f` never matter.
5. Numbers: only `definitionVersion` and `Definition.version` are numbers; emit as plain integers.

Field orders (copy exactly):

- RegisterAssetRequest: `operationId, assetId, assetTypeCode, definitionVersion, submissionVersionId, originatorOrgId, counterpartyOrgId, claimFingerprint, documentHash, attributesHash, faceValueMinor, currency, issueDate, maturityDate, sourceEvidence{issuerId, keyId, format, hash}`.
- RegistrationStatement: `schedule?, channelId, request, claimNamespace, verifiedReference, fixedUnits, issueUnitPriceMinor`. Inside the statement `request.sourceEvidence.hash` is `""`; the submitted request carries the hash of the issuer envelope. `fixedUnits` and `issueUnitPriceMinor` are always present (`""` for invoices).
- PaymentSchedule: `payerId, agentId, collectionAccount, payments[{id, kind, recordDate, dueDate, amountMinor}]`.
- SignedEvidenceEnvelope: `payloadBase64, signatureBase64`.
- RegistrationProof (transient, plain JSON, not re-marshal checked): `supplierApproval{keyId, signatureBase64}, signedSubmissionBase64, issuerSignedEvidenceBase64`.
- Signature: `keyId, signatureBase64`.
- RecordVerificationRequest: `operationId, assetId, expectedLedgerVersion, gateCode, decision, documentHash, evidenceHash?, reasonCode?`.
- AnchorValuationRequest: `operationId, assetId, expectedLedgerVersion, valuationId, custodianAttestationId, amountMinor, currency, calculationHash?`.
- RecordValuationDecisionRequest: `operationId, assetId, expectedLedgerVersion, valuationId, decision, reasonCode?`.
- OpenOfferingRequest: `operationId, assetId, expectedLedgerVersion, offeringId, valuationId?, mode, totalUnits, offeredUnits, closesAt, inviteeId?`.
- CloseOfferingRequest: `operationId, assetId, expectedLedgerVersion, offeringId`.
- ResaleListingRequest: `operationId, assetId, expectedLedgerVersion, offeringId, sellerId, mode, units, unitPriceMinor?, dealTotalMinor?, inviteeId?, closesAt`.
- BeginCancellationRequest: `settlementId, reasonCode`.
- PurchaseInstruction: `channelId, purchaseId, offeringId, assetId, buyerId, sellerId, units, unitPriceMinor, totalMinor, currency, expiresAt, keyId`.
- PaymentReceipt: `channelId, purpose, providerId, keyId, settlementId, consentDigest, buyerId, sellerId, totalMinor, currency, holdRef, operationRef, transferTxId`.
- ServicingReceipt: `postedAt, assetId, paymentId, channelId, agentId, keyId, reference, purpose, account, partyId, amountMinor, currency, batchDigest`.
- ScheduleAssignment: `assetId, schedule, keyId`.

Value formats the chaincode enforces:

- Quantities and minor amounts: canonical base-10 int64 strings, no sign, no leading zeros (`ParseQuantity`).
- Digests: 64 lowercase hex characters.
- Dates: `YYYY-MM-DD`. Instants: RFC3339 UTC whole seconds, `Z` suffix (`2026-12-01T10:00:00Z`).
- Currency: `^[A-Z]{3}$`. Rule codes (reason codes, namespaces, type codes): `^[A-Z][A-Z0-9_]{0,63}$`. References (purchaseId, holdRef, operationRef, receipt reference, verifiedReference, payment IDs): `^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$`.
- `closesAt` must be after the transaction time; purchase `expiresAt` must be before `closesAt`.

### 3.5 Seed definitions activated by bootstrap

```json
{"typeCode":"INVOICE","version":1,"evidenceFormat":"HARVEY_RAIL_STATEMENT_V1","claimNamespace":"GST_IRN","issuerKeyId":"KEY-IRP-1",
 "workflow":{"requirePayerAcknowledgement":true,"custodianOrgId":"ORG-CITI","custodianKeyId":"KEY-CITI-CUSTODY-1",
             "valuationKeyId":"KEY-CITI-VALUATION-1","unitSupplyRule":"AT_FIRST_OFFERING","minUnits":"1","maxUnits":"100000"}}
{"typeCode":"MUNICIPAL_BOND","version":1,"evidenceFormat":"HARVEY_RAIL_STATEMENT_V1","claimNamespace":"SEBI_ISIN","issuerKeyId":"KEY-IRP-1",
 "workflow":{"requirePayerAcknowledgement":false,"custodianOrgId":"ORG-CITI","custodianKeyId":"KEY-CITI-CUSTODY-1",
             "unitSupplyRule":"AT_REGISTRATION","minUnits":"1","maxUnits":"10000000"}}
```

Bond facts that follow from the chaincode: no payer gate (registration enters `AWAITING_CUSTODIAN_VERIFICATION`), no valuation (custodian PASS → `ELIGIBLE_FOR_OFFERING`), fixed units and issue unit price come from the statement, face value must divide exactly by fixed units, counterparty is `""` so the schedule payer is the originator.

### 3.6 Ledger participants and keys seeded by bootstrap

| Participant | financialInstitution | Signer keys (SIGNERKEY) | Other keys |
| --- | --- | --- | --- |
| ORG-STEELCO | no | KEY-STEELCO-1 | |
| ORG-TATA | no | KEY-TATA-1 | |
| ORG-CITI | yes; additionalRelays = [checker caller] | KEY-CITI-CUSTODY-1, KEY-CITI-VALUATION-1, KEY-CITI-TREASURY-1 | PAYMENTKEY KEY-CITI-AGENT-1 (servicing receipts) |
| ORG-HDFC | yes | KEY-HDFC-1 | |
| ORG-CHENNAI | no | KEY-CHENNAI-1 | |
| ORG-PRIYA | no | KEY-PRIYA-1 | |
| ORG-IRP | no | | ISSUERKEY KEY-IRP-1 |
| ORG-PAYSIM | no | | PAYMENTKEY KEY-PAYSIM-1, activated as payment provider |

Bootstrap order (each step tolerant of "already done"): BootstrapGovernance → UpsertParticipant × 8 → signer keys → RegisterIssuerKey → RegisterPaymentAttestor × 2 → ActivatePaymentProvider(KEY-PAYSIM-1) → ActivateDefinition × 2 (requires custodian participant and keys first).

Dev private keys live in `backend/.keys/dev-keys.json` (git-ignored), generated by `npm run keys:dev`. Tests generate fresh keys in memory.

### 3.7 Error code → HTTP mapping (`src/lib/ledger/errors.ts`)

| Codes | HTTP | Retry? |
| --- | --- | --- |
| ERR_UNAUTHORIZED, ERR_INVALID_APPROVAL, ERR_UNTRUSTED_KEY, ERR_INVALID_SIGNATURE, ERR_UNTRUSTED_PAYMENT_KEY | 403 or 422 (422 when a submitted signature is wrong) | no |
| ERR_ASSET_NOT_FOUND, ERR_HOLDING_NOT_FOUND, ERR_OFFERING_NOT_FOUND, ERR_SETTLEMENT_NOT_FOUND, ERR_SNAPSHOT_NOT_FOUND, ERR_BATCH_NOT_FOUND, ERR_SCHEDULE_NOT_FOUND, ERR_PAYMENT_NOT_FOUND | 404 | no |
| ERR_STALE_ASSET | 409 | refetch, rebuild request with new version, new signature |
| ERR_OPERATION_CONFLICT, ERR_PURCHASE_CONFLICT, ERR_ASSET_EXISTS, ERR_DUPLICATE_REFERENCE, ERR_OFFERING_EXISTS, ERR_KEY_EXISTS, ERR_CLAIM_ALIAS_CONFLICT, ERR_CANCELLATION_CONFLICT, ERR_PAYMENT_REFERENCE_REUSED, ERR_RECEIPT_REUSED | 409 | no |
| ERR_GATE_NOT_DUE, ERR_VALUATION_NOT_DUE, ERR_OFFERING_NOT_ALLOWED, ERR_OFFERING_NOT_ACTIVE, ERR_RESERVATION_NOT_CANCELLABLE, ERR_RESERVATION_NOT_TRANSFERABLE, ERR_TRANSFER_NOT_COMMITTED, ERR_ASSET_MATURED, ERR_FINAL_RECORD_DATE, ERR_RECORD_DATE_FREEZE, ERR_BEFORE_RECORD_DATE, ERR_BEFORE_DUE_DATE, ERR_PAYMENT_NOT_DUE_OR_FUNDED, ERR_PAYOUT_INCOMPLETE, ERR_OPEN_OBLIGATION, ERR_CANCELLATION_FENCE_REQUIRED | 409 | no |
| ERR_INSUFFICIENT_UNITS, ERR_INSUFFICIENT_FREE_UNITS | 409 (reason INSUFFICIENT_UNITS) | no |
| ERR_INVALID_*, ERR_INEXACT_UNIT_AMOUNT, ERR_EVIDENCE_MISMATCH, ERR_STATEMENT_MISMATCH, ERR_SUBMISSION_MISMATCH, ERR_PURCHASE_TERMS_MISMATCH, ERR_PURCHASE_SCOPE_MISMATCH, ERR_PAYMENT_RECEIPT_MISMATCH, ERR_PAYMENT_REFERENCE_MISMATCH, ERR_PAYMENT_HOLD_REQUIRED, ERR_PAYMENT_PROOF_HASH, ERR_RECEIPT_MISMATCH, ERR_COLLECTION_MISMATCH, ERR_EXCESS_COLLECTION, ERR_PAYOUT_ITEM_MISMATCH, ERR_PAYOUT_HOLDER, ERR_NONCANONICAL_JSON, ERR_UNSUPPORTED_*, ERR_UNEXPECTED_FIXED_TERMS, ERR_INACTIVE_DEFINITION, ERR_UNADMITTED_PARTICIPANT, ERR_INSTITUTION_REQUIRED, ERR_PURCHASE_EXPIRED, ERR_INCOMPLETE_SNAPSHOT, ERR_INCONSISTENT_* | 422 | no (ERR_INCONSISTENT_* also opens a Discrepancy) |
| ERR_PAYMENT_PROVIDER_NOT_CONFIGURED, ERR_WORKFLOW_NOT_CONFIGURED | 503 | after operator fix |
| MVCC_READ_CONFLICT, PHANTOM_READ_CONFLICT, endorsement/transport timeouts | internal | yes, bounded backoff, same operation |

---

## 4. Architecture

```
Browser / Swagger ──HTTP──► API process (src/server.ts)
                              │  controllers → services → repositories (Prisma)
                              │  writes: state + audit + outbox + workflow event in one DB tx
                              │  SSE: polls WorkflowEvent table, pushes to subscribers
                              ▼
                          PostgreSQL ◄────────────── Worker process (src/workers/main.ts)
                                                        │ claims OutboxMessage (SKIP LOCKED, lease)
                                                        ├─► ExtractorPort (PDF text)
                                                        ├─► VerifierPort (fixture GST/ISIN issuer)
                                                        ├─► PaymentPort (simulator, own tables)
                                                        └─► LedgerPort ──► EmulatorAdapter (HTTP, dev/test)
                                                                       └─► GatewayAdapter (Drunix, gRPC)
```

Rules:

- Controllers: auth, parse with Zod, authorize, call one service, map result. Never touch Prisma.
- Services: state transitions and durable intents. Never call external systems inline except reads (ledger evaluate for fresh state is allowed in services).
- Repositories: all Prisma access, transactional helpers taking `tx`.
- Workers: never call controllers. Each job handler is a pure function `(job, deps) => outcome` so tests can drain the outbox synchronously with `drainOutbox()`.
- All ledger writes go through `LedgerOperationService.submit()` which persists the attempt (INTENT) before calling the port.
- Ports are injected through `src/container.ts` (a plain object built at startup; tests build their own).

---

## 5. File tree

Legend: `+` create, `~` modify. Paths relative to repo root.

```
backend/docs/express_backend_end_to_end_plan.md            + this plan
tools/ledger-emulator/                             + Go module "harveyemulator"
  go.mod                                           + require trustedasset; replace trustedasset => ../../chaincode/trusted-asset
  main.go                                          + HTTP server, flags/env: EMULATOR_PORT (7545), EMULATOR_CHANNEL (mychannel)
  stub.go                                          + ChaincodeStubInterface: buffered writes, transient, timestamp, events, composite keys, partial scans
  identity.go                                      + per-name self-signed X.509 certs, SerializedIdentity creator bytes
  ledger.go                                        + world state (sorted map), tx log, clock, fault injection, serial mutex
  server_test.go                                   + emulator tests (register happy path, buffered rollback, partial scan order, clock)
  cmd/golden/main.go                               + writes golden canonical-bytes fixtures for TS tests
backend/
  package.json                                     ~ scripts + deps (6.2)
  tsconfig.json                                    ~ include src/workers, scripts
  .env.example                                     ~ full variable list (section 11)
  .gitignore                                       ~ .keys/, storage/
  prisma/schema.prisma                             ~ new models, enum-like strings, BigInt/Bytes (section 6)
  prisma/migrations/<ts>_express_backend_e2e/      + generated + raw SQL partial indexes
  prisma/seed.ts                                   ~ ledgerParticipantId, roles CITI_VALUATION, users, SigningIdentity, sim accounts
  scripts/gen-dev-keys.ts                          + writes backend/.keys/dev-keys.json
  scripts/ledger-bootstrap.ts                      + governance bootstrap (3.6), idempotent
  scripts/e2e-invoice.ts                           + full invoice journey against running API + worker + emulator
  scripts/e2e-bond.ts                              + bond journey
  scripts/make-demo-invoice-pdf.ts                 + writes demo PDFs (valid, mismatch, timeout variants)
  src/
    app.ts                                         ~ mount new routers, request-id middleware, raw body limits
    server.ts                                      ~ config validation, container, graceful shutdown
    container.ts                                   + builds ports/services from config
    config/env.ts                                  + Zod-validated config, fail fast
    config/permissions.ts                          ~ new permissions + CITI_VALUATION role
    config/swagger.spec.ts                         ~ new paths
    lib/canonical/go-json.ts                       + Go-compatible encoder with field specs
    lib/canonical/specs.ts                         + field specs for every signed/arg struct (3.4)
    lib/crypto/ed25519.ts                          + keygen, sign(domain, payload), verify, base64 helpers
    lib/crypto/digest.ts                           + sha256Hex, sha256Bytes
    lib/money.ts                                   + parseMinor, formatMinor, mulExact, divExact (bigint, int64 bounds)
    lib/time.ts                                    + rfc3339Seconds(), dateOnly(), addDays(), Clock interface
    lib/ids.ts                                     + uuid, operation IDs, readable asset IDs (INV-YYYY-NNNNNN)
    lib/http/errors.ts                             + AppError(code, http, details), mapping helpers
    lib/http/async-handler.ts                      + wraps async controllers
    lib/ledger/errors.ts                           + ERR code extraction + mapping (3.7)
    middleware/request-id.ts                       + X-Request-Id
    middleware/idempotency.ts                      + scoped Idempotency-Key (actor, route, body digest)
    middleware/error-handler.ts                    ~ AppError + ledger errors + legacy behaviour kept
    middleware/legacy-guard.ts                     + D9
    domain/                                        + pure rules, no I/O
      submission.state.ts                          + submission state machine
      asset.state.ts                               + projection of ledger asset states → allowed actions
      offering.rules.ts                            + split math preview (mirrors engine/units.go + offeringPrice)
      purchase.rules.ts                            + totals, expiry bounds, instruction builder
      schedule.rules.ts                            + build invoice/bond schedules (mirrors engine.ValidateSchedule)
      claim.ts                                     + claim fingerprint + attributes hash
      workflow-view.ts                             + status + allowedActions per user/role
    ports/
      ledger.port.ts                               + LedgerPort interface + types
      extractor.port.ts, verifier.port.ts, payment.port.ts, storage.port.ts, wallet.port.ts
    integrations/
      drunix/emulator.adapter.ts                   + LedgerPort over HTTP to tools/ledger-emulator
      drunix/gateway.adapter.ts                    + LedgerPort over @hyperledger/fabric-gateway (replaces gateway.ts stub)
      drunix/identities.ts                         ~ load governance/relay/checker cert+key from config (replaces identity.ts)
      drunix/contracts/governance.contract.ts      + typed wrappers (args built with canonical specs)
      drunix/contracts/asset.contract.ts           ~ rewrite: registration, gates, valuation, offering, resale
      drunix/contracts/settlement.contract.ts      ~ rewrite: reserve, cancel, transfer, release
      drunix/contracts/servicing.contract.ts       + snapshot, due, funding, payout, close, redeem
      drunix/contracts/query.contract.ts           + all reads
      drunix/contracts/invoice.contract.ts         - delete (functions do not exist on chain)
      drunix/contracts/bond.contract.ts            - delete
      drunix/contract.ts, events.ts, transaction-tracker.ts, types.ts  - delete (replaced)
      documents/local-storage.adapter.ts           + STORAGE_DIR, content-addressed keys, atomic write, delete
      documents/pdf-extractor.adapter.ts           + pdf-parse (lib path) + label regex → fields + issues
      verification/fixture-verifier.adapter.ts     + deterministic GST/ISIN issuer, signs statements with KEY-IRP-1
      payments/simulator.adapter.ts                + PaymentPort over sim tables, signs receipts with KEY-PAYSIM-1 / KEY-CITI-AGENT-1
      wallet/demo-wallet.adapter.ts                + signs challenges with dev keys when DEMO_WALLET_ENABLED
    repositories/
      submission.repository.ts, evidence.repository.ts, asset-projection.repository.ts,
      attestation.repository.ts, offering.repository.ts, purchase.repository.ts,
      settlement.repository.ts, servicing.repository.ts, ledger-operation.repository.ts,
      outbox.repository.ts, workflow-event.repository.ts, signing-identity.repository.ts,
      challenge.repository.ts, discrepancy.repository.ts, sim.repository.ts          + all new
    services/
      ledger-operation.service.ts                  + submit/track/reconcile (section 9.2)
      challenge.service.ts                         + create challenge, verify approval, demo-wallet sign
      submission.service.ts                        + upload, draft edits, submit for verification
      registration.service.ts                      + build statement, collect signatures, queue RegisterAsset
      attestation.service.ts                       + payer + custodian gates
      valuation.service.ts                         + AnchorValuation + decision
      offering.service.ts                          + open/close primary, resale listings
      purchase.service.ts                          + PUBLIC purchase consent, SINGLE quotes + seller decision
      settlement.service.ts                        ~ rewrite: saga state, cancel requests (legacy functions kept under legacy-settlement.service.ts)
      servicing.service.ts                         + schedule events, collections, payout approvals
      projection.service.ts                        + apply ledger results to Postgres projections
      governance.service.ts                        + ledger setup status, participant/key admin
      workflow-view.service.ts                     + builds View + allowedActions
      sse.service.ts                               + single poller, fan-out with authorization filter
      legacy-settlement.service.ts                 + moved simulate* functions
    controllers/  (new)                            + submission, asset-action, offering, purchase, settlement, servicing, operation, events, governance-ledger, wallet
    routes/       (new)                            + submissions, asset-actions, offerings, purchases, settlements, servicing, operations-ledger, events, wallet, governance-ledger
    validators/   (new)                            + one Zod file per controller
    workers/
      main.ts                                      + loop: claim → dispatch → persist outcome; scheduler tick
      runner.ts                                    + drainOutbox(deps, {maxJobs}) used by tests
      handlers/extract.handler.ts                  + EXTRACT_DOCUMENT
      handlers/verify.handler.ts                   + VERIFY_SOURCE
      handlers/ledger-submit.handler.ts            + LEDGER_SUBMIT (all functions)
      handlers/ledger-reconcile.handler.ts         + LEDGER_RECONCILE
      handlers/settlement.handler.ts               + PAYMENT_HOLD, PAYMENT_RELEASE, PAYMENT_CANCEL
      handlers/servicing.handler.ts                + SERVICING_TICK, PAYOUT_EXECUTE
      handlers/expiry.handler.ts                   + PURCHASE_EXPIRY, OFFERING_CLOSE_DUE
      scheduler.ts                                 + enqueues SERVICING_TICK / expiry scans every SCHEDULER_INTERVAL_MS
    __tests__/
      __mocks__/prisma.ts                          (existing)
      helpers/fake-ledger.ts                       + scripted LedgerPort for unit tests
      helpers/test-app.ts                          + builds app + container with test deps
      helpers/db.ts                                + reset test DB (TRUNCATE), seed minimal
      helpers/emulator.ts                          + start/stop emulator binary, set clock, reset
      helpers/actors.ts                            + login as seeded users, demo-wallet signing
      unit/*.test.ts                               + section 14.1
      integration/*.int.test.ts                    + section 14.2 (DB + emulator)
      fixtures/golden/*.json                       + from tools/ledger-emulator/cmd/golden
      fixtures/pdf/*.pdf                           + from make-demo-invoice-pdf
start.bat                                          ~ migrate deploy, build+start emulator, start worker, bootstrap ledger
README.md                                          ~ new run instructions
```

---

## 6. Data model

### 6.1 Prisma models

All new tables: `createdAt DateTime @default(now()) @db.Timestamptz`, `updatedAt @updatedAt @db.Timestamptz`, `createdBy String`, `updatedBy String`. Money/units `BigInt`. Hashes and signatures `Bytes` (digests 32 bytes). Statuses are `String` validated by TypeScript unions (matches existing style).

Changes to existing models:

| Model | Change |
| --- | --- |
| Organization | `+ ledgerParticipantId String? @unique`, `+ financialInstitution Boolean @default(false)`, `+ kycStatus String @default("APPROVED")` |
| Asset | `+ ledgerVersion BigInt?`, `+ ledgerState String?` (raw chaincode state), `+ definitionVersion Int?`, `+ submissionVersionId String? @unique`, `+ claimFingerprint Bytes?`, `+ documentHash Bytes?`, `+ faceValueMinor BigInt?`, `+ totalUnits BigInt?`, `+ fixedUnits BigInt?`, `+ issueUnitPriceMinor BigInt?`, `+ activeOfferingId String?`, `+ currentValuationId String?`, `+ verifiedReference String?`, `+ claimNamespace String?`, `+ schedule Json?`. Legacy columns kept. |
| BusinessTransaction | `+ actorScope String?`, `+ requestDigest Bytes?`, `+ operationKind String?`, `+ subjectId String?`; idempotency unique becomes `@@unique([actorScope, idempotencyKey])` (keep old unique for legacy rows via nullable scope; new rows always set scope) |
| LedgerTransaction | replaced by `LedgerOperation` + `LedgerAttempt` for new flows; legacy model untouched |
| AuditEvent | `+ requestId String?`, `+ reasonCode String?`, `+ submissionId String?`, `+ submissionVersionId String?`, `+ ledgerTxId String?`, `+ jobId String?`, `+ previousState String?`, `+ resultingState String?` |
| User | no change |

New models (key fields; constraints):

| Model | Fields | Constraints |
| --- | --- | --- |
| SigningIdentity | keyId PK, organizationId FK, userId? FK, purpose (`SUBMISSION`, `PAYER`, `CUSTODY`, `VALUATION`, `TREASURY`, `INVESTOR`, `ISSUER`, `PAYMENT_PROVIDER`, `SERVICING_AGENT`), algorithm `ED25519`, publicKeyBase64, ledgerCategory (`SIGNERKEY`/`ISSUERKEY`/`PAYMENTKEY`), status (`ACTIVE`/`REVOKED`), enrolledOnLedger Boolean, validFrom, validUntil? | keep revoked rows |
| AssetSubmission | id uuid PK, assetTypeCode, supplierOrgId FK, submittedByUserId FK, status, statusReasonCode?, draftFields Json?, reviewIssues Json?, draftRevision Int @default(1), currentVersionId? @unique, assetId? @unique, operationId? (preallocated RegisterAsset op) | |
| SubmissionDocument | id uuid PK, submissionId FK, supplierOrgId, storageKey, originalFilename, mediaType, sizeBytes Int, sha256 Bytes | `@@unique([supplierOrgId, sha256])` |
| SubmissionVersion | id uuid PK, submissionId FK, version Int, documentId FK, definitionVersion Int, supplierOrgId, buyerOrgId?, documentNumber, financialYear?, documentType, issueDate (date), dueDate (date), faceValueMinor BigInt, currency, attributes Json, claimFingerprint Bytes, attributesHash Bytes, assetId, operationId, statementBytes Bytes?, verifiedReference?, supplierKeyId?, supplierSignature Bytes?, issuerEnvelope Bytes?, signedAt? | `@@unique([submissionId, version])`; immutable after `signedAt` |
| ClaimIdentity | assetTypeCode, claimFingerprint Bytes, submissionId FK | `@@id([assetTypeCode, claimFingerprint])` |
| SignedEvidence | id uuid PK, submissionVersionId FK, kind (`SOURCE_STATEMENT`), issuerId, keyId, format, payload Bytes, payloadSha256 Bytes, isSimulated Boolean | |
| VerificationAttempt | id uuid PK, submissionVersionId FK, jobId, attemptNo Int, status (`MATCH`/`MISMATCH`/`UNAVAILABLE`), reasonCode?, evidenceId? FK, startedAt, finishedAt? | `@@unique([jobId, attemptNo])` |
| SigningChallenge | id uuid PK, userId FK, organizationId, keyId, domain, payload Bytes, purpose (`REGISTRATION`, `ASSET_ACTION`, `PURCHASE`, `QUOTE`, `SALE_APPROVAL`, `CANCELLATION`, `SCHEDULE`), subjectType, subjectId, expiresAt, consumedAt?, signature Bytes? | single use; expires in `CHALLENGE_TTL_SECONDS` |
| AssetAttestation | id uuid PK, assetId, gateCode, decision, signerKeyId, documentHash Bytes, evidenceHash Bytes?, reasonCode?, approvalPayload Bytes, signature Bytes, ledgerOperationId FK | `@@unique([assetId, gateCode])` |
| ValuationRecord | id uuid PK (valuationId), assetId, custodianAttestationId, amountMinor BigInt, currency, calculationHash Bytes?, signerKeyId, approvalPayload Bytes, signature Bytes, ledgerOperationId FK | |
| ValuationDecision | id uuid PK, valuationId FK @unique, decision, reasonCode?, signerKeyId, approvalPayload Bytes, signature Bytes, ledgerOperationId FK | |
| Offering | id uuid PK (offeringId), assetId, ownerParticipantId, valuationId?, mode (`PUBLIC`/`SINGLE`), secondary Boolean, status (`PENDING_OPEN`, `OPEN`, `CLOSING`, `CLOSED`, `OPEN_FAILED`), totalUnits BigInt, offeredUnits BigInt, availableUnits BigInt, reservedUnits BigInt, unitFaceMinor BigInt, unitPriceMinor BigInt?, dealTotalMinor BigInt?, currency, inviteeParticipantId?, closesAt, ledgerOperationId FK, ledgerVersion BigInt? | raw SQL: `CREATE UNIQUE INDEX offering_one_active_primary ON "Offering"("assetId") WHERE secondary = false AND status IN ('PENDING_OPEN','OPEN','CLOSING')`; check `availableUnits BETWEEN 0 AND offeredUnits` |
| Holding | assetId, participantId, ownedUnits BigInt, lockedUnits BigInt, ledgerTxId?, refreshedAt | `@@id([assetId, participantId])`; check `lockedUnits <= ownedUnits`, both ≥ 0. Projection only, refreshed from ReadHolding after each committed transfer/offering |
| PurchaseConsent | purchaseId uuid PK (= settlementId), offeringId FK, assetId, buyerParticipantId, sellerParticipantId, buyerUserId, units BigInt, unitPriceMinor BigInt?, totalMinor BigInt, currency, expiresAt, channelId, keyId, domain, canonicalPayload Bytes, payloadDigest Bytes, signature Bytes?, sellerKeyId?, sellerSignature Bytes?, status (`AWAITING_SIGNATURE`, `AWAITING_SELLER_APPROVAL`, `SELLER_REJECTED`, `RESERVATION_PENDING`, `RESERVED`, `REJECTED`, `EXPIRED`), failureCode? | |
| SettlementCase | settlementId PK (= purchaseId), assetId, offeringId, buyerParticipantId, sellerParticipantId, units, totalMinor, currency, ledgerState (mirrors chaincode), sagaState (`RESERVED`, `HOLD_PENDING`, `HELD`, `TRANSFER_PENDING`, `RELEASE_PENDING`, `RELEASED_PENDING_CONFIRM`, `COMPLETED`, `CANCEL_PENDING`, `CANCELLED`, `NEEDS_INVESTIGATION`), holdRef?, holdReceipt Bytes?, releaseReceipt Bytes?, cancelReceipt Bytes?, transferTxId?, reservationTxId?, cancelReasonCode?, lastErrorCode? | |
| ScheduledPaymentProjection | assetId, paymentId, kind, recordDate, dueDate, amountMinor, collectedMinor, outstandingMinor, status, due, overdue, snapshotTaken Boolean | `@@id([assetId, paymentId])` |
| PayoutBatchProjection | assetId, paymentId, digest, maker, checker?, approvedByUserId?, preparedByUserId?, items Json | `@@id([assetId, paymentId])` |
| CollectionReceipt | id uuid PK, assetId, paymentId, reference @unique, amountMinor, currency, payerParticipantId, receiptBytes Bytes, proofHash Bytes, status (`PENDING_LEDGER`, `RECORDED`, `REJECTED`) | |
| PayoutExecution | id uuid PK, assetId, paymentId, holderParticipantId, amountMinor, reference @unique, status (`PENDING`, `PAID`, `FAILED`, `UNKNOWN`, `RECORDED`), receiptBytes Bytes?, proofHash Bytes? | `@@unique([assetId, paymentId, holderParticipantId])` |
| LedgerOperation | id uuid PK (= chaincode operationId, or purchaseId/settlementId/paymentId-scoped id for non-B functions), contractName, functionName, subjectType, subjectId, identityName (`governance`/`relay`/`checker`), argsJson Json, transientRefs Json (names → table/column refs, never inline secrets in logs), argsDigest Bytes, status (`INTENT`, `SUBMITTED`, `COMMITTED`, `INVALID`, `UNKNOWN`), resultJson Json?, errorCode?, attempts Int, nextAttemptAt?, onCommit String (projection handler name), businessTransactionId? | `@@unique([functionName, subjectId, argsDigest])` prevents duplicate intents |
| LedgerAttempt | id uuid PK, operationId FK, attemptNo Int, txId?, submittedAt?, finishedAt?, outcome (`VALID`, `ENDORSEMENT_REJECTED`, `INVALID`, `UNKNOWN`), code?, message? | `@@unique([operationId, attemptNo])`, `@@unique([txId])` |
| OutboxMessage | id uuid PK, jobType, subjectId, dedupeKey @unique, payload Json, status (`PENDING`, `RUNNING`, `DONE`, `FAILED`, `DEAD`), attempts Int, maxAttempts Int, nextAttemptAt, leaseUntil?, lastErrorCode?, lastError? | index (status, nextAttemptAt) |
| WorkflowEvent | id BigInt @id @default(autoincrement()) (SSE cursor), subjectType, subjectId, organizationIds String[], status, revision String, payload Json | index (id) |
| Discrepancy | id uuid PK, kind, subjectType, subjectId, details Json, status (`OPEN`, `RESOLVED`), resolvedBy?, resolution? | |
| SimAccount | participantId PK, currency, balanceMinor BigInt, heldMinor BigInt | check heldMinor ≤ balanceMinor |
| SimHold | holdRef PK, settlementId @unique, buyerParticipantId, sellerParticipantId, amountMinor, currency, termsDigest Bytes, status (`HELD`, `RELEASED`, `CANCELLED`) | |
| SimOperation | operationRef PK, kind (`HOLD`, `RELEASE`, `CANCEL`, `COLLECTION`, `PAYOUT`), idempotencyKey @unique, settlementId?, resultJson Json, receiptBytes Bytes? | provider idempotency |
| SimPosting | id uuid PK, operationRef FK, participantId, deltaMinor BigInt, currency | |

### 6.2 Dependencies to add

Runtime: `multer`, `pdf-parse`, `@hyperledger/fabric-gateway@^1.10.0`, `@grpc/grpc-js@^1.14.0`. Dev: `@types/multer`, `supertest`, `@types/supertest`, `@types/pdf-parse`. Scripts:

```json
"dev:worker": "tsx watch src/workers/main.ts",
"worker": "node dist/workers/main.js",
"keys:dev": "tsx scripts/gen-dev-keys.ts",
"ledger:bootstrap": "tsx scripts/ledger-bootstrap.ts",
"emulator": "cd ../tools/ledger-emulator && go run .",
"test": "jest --selectProjects unit",
"test:int": "jest --selectProjects integration --runInBand",
"test:all": "npm test && npm run test:int",
"e2e:invoice": "tsx scripts/e2e-invoice.ts",
"e2e:bond": "tsx scripts/e2e-bond.ts"
```

Jest uses two projects: `unit` (`src/__tests__/unit/**`, plus the existing suites, prisma mock mapper) and `integration` (`src/__tests__/integration/**`, real Prisma on `DATABASE_URL_TEST`, emulator started by `globalSetup`).

---

## 7. State machines

### 7.1 Submission (Postgres, `domain/submission.state.ts`)

```
UPLOADED → EXTRACTING → REVIEW_REQUIRED ⇄ (PATCH draft, revision+1)
REVIEW_REQUIRED → VERIFICATION_QUEUED            (POST submit: freezes SubmissionVersion, claims ClaimIdentity)
VERIFICATION_QUEUED → VERIFYING → MATCHED        (statement built, awaiting supplier signature)
VERIFYING → REVIEW_REQUIRED (MISMATCH, reasonCode) | VERIFICATION_RETRY (UNAVAILABLE) → VERIFYING
VERIFICATION_RETRY → VERIFICATION_FAILED          (attempts exhausted)
MATCHED → SIGNED (supplier approval verified) → REGISTRATION_PENDING (issuer co-signed, LEDGER_SUBMIT queued)
REGISTRATION_PENDING → REGISTERED | REGISTRATION_REJECTED (ledger business error) | REGISTRATION_UNKNOWN → (reconcile) REGISTERED/REJECTED
Any pre-SIGNED state → WITHDRAWN (supplier)
DUPLICATE_DOCUMENT is never a submission state: the upload is rejected with 409 + existingUrl.
DUPLICATE_CLAIM: submit returns 409, submission stays REVIEW_REQUIRED with issue CLAIM_ALREADY_SUBMITTED.
```

### 7.2 Asset projection (mirrors chaincode; `domain/asset.state.ts`)

Allowed actions per state and role:

| Ledger state | Action | Who |
| --- | --- | --- |
| AWAITING_PAYER_ACKNOWLEDGEMENT | ACKNOWLEDGE / DISPUTE (reason) | payer org user (OBLIGOR) |
| AWAITING_CUSTODIAN_VERIFICATION | PASS / FAIL (reason) | CITI_OPERATIONS (custody key) |
| AWAITING_VALUATION | RECORD_VALUATION | CITI_VALUATION (valuation key) |
| AWAITING_VALUATION_DECISION | ACCEPT / REJECT | originator user |
| VALUATION_ACCEPTED / ELIGIBLE_FOR_OFFERING, no active offering, before cutoff | OPEN_OFFERING (PUBLIC/SINGLE) | originator |
| same, holder with free units | CREATE_RESALE_LISTING | any holder |
| PAYER_DISPUTED, CUSTODIAN_VERIFICATION_FAILED, VALUATION_REJECTED | none (terminal for this asset version; history kept) | |
| REDEEMED | none | |

### 7.3 Settlement saga (`SettlementCase.sagaState`)

```
RESERVED --(PAYMENT_HOLD job: placeHold ok)--> HELD --(LEDGER TransferReservedUnits VALID)--> RELEASE_PENDING
RELEASE_PENDING --(releaseToSeller ok, receipt saved)--> RELEASED_PENDING_CONFIRM --(ConfirmPaymentReleased VALID)--> COMPLETED
RESERVED --(placeHold definitive failure: INSUFFICIENT_FUNDS)--> CANCEL_PENDING (provider cancel receipt without holdRef) --(CancelReservation VALID)--> CANCELLED
HELD --(buyer cancel or expiry)--> BeginReservationCancellation VALID --> cancelHold --> CancelReservation VALID --> CANCELLED
Any step UNKNOWN beyond retry budget --> NEEDS_INVESTIGATION (Discrepancy opened, funds stay held)
```

Hard rules: never place a hold before a VALID ReserveUnits commit; never cancel a hold while a TransferReservedUnits attempt is SUBMITTED/UNKNOWN; after a VALID transfer only release is allowed; persist every provider receipt before submitting it.

### 7.4 Servicing (per scheduled payment)

```
SCHEDULED --(recordDate reached: TakeRecordDateSnapshot)--> snapshotTaken
--(dueDate reached: MarkPaymentDue)--> AWAITING_COLLECTION | OVERDUE
--(collection receipt: RecordPayerFunding)--> PARTIALLY_FUNDED → FUNDED
--(PreparePayoutBatch, maker) --(ApprovePayoutBatch, checker user + checker identity)
--(PAYOUT_EXECUTE per item: simulator pay → RecordPayoutStatus)--> all PAID/ZERO
--(CloseScheduledPayment)--> CLOSED ; after every payment CLOSED: RedeemAsset → REDEEMED
```

---

## 8. HTTP API

Base `/api`. JSON. Every mutating request requires `Idempotency-Key` (UUID); scope = (userId, method + route template, body digest). Identical replay → stored response. Same key, different body → 409 `IDEMPOTENCY_KEY_REUSED`. Missing key on a mutating route → 400.

Shared shapes:

```ts
type Action = { code: string; method: 'GET'|'POST'|'PATCH'; href: string };
type View = { id: string; status: string; revision: string; reasonCode?: string; allowedActions: Action[] };
type Accepted = { operationId: string; status: 'PENDING'; statusUrl: string };
type Challenge = { challengeId: string; keyId: string; domain: string; payloadBase64: string; display: object; expiresAt: string };
type Approval = { challengeId: string; signatureBase64?: string; useDemoWallet?: boolean };
type ErrorBody = { error: { code: string; message: string; requestId: string; fieldIssues?: {field: string; code: string}[]; existingUrl?: string } };
```

Approval rule: exactly one of `signatureBase64` or `useDemoWallet: true` (the latter only when `DEMO_WALLET_ENABLED`). The server verifies the signature against the challenge's stored bytes and key before accepting.

| Method and path | Permission | Body → response |
| --- | --- | --- |
| POST /invoices/submissions | invoices:create | multipart `file` (PDF ≤ `UPLOAD_MAX_BYTES`) → 202 View `{submissionId, statusUrl, eventsUrl}` |
| POST /bonds/submissions | bonds:create | multipart `file` + `fields` JSON (isin, faceValueMinor, fixedUnits, issueUnitPriceMinor, issueDate, maturityDate, couponSchedule[]) → 202 |
| GET /submissions/:id | owner org | View + `{draftFields, reviewIssues, versionId, assetId, verification}` |
| PATCH /submissions/:id/draft | owner org | `{expectedRevision, fields}` → View (allowlisted fields only; invalidates open challenges) |
| POST /submissions/:id/submit | owner org | `{expectedRevision}` → 202 (freezes version, VERIFY_SOURCE queued) |
| POST /submissions/:id/challenges | owner org | `{}` → Challenge over the RegistrationStatement (only in MATCHED) |
| POST /submissions/:id/attest | owner org | Approval → 202 Accepted (RegisterAsset queued) |
| POST /submissions/:id/withdraw | owner org | `{reasonCode}` → View |
| GET /assets/:assetId/ledger | assets:read, party or ops | View + projection + fresh `ReadAsset` (`?fresh=true`) |
| POST /assets/:assetId/challenges | role per action | `{action, terms}` where action ∈ `PAYER_DECISION`, `CUSTODIAN_DECISION`, `RECORD_VALUATION`, `VALUATION_DECISION`, `OPEN_OFFERING`, `CLOSE_OFFERING`, `CREATE_RESALE` → Challenge; server fills `operationId`, `assetId`, `expectedLedgerVersion` |
| POST /assets/:assetId/attestations | invoices:acknowledge or operations:verification | Approval → 202 |
| POST /assets/:assetId/valuations | operations:valuation | Approval → 202 |
| POST /assets/:assetId/valuation-decisions | invoices:accept-offer | Approval → 202 |
| POST /assets/:assetId/offerings | assets:offer | Approval → 202 |
| POST /assets/:assetId/resale-listings | marketplace:list | Approval → 202 |
| GET /assets/:assetId/offering-preview | assets:offer | `?totalUnits=&offeredUnits=&mode=` → unit face, unit price, retained, raise, errors |
| GET /offerings, GET /offerings/:id | marketplace:read | filters `assetId,status,mode,secondary,cursor` → `{items,nextCursor}` / View |
| POST /offerings/:id/close | owner | Approval (from `CLOSE_OFFERING` challenge) → 202 |
| POST /offerings/:id/purchases | marketplace:order or bonds:buy | `{units}` → 201 `{purchaseId, challenge}` (PUBLIC only) |
| POST /purchases/:id/confirm | buyer | Approval → 202 |
| GET /purchases/:id | buyer or seller | View + consent terms + settlement summary |
| POST /offerings/:id/quotes | invoices:offer (invitee FI) | `{totalMinor, expiresAt?}` → 201 `{purchaseId, challenge}` (SINGLE) |
| POST /quotes/:id/confirm | invitee | Approval → View AWAITING_SELLER_APPROVAL |
| POST /quotes/:id/challenges | seller | `{decision}` → Challenge (ACCEPT: institutional-sale bytes) |
| POST /quotes/:id/decision | seller | `{decision:'ACCEPT'|'REJECT', reasonCode?, approval?}` → 202 or View |
| POST /settlements/:id/cancel-challenges | buyer | `{reasonCode}` → Challenge (BeginReservationCancellation) |
| POST /settlements/:id/cancel | buyer | Approval → 202 |
| GET /settlements/:id | buyer, seller, ops | View + `{reservationStatus, paymentStatus, ownershipStatus, units, totalMinor}` |
| GET /holdings?assetId= / ?participantId= | party or ops | projection, `?fresh=true` reads ledger |
| GET /assets/:assetId/servicing | party or ops | schedule, payments, snapshots, batches, own entitlement |
| POST /operations/collections | operations:servicing | `{assetId, paymentId, amountMinor, reference}` → 202 (simulated incoming funds) |
| POST /operations/payouts/:assetId/:paymentId/prepare | operations:servicing | `{}` → 202 |
| POST /operations/payouts/:assetId/:paymentId/approve | operations:payout-approve, user ≠ preparer | `{digest}` → 202 (checker identity) |
| POST /operations/servicing/tick | operations:servicing | `{}` → runs scheduler now (dev and demos) |
| GET /operations/ledger-operations | operations:reconciliation | list with status filter |
| POST /operations/ledger-operations/:id/reconcile | operations:reconciliation | `{}` → 202 |
| GET /operations/discrepancies, POST /operations/discrepancies/:id/resolve | operations:reconciliation | |
| GET /operations/:operationId | any party | `{operationId, status, subjectId, reasonCode?, result?}` |
| GET /workflow-events | authenticated | SSE; `Last-Event-ID` resume; filtered to user's org subjects; heartbeat 15 s |
| GET /governance/ledger/status | governance:network | bootstrap state, participants, keys, definitions, caller IDs |
| POST /governance/ledger/bootstrap | governance:network | `{}` → runs bootstrap idempotently |
| POST /governance/ledger/claim-aliases | governance:network | `{alias, canonical}` → 202 |
| POST /governance/ledger/keys/:keyId/revoke | governance:network | `{category}` → 202 |
| POST /wallet/sign | DEMO_WALLET_ENABLED | `{challengeId}` → `{signatureBase64}` (own challenges only) |

Status codes: 400 malformed, 401, 403, 404 (also for resources the caller may not see), 409 duplicate/stale/conflict, 413 oversized, 415 not a PDF, 422 invalid terms/signature, 503 ledger or provider unavailable before durable acceptance. After 202, failures surface in `GET /operations/:id`, the resource View and SSE.

New permissions: `assets:offer`, `operations:valuation`, `operations:payout-approve`, `governance:network` (exists). New role `CITI_VALUATION` (`citival@tasr.demo`). Second ops user `citichecker@tasr.demo` (CITI_OPERATIONS + `operations:payout-approve`).

---

## 9. Workers, outbox and ledger operations

### 9.1 Job catalog

| jobType | dedupeKey | Handler outcome |
| --- | --- | --- |
| EXTRACT_DOCUMENT | `extract:<submissionId>:<documentId>` | fields + issues saved, REVIEW_REQUIRED |
| VERIFY_SOURCE | `verify:<versionId>` | MATCH → statement built, MATCHED; MISMATCH → REVIEW_REQUIRED; UNAVAILABLE → retry with backoff (max `VERIFY_MAX_ATTEMPTS`) |
| LEDGER_SUBMIT | `ledger:<ledgerOperationId>` | runs 9.2 |
| LEDGER_RECONCILE | `reconcile:<ledgerOperationId>:<attempt>` | replay per D6 |
| PAYMENT_HOLD | `hold:<settlementId>` | simulator placeHold → receipt saved → LEDGER_SUBMIT TransferReservedUnits; definitive failure → cancel path |
| PAYMENT_RELEASE | `release:<settlementId>` | requires settlement ledger state PAYMENT_RELEASE_PENDING and transferTxId → receipt → LEDGER_SUBMIT ConfirmPaymentReleased |
| PAYMENT_CANCEL | `cancel:<settlementId>` | requires ledger CANCELLATION_PENDING (or RESERVED with no hold) → cancel receipt → LEDGER_SUBMIT CancelReservation |
| PURCHASE_EXPIRY | `expiry:<purchaseId>` | RESERVED + no hold + expired → provider cancel (no hold) → CancelReservation; AWAITING_SIGNATURE expired → EXPIRED |
| OFFERING_CLOSE_DUE | `close:<offeringId>` | closesAt passed: owner-signed close cannot be produced by a worker, so mark `CLOSE_DUE` and notify the owner; with demo wallet auto-sign when `AUTO_CLOSE_WITH_DEMO_WALLET=true` |
| SERVICING_TICK | `tick:<date>:<n>` | for each scheduled payment: snapshot at recordDate, MarkPaymentDue at dueDate, refresh projections |
| PAYOUT_EXECUTE | `payout:<assetId>:<paymentId>:<holder>` | simulator pay → servicing receipt → LEDGER_SUBMIT RecordPayoutStatus; after last item CloseScheduledPayment; after last payment RedeemAsset |

Worker loop: claim up to `WORKER_BATCH` rows with `UPDATE ... SET status='RUNNING', leaseUntil=now()+lease WHERE id IN (SELECT id ... WHERE status='PENDING' AND nextAttemptAt<=now() ORDER BY nextAttemptAt FOR UPDATE SKIP LOCKED LIMIT n) RETURNING *`. Run handler outside the DB transaction. Persist outcome + next jobs + audit + workflow event in one transaction. Expired leases return to PENDING on startup and every loop. Backoff: `min(2^attempt * 500ms, 60s)` with jitter. Exhausted → `DEAD` + Discrepancy.

### 9.2 LedgerOperationService

```
submit(op):   insert LedgerOperation(INTENT) + OutboxMessage(LEDGER_SUBMIT) in caller's DB transaction
handler:      attemptNo++ ; insert LedgerAttempt ; ledger.submit({identity, contract, fn, args, transient})
  VALID                → status COMMITTED, resultJson, run onCommit projection (same DB tx), emit WorkflowEvent
  ENDORSEMENT_REJECTED → ERR code: status INVALID, errorCode, run onReject (subject → *_REJECTED / back to previous state)
  INVALID (MVCC etc.)  → retry same args (new attempt) up to LEDGER_MAX_ATTEMPTS
  UNKNOWN              → status UNKNOWN, enqueue LEDGER_RECONCILE
reconcile:    ReadOperationResult(submitterScope, operationId) for B-style ops and RegisterAsset; found → COMMITTED with stored result;
              otherwise resubmit identical args/transient (replay-safe); never mark INVALID from absence alone
```

Transient values are loaded from the referencing rows at submit time (never stored in `argsJson`). `submitterScope` per identity comes from `IdentityContract.ReadCallerIdentity`, cached at startup.

### 9.3 Projection handlers (`projection.service.ts`)

One handler per function, named in `LedgerOperation.onCommit`: `registered`, `attested`, `valued`, `valuationDecided`, `offeringOpened`, `offeringClosed`, `resaleListed`, `reserved`, `transferred`, `released`, `cancellationStarted`, `cancelled`, `snapshotTaken`, `paymentDue`, `funded`, `payoutPrepared`, `payoutApproved`, `payoutStatus`, `paymentClosed`, `redeemed`. Each updates Postgres from the WriteResult or returned record, then refreshes affected projections with ledger reads (`ReadAsset`, `ReadOffering`, `ReadHolding` for seller and buyer, `ReadSettlement`, `ReadScheduledPayment`, `ReadPayoutBatch`), audits, emits WorkflowEvent, and enqueues follow-up jobs.

---

## 10. Ledger emulator (`tools/ledger-emulator`)

Purpose: run the unmodified contract package for dev and integration tests.

- Builds the chaincode exactly like `main.go`: `contractapi.NewChaincode(&contract.AssetContract{}, contract.NewGovernanceContract(bootstrapCaller), &contract.IdentityContract{}, &contract.QueryContract{})`, where `bootstrapCaller` is the computed caller of identity `governance`.
- Identities: `governance`, `relay`, `checker` by default (`EMULATOR_IDENTITIES`), each with a self-signed ECDSA X.509 cert and MSP `Org1MSP`. `GetCreator()` returns a `msp.SerializedIdentity` protobuf so `cid.New(stub)` works.
- Each request runs serially under a mutex: fresh stub with buffered writes, `GetFunctionAndParameters` = `["<Contract>:<Function>", args...]`, invoke via `chaincode.Invoke(stub)`. Status 200 → apply writes, record events, tx VALID. Otherwise discard writes, return `ENDORSEMENT_REJECTED` with message.
- Composite keys via `shim.CreateCompositeKey`; partial scans iterate sorted keys with the composite prefix.
- Clock: `GetTxTimestamp` returns emulator clock (real time by default, settable).
- HTTP API (JSON): `POST /submit` and `POST /evaluate` `{identity, contract, function, args: string[], transient: {name: base64}, txId?}` → `{txId, outcome, payloadBase64?, message?, events[]}`; `GET /tx/:txId`; `GET /identities` → `{name: callerId}`; `POST /admin/clock {now}`; `POST /admin/fault {mode: "DROP_RESPONSE_AFTER_COMMIT"|"REJECT_BEFORE_COMMIT_TRANSPORT"|"MVCC_ONCE", count}`; `POST /admin/reset`; `GET /admin/state?prefix=` (debug).
- `cmd/golden`: marshals fixed sample values of every struct in 3.4 with Go and writes `{name, json, sha256}` fixtures into `backend/src/__tests__/fixtures/golden/`. TS unit tests assert byte equality.

Exit check P1: `go test ./...` in `tools/ledger-emulator` green; `go run ./cmd/golden` writes fixtures.

---

## 11. Configuration (`src/config/env.ts`, `.env.example`)

| Variable | Default | Notes |
| --- | --- | --- |
| NODE_ENV | development | |
| PORT | 3001 | |
| CORS_ORIGIN | http://localhost:5174 | |
| DATABASE_URL | postgresql://postgres:password@127.0.0.1:5432/tasr_dev | |
| DATABASE_URL_TEST | postgresql://postgres:password@127.0.0.1:5432/tasr_test | integration tests only |
| JWT_SECRET | (required outside development) | fail fast in production |
| ALLOW_OPEN_ROLE_SIGNUP | true in development | D12 |
| LEGACY_ROUTES_ENABLED | true | D9 |
| STORAGE_DIR | ./storage | private PDFs |
| UPLOAD_MAX_BYTES | 10485760 | |
| LEDGER_MODE | emulator | `emulator` or `gateway` |
| LEDGER_EMULATOR_URL | http://127.0.0.1:7545 | |
| DRUNIX_CHANNEL | mychannel | also used as `channelId` in all signed payloads |
| DRUNIX_CHAINCODE | trusted-asset | |
| DRUNIX_PEER_ENDPOINT | localhost:7051 | Gateway mode |
| DRUNIX_PEER_HOST_ALIAS | peer0.org1.example.com | |
| DRUNIX_PEER_TLS_CERT_PATH | (path) | |
| DRUNIX_IDENTITIES_FILE | ./config/drunix-identities.json | `{governance|relay|checker: {mspId, certPath, keyPath}}` |
| LEDGER_EVALUATE_TIMEOUT_MS / ENDORSE / SUBMIT / COMMIT | 5000 / 15000 / 5000 / 60000 | |
| LEDGER_MAX_ATTEMPTS | 5 | |
| DEMO_WALLET_ENABLED | true in development | |
| DEV_KEYS_FILE | ./.keys/dev-keys.json | |
| CHALLENGE_TTL_SECONDS | 600 | |
| PURCHASE_TTL_SECONDS | 900 | consent expiry (must be before offering close) |
| VERIFY_MAX_ATTEMPTS | 5 | |
| WORKER_POLL_MS / WORKER_BATCH / WORKER_LEASE_MS | 500 / 10 / 30000 | |
| SCHEDULER_INTERVAL_MS | 60000 | |
| SSE_POLL_MS / SSE_HEARTBEAT_MS | 500 / 15000 | |
| AUTO_CLOSE_WITH_DEMO_WALLET | false | |
| PAYMENT_PROVIDER_ID | ORG-PAYSIM | |
| SERVICING_AGENT_ID | ORG-CITI | |
| EMULATOR_PORT, EMULATOR_CHANNEL, EMULATOR_IDENTITIES | 7545, mychannel, governance,relay,checker | emulator process |
| HARVEY_BOOTSTRAP_IDENTITY | (Drunix peers only) | `base64url(MSP).base64url(clientId)` of the governance identity; emulator computes it itself |

---

## 12. Phases, files and exit checks

Each phase ends with: `npm test` green, `npx tsc --noEmit` clean, and the phase's own checks. Integration tests need Docker Postgres + emulator.

**P0 Foundation.** Branch (section 1). Add deps (6.2), Jest projects, `config/env.ts`, `container.ts` skeleton, `lib/http/*`, request-id middleware, `.gitignore` entries. Exit: app starts with validated config; existing 16 tests still pass.

**P1 Emulator.** Files in section 10. Exit: emulator tests green; golden fixtures written; a smoke script bootstraps governance through HTTP.

**P2 Core libs.** `lib/canonical/*`, `lib/crypto/*`, `lib/money.ts`, `lib/time.ts`, `lib/ids.ts`, `lib/ledger/errors.ts`, `middleware/idempotency.ts`, audit v2 helper. Exit: unit tests 14.1 groups U1–U5 green, including golden byte equality and Go-verifiable signatures (emulator accepts a TS-signed key enrollment).

**P3 Schema.** Prisma changes (6.1), migration with raw SQL partial index and checks, seed update (orgs with ledgerParticipantId, roles, users, SigningIdentity rows from dev keys, SimAccount balances: STEELCO 0, TATA 10 crore, CITI 100 crore, HDFC 50 crore, PRIYA 10 lakh, CHENNAI 0). `scripts/gen-dev-keys.ts`. Exit: `npx prisma migrate reset --force` then seed succeeds; integration test I0 (schema constraints) green.

**P4 Ledger layer.** Ports, emulator adapter, gateway adapter (compiles; manual check against Drunix later), typed contract wrappers, `LedgerOperationService`, outbox repository + runner, workflow events, `scripts/ledger-bootstrap.ts`, governance status endpoint. Delete old Drunix stubs. Exit: bootstrap runs twice without error against the emulator; I1 tests green.

**P5 Intake.** Storage, PDF extractor, fixture verifier, submission + registration services, challenge service, demo wallet, routes. Exit: I2 tests green; SteelCo reaches `AWAITING_PAYER_ACKNOWLEDGEMENT` on the emulator.

**P6 Gates.** Attestation + valuation services and routes. Exit: I3 tests green; asset reaches `VALUATION_ACCEPTED`.

**P7 Offerings.** Payment simulator adapter + tables, offering service, preview, close. Exit: I4 tests green.

**P8 Purchases and settlement.** Purchase service (PUBLIC + SINGLE quotes), settlement handlers, cancellation, expiry, resale. Exit: I5–I6 tests green; units conserved after every scenario.

**P9 Servicing.** Schedule builder (already used in P5), servicing service, tick, collections, payout maker/checker, execution, close, redeem. Exit: I7 tests green using the emulator clock.

**P10 Bonds.** Bond submission (form + PDF, no extraction), ISIN verifier fixture, fixed-unit statement with coupon schedule, PUBLIC primary sale, coupons, redemption. Exit: I8 tests green.

**P11 Platform.** Read APIs, workflow-view allowed actions, SSE, operations endpoints, discrepancy handling, legacy guard, signup restriction, Swagger. Exit: I9–I10 tests green.

**P12 Finish.** `scripts/e2e-invoice.ts`, `scripts/e2e-bond.ts`, `start.bat`, README, tracker updated. Exit: both e2e scripts pass against API + worker + emulator started by `start.bat`; `npm run test:all` green; `go test ./...` green in chaincode and emulator.

---

## 13. Demo data used by tests and scripts

- Invoice `INV-2026-0143`: SteelCo → Tata, ₹72,50,000 (`725000000` paise), issue 2026-11-01, due 2027-01-30, invoice number `SC/2026/0143`, FY `2026-27`. Valuation ₹70,00,000 (`700000000`). Split N = 10,000 → unit face `72500`, unit price `70000`. Offer 6,000, retain 4,000. Schedule: `PRINCIPAL-1`, recordDate 2027-01-27, dueDate 2027-01-30, amount `725000000`, payer ORG-TATA, agent ORG-CITI, account `CITI-COLL-INV-2026-0143`.
- Mismatch variant: invoice number contains `MISMATCH` → verifier MISMATCH (`AMOUNT_MISMATCH`). Timeout variant: `TIMEOUT` → UNAVAILABLE twice, then MATCH.
- Bond `MUN-CHN-2041`: Chennai, ISIN `INE0CHN20414`, face ₹10,00,00,000 (`10000000000`), fixed units 1,000,000 (unit face `10000`), issue unit price `10000`, issue 2026-12-01, maturity 2041-12-01, annual INTEREST payments of 7.5% (`750000000`) with record dates 15 days before each due date, final PRINCIPAL `10000000000`.

---

## 14. Test plan

Conventions: unit tests mock Prisma and use `fake-ledger.ts`; integration tests use a real test DB (truncate between tests) and the emulator (reset between files, clock set per test). Every integration scenario asserts: HTTP response, Postgres projection, ledger state via a fresh read, audit rows, and workflow events.

### 14.1 Unit tests (`src/__tests__/unit`)

**U1 Canonical JSON (go-json.ts)**
1. Every golden fixture: TS output bytes equal Go bytes and SHA-256 equal.
2. `omitempty` strings omitted when `""`; non-omitempty `fixedUnits: ""` present.
3. Embedded struct flattening order for Offering/OpenOfferingRequest.
4. `<`, `>`, `&`, U+2028 escaped exactly like Go.
5. Control character or lone surrogate in a signed field → `INVALID_SIGNED_FIELD`.
6. Unknown field in input object → error (no silent drop).
7. Non-ASCII (₹, Tamil text) emitted raw UTF-8 and matches the golden fixture.

**U2 Crypto**
1. Sign/verify round trip with domain prefix and zero byte.
2. Signature with wrong domain, flipped payload byte, or other key fails.
3. Public key Base64 decodes to exactly 32 bytes; wrong length rejected.
4. Proof of possession bytes equal Go's for a fixed key.

**U3 Money and quantities**
1. `parseMinor` rejects `"-1"`, `"01"`, `"1.0"`, `" 1"`, `""`, values above 9223372036854775807.
2. `mulExact` overflow detected at int64 bound.
3. `divExact` rejects remainders (mirrors `ExactUnitAmount`).
4. Formatting round trip for 0 and int64 max.

**U4 Domain rules**
1. Offering preview: N must divide face value and accepted valuation; offered ≤ total; total within min/max; SINGLE requires offered = total and an institution invitee; PUBLIC rejects invitee.
2. Purchase totals: units × price = total; overflow; expiry ≤ closesAt; expiry in the past rejected.
3. Schedule builder output passes a TS port of `engine.ValidateSchedule`: final PRINCIPAL equals face value and maturity; INTEREST before; record ≤ due; record ≥ issue; non-decreasing record dates; unique IDs.
4. Claim fingerprint normalization: case, whitespace and leading zeros in invoice numbers produce the same fingerprint; different FY produces a different one.
5. Submission state machine: every allowed transition passes; every other throws `INVALID_TRANSITION`.
6. Asset allowed actions per state and role table (7.2), including "no action for other orgs".

**U5 Ledger error mapping and tracker logic**
1. Message `"...ERR_STALE_ASSET..."` → code + 409; JSON parse error message → `ERR_CHAINCODE_INPUT` 422.
2. VALID → COMMITTED + projection called once; ENDORSEMENT_REJECTED → INVALID + onReject; INVALID MVCC → retry with same args; UNKNOWN → reconcile job queued.
3. Reconcile: `ReadOperationResult` found → COMMITTED without resubmitting; not found → identical resubmission; never INVALID from absence.
4. Max attempts → DEAD + Discrepancy.

**U6 Middleware**
1. Idempotency: missing key on POST → 400; replay returns cached status + body; same key, different body → 409; same key, different user → independent.
2. Legacy guard: ledger-registered asset → 409; legacy asset unaffected; `LEGACY_ROUTES_ENABLED=false` → 404 for legacy writes.
3. Signup: privileged role rejected when `ALLOW_OPEN_ROLE_SIGNUP=false`.
4. Config: missing `JWT_SECRET` in production fails startup; invalid `LEDGER_MODE` fails.

**U7 Adapters (no network)**
1. PDF extractor: labelled demo PDF → all fields; missing due date → issue `MISSING_FIELD:dueDate`; non-PDF bytes rejected.
2. Fixture verifier: MATCH signs a statement the emulator accepts (cross-checked in I2); MISMATCH and TIMEOUT behaviour; refuses to sign when the statement particulars differ from its record.
3. Payment simulator: hold reduces available, not balance; release moves funds once; repeat with the same idempotency key returns the same receipt; cancel without hold returns a SETTLEMENT_CANCELLED receipt with empty holdRef; insufficient funds → definitive failure.

### 14.2 Integration tests (`src/__tests__/integration`, DB + emulator)

**I0 Schema**
1. Duplicate (supplierOrgId, sha256) rejected by DB.
2. Second active primary offering for one asset rejected by the partial index; a secondary listing alongside is allowed.
3. Holding check constraints reject locked > owned and negatives.

**I1 Ledger bootstrap and tracker**
1. Bootstrap from empty → status endpoint shows 8 participants, keys, 2 definitions, active provider.
2. Bootstrap rerun → no errors, no changes.
3. Fault `DROP_RESPONSE_AFTER_COMMIT` on RegisterAsset → operation UNKNOWN → reconcile → COMMITTED with original result; asset exists once.
4. Fault `MVCC_ONCE` → second attempt commits; one LedgerOperation, two LedgerAttempts.
5. Emulator down → operation stays SUBMITTED/UNKNOWN, API keeps serving reads from projections, recovers after restart.

**I2 Intake and registration**
1. Happy path: upload → extract → review (no issues) → submit → MATCH → challenge → demo-wallet approval → REGISTERED; ledger asset state `AWAITING_PAYER_ACKNOWLEDGEMENT`, ledgerVersion `1`, EXTREF reserved.
2. Same PDF uploaded twice → 409 with `existingUrl`, audit row `DUPLICATE_UPLOAD`, no second submission.
3. Two concurrent uploads of the same PDF → exactly one 202, one 409.
4. Different PDF, same invoice (same claim fingerprint) → submit returns 409 `CLAIM_ALREADY_SUBMITTED`.
5. Oversized file → 413; `.txt` renamed `.pdf` → 415; empty file → 400.
6. Extraction issues → REVIEW_REQUIRED; PATCH with stale `expectedRevision` → 409; PATCH of non-allowlisted field (supplier) → 422.
7. Mismatch invoice → REVIEW_REQUIRED with `AMOUNT_MISMATCH`; nothing on ledger.
8. Timeout invoice → two UNAVAILABLE attempts then MATCH; VerificationAttempt rows 1..3.
9. Challenge expired → approval 422 `CHALLENGE_EXPIRED`; challenge reused → 409; draft edited after challenge → old challenge invalid.
10. Bad signature (random bytes) → 422, nothing queued.
11. Supplier key revoked on ledger before registration → operation INVALID `ERR_UNTRUSTED_KEY`, submission REGISTRATION_REJECTED, user-visible reason.
12. Tampered statement (backend bug simulation: change faceValue after signing) → `ERR_STATEMENT_MISMATCH` or `ERR_INVALID_SIGNATURE`, never registered.
13. Ledger already has the same verified reference (registered by another submission path) → `ERR_DUPLICATE_REFERENCE`.
14. Claim alias linked by governance then registration under the alias → `ERR_DUPLICATE_REFERENCE`.
15. Other org's user GET /submissions/:id → 404.
16. Idempotent replay of POST /submissions/:id/attest → same operationId, one ledger operation.

**I3 Gates and valuation**
1. Tata acknowledges → `AWAITING_CUSTODIAN_VERIFICATION`; Citi PASS → `AWAITING_VALUATION`; Citi values ₹70 L → `AWAITING_VALUATION_DECISION`; SteelCo accepts → `VALUATION_ACCEPTED`.
2. Tata disputes without reasonCode → 422; with reasonCode → `PAYER_DISPUTED`; no further actions offered.
3. Custodian FAIL → `CUSTODIAN_VERIFICATION_FAILED`; valuation challenge refused.
4. SteelCo user tries to acknowledge → 403; HDFC user → 404.
5. Valuation signed with custody key instead of valuation key → `ERR_INVALID_APPROVAL`.
6. Stale `expectedLedgerVersion` (two concurrent acknowledgements) → one COMMITTED, other `ERR_STALE_ASSET` surfaced as 409 in operation status.
7. Valuation currency USD → 422 before ledger; amount `0` → 422.
8. SteelCo rejects → `VALUATION_REJECTED`; offering challenge refused.
9. Document hash in payer approval differs from registered → `ERR_EVIDENCE_MISMATCH`.

**I4 Offerings**
1. PUBLIC N=10,000 offer 6,000 → offering OPEN, available 6,000; SteelCo holding owned 10,000 locked 6,000; asset totalUnits fixed, activeOfferingId set.
2. N=3 for ₹72.5 L → preview error and ledger `ERR_INEXACT_UNIT_AMOUNT` if forced.
3. Second primary offering while one is active → 409 from DB and `ERR_OFFERING_NOT_ALLOWED`.
4. closesAt in the past → 422 `ERR_INVALID_CLOSE_TIME`.
5. SINGLE to a non-institution (Priya) → `ERR_INSTITUTION_REQUIRED`; SINGLE with offered < total → `ERR_INVALID_SINGLE_OFFER`.
6. Close with no reservations → CLOSED, locked back to 0, activeOfferingId cleared; reopen with a different N → `ERR_INVALID_SUPPLY` (supply already fixed).
7. Close with an active reservation → CLOSING; reservation later settles → CLOSED automatically.
8. Offering after record date of PRINCIPAL (emulator clock) → `ERR_FINAL_RECORD_DATE`.

**I5 PUBLIC purchase and settlement**
1. Priya buys 100 units: consent → reserve → hold → transfer → release → COMPLETED. Ledger: Priya owns 100; SteelCo owns 9,900, locked 5,900; offering available 5,900; sim: Priya −₹70,000 posted, SteelCo +₹70,000.
2. Units conservation: sum of all holdings = totalUnits after every step (assert helper used in all I5–I9 tests).
3. Two buyers race for the last 200 units (available 300; each asks 200) → one RESERVED, one `ERR_INSUFFICIENT_UNITS`, no hold for the loser.
4. Purchase of more than available → 409 at consent creation (projection check) and ledger rejection if the projection is stale.
5. Replay of the same signed consent → same reservation, no double debit.
6. Same purchaseId with different units → `ERR_PURCHASE_CONFLICT`.
7. Tampered price in signed payload → `ERR_PURCHASE_TERMS_MISMATCH` or `ERR_INVALID_SIGNATURE`.
8. Consent expired before confirm → 422; expired after reservation with no hold → PURCHASE_EXPIRY cancels and units return to available.
9. Buyer with insufficient sim balance → hold fails → cancel receipt without holdRef → CANCELLED; units available again; no posting.
10. Buyer cancels after hold → BeginReservationCancellation → cancelHold → CancelReservation → CANCELLED, hold released, balance restored.
11. Cancel attempted while transfer UNKNOWN → refused until reconciliation resolves.
12. Lost provider response on release (fault in simulator) → retry with same settlementId returns the same receipt; exactly one posting.
13. Transfer response dropped (emulator fault) → reconcile by identical replay → PAYMENT_RELEASE_PENDING once.
14. Buyer A reads buyer B's purchase or settlement → 404.
15. Seller buys own offering → 422 (`buyerId == sellerId`).

**I6 SINGLE and resale**
1. SINGLE to HDFC: HDFC quote ₹69.5 L → SteelCo accepts (institutional-sale signature) → reserve with seller approval → settlement COMPLETED; HDFC owns 10,000 (or 1 unit when N=1).
2. SteelCo rejects quote → SELLER_REJECTED, nothing on ledger.
3. Quote from a non-invitee FI → 403 and ledger `ERR_PURCHASE_TERMS_MISMATCH` if forced.
4. Quote for fewer units than total → 422.
5. Public resale: Priya lists 50 at ₹71,000 → HDFC buys 50 → COMPLETED; primary offering pointer untouched.
6. Resale of more than free units (locked by another listing) → `ERR_INSUFFICIENT_FREE_UNITS`.
7. SINGLE resale requires both seller and invitee institutions; Priya SINGLE resale → `ERR_INSTITUTION_REQUIRED`; deal total enforced exactly.
8. Resale after maturity date → `ERR_ASSET_MATURED`.

**I7 Servicing (invoice)**
1. Clock → record date: tick takes snapshot (SteelCo 3,900, Priya 50, HDFC 50 + others as set up); trading now `ERR_FINAL_RECORD_DATE`.
2. Clock → due date: MarkPaymentDue → AWAITING_COLLECTION; clock + 1 day → OVERDUE.
3. Partial collection ₹50 L → PARTIALLY_FUNDED; remaining → FUNDED; excess collection → `ERR_EXCESS_COLLECTION`.
4. Reused collection reference with a different amount → `ERR_RECEIPT_REUSED`; identical replay → no double count.
5. Prepare payout before funded → `ERR_PAYMENT_NOT_DUE_OR_FUNDED`.
6. Prepare by ops user A, approve by the same user → 403 (app rule); approve via the same Fabric identity → `ERR_INVALID_BATCH_APPROVAL`; approve by checker user + checker identity → approved.
7. Approve with a wrong digest → `ERR_INVALID_BATCH_APPROVAL`.
8. Entitlements sum to the collected amount exactly, residual distributed by largest remainder (compare with `engine.Entitlements` via a 3-holder 1/1/1 case of ₹100).
9. One payout FAILED → retry pays → PAID; close refused until all PAID/ZERO (`ERR_PAYOUT_INCOMPLETE`).
10. Close → CLOSED; Redeem → REDEEMED; further offering/resale/purchase → `ERR_ASSET_MATURED` / `ERR_OFFERING_NOT_ALLOWED`.
11. Redeem with an open payment → `ERR_OPEN_OBLIGATION`.

**I8 Municipal bond**
1. Chennai submits bond (form + PDF) → ISIN verifier MATCH → register with fixed units → `AWAITING_CUSTODIAN_VERIFICATION` (no payer gate).
2. Citi PASS → `ELIGIBLE_FOR_OFFERING` (no valuation step).
3. PUBLIC offering at issue unit price: requesting another N → `ERR_INVALID_SUPPLY`.
4. Face value not divisible by fixed units → rejected before ledger and by `ERR_INEXACT_UNIT_AMOUNT`.
5. Coupon cycle: snapshot at record date, collection from Chennai, payout to holders, close; freeze between record date and snapshot (`ERR_RECORD_DATE_FREEZE`) checked by attempting a resale.
6. Final principal and redemption.

**I9 Platform**
1. SSE: subscriber receives the REGISTERED event; reconnect with `Last-Event-ID` gets missed events only; other org's subscriber does not receive it.
2. `GET /operations/:id` for each status (PENDING, COMMITTED, INVALID with reason, UNKNOWN).
3. Operator reconcile endpoint on an UNKNOWN operation resolves it.
4. Discrepancy opened on `ERR_INCONSISTENT_HOLDING` (forced via emulator state edit) and resolvable by operator.
5. Worker crash simulation: job leased, process killed (lease expiry) → picked up again, single effect.
6. Projection drift: emulator state changed directly → `?fresh=true` read shows ledger value and refreshes projection.

**I10 Legacy compatibility**
1. Existing seeded legacy invoice flow (create → acknowledge → verify → offer → accept) still works for a non-ledger asset.
2. Legacy acknowledge/offer on a ledger-registered asset → 409 `LEGACY_ROUTE_DISABLED_FOR_LEDGER_ASSET`.
3. Existing property tests remain green.

### 14.3 Go tests to add in the emulator module

1. Buffered writes discarded when the contract returns an error (register with bad signature leaves no ASSET key).
2. Partial composite scan returns holdings in key order and only for the asset.
3. Clock change affects `checkTradingCutoff`.
4. Caller IDs differ per identity; governance caller equals the bootstrap caller.
5. Golden fixtures regenerate deterministically.

### 14.4 End-to-end scripts

`scripts/e2e-invoice.ts`: logs in as each seeded user, runs I2.1 → I3.1 → I4.1 → I5.1 → I6.5 → I7.1–I7.10 via HTTP only, using `/operations/servicing/tick` and the emulator clock endpoint (through `POST /operations/dev/clock`, dev only, proxies the emulator). Prints each state and fails on any mismatch. `scripts/e2e-bond.ts`: I8 path.

---

## 15. Risks and open items

| Risk | Mitigation |
| --- | --- |
| Go `encoding/json` byte differences | Golden fixtures + restricted characters (3.4 rule 4) |
| contractapi rejects arguments with missing required fields | Wrappers always send every non-optional field; I1 covers each function at least once |
| `HARVEY_BOOTSTRAP_IDENTITY` cannot be injected into peer-launched chaincode containers on Drunix | Use `deployCCAAS` (chaincode as a service) where env can be set; emulator unaffected. Record result in `SPIKE_RESULTS.md` when deploying |
| Endorsement policy AND(Org1, Org2) with transient data | Gateway endorses on both orgs; transient is delivered to endorsers. Verify on Drunix in P12 manual check |
| Real clock on Drunix makes servicing demos slow | Use near-term dates for live demos; emulator clock for tests |
| `pdf-parse` debug-mode import bug | Import `pdf-parse/lib/pdf-parse.js` |
| Long-running offering close needs owner signature | Notify + optional demo-wallet auto close (`AUTO_CLOSE_WITH_DEMO_WALLET`) |
| Single relay identity shares operation-ID namespace | All operation IDs are UUIDv4 |

---

## 16. Command cheat sheet

```bash
# once per machine
cd backend && npm install && npx prisma generate
npm run keys:dev
docker start tasr-postgres || docker run -d --name tasr-postgres -e POSTGRES_PASSWORD=password -e POSTGRES_DB=tasr_dev -p 5432:5432 postgres:16
docker exec tasr-postgres psql -U postgres -c "CREATE DATABASE tasr_test"   # ignore error if it exists
npx prisma migrate reset --force          # dev DB, runs seed

# run (four terminals)
npm run emulator                          # tools/ledger-emulator on :7545
npm run ledger:bootstrap
npm run dev                               # API :3001
npm run dev:worker                        # worker

# tests
npm test                                  # unit
npm run test:int                          # integration (DB + emulator)
cd ../tools/ledger-emulator && go test ./...
cd ../../chaincode/trusted-asset && go test ./...
npm run e2e:invoice && npm run e2e:bond   # from backend/, with API + worker + emulator running
```
