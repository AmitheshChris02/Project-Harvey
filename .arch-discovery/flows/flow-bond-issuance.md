# Flow 2 – Municipal bond issuance (this branch's feature)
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
