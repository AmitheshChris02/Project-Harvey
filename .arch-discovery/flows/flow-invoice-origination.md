# Flow 1 – Invoice origination → ledger registration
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
