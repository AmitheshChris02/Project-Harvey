# ADR & Handoff: PostgreSQL Document Storage and Unified Invoice/Bond PDF Intake

**Date:** 2026-12-03
**Status:** Implemented (`20261203020000_postgres_document_blobs`)
**Decision IDs:** `D-03 (Revised)`, `D-23`, `D-24`, `D-25`, `D-26` (cross-referenced in [Trusted Asset & Settlement Rail Backend and Drunix Implementation Blueprint.md](../Trusted%20Asset%20&%20Settlement%20Rail%20Backend%20and%20Drunix%20Implementation%20Blueprint.md))

---

## 1. Context & Problem Statement

1. **Fragile local-disk PDF storage for invoices:** `backend/src/integrations/documents/storage.ts` wrote uploaded invoice PDFs into `PRIVATE_DOCUMENT_DIR` (`.private-documents/` inside the `backend/` working tree). Although `.private-documents/` was gitignored, files sat inside the repository checkout on local disk, were omitted from PostgreSQL backups, could not be shared across separate API and worker containers/hosts, and required compensating delete logic (`discardDocument`) because filesystem writes and Prisma transactions are not mutually atomic.
2. **Unanchored bond documents:** Municipal bond issuance (`backend/src/routes/bonds.routes.ts`, `frontend/src/features/bond/wizard/BondIssueForm.tsx`) accepted JSON only, computing `documentHash = sha256("<issuanceReference>:<description>")` in the browser with no offering PDF uploaded, extracted, or persisted.
3. **No authorized PDF inspection path:** Neither the originating organization nor Citibank Operations (`operations:verification`) could view or download submitted PDFs during review or custodian verification.
4. **Blueprint drift:** Original decision `D-03` specified external object storage (MinIO/S3) for document binaries, introducing extra infrastructure overhead unnecessary for the hackathon MVP.

---

## 2. Architectural Decisions

### D-03 (Revised): Document Storage Strategy — PostgreSQL `BYTEA` Behind `DocumentStore` Port
- **Decision:** For the hackathon MVP, PostgreSQL `BYTEA` stores document binaries, eliminating external object-storage infrastructure (MinIO/S3) and removing the `.private-documents/` local-disk store. All binary reads and writes go exclusively through a dedicated `DocumentStore` port interface (`backend/src/ports/document-store.port.ts`), keeping business services independent of the underlying storage engine. MinIO/S3 remains a drop-in future adapter if document volume, throughput, or backup size justify migration.
- **Alternatives rejected:**
  - *Keep local disk (`.private-documents/`):* Fails multi-process/container deployments, excluded from DB backups, requires non-atomic compensating file cleanup.
  - *PostgreSQL Large Objects (`lo_*`):* Unsupported natively by Prisma (requires raw SQL), leaks orphan objects without `lo_unlink` / `vacuumlo`, and streaming is unnecessary for ≤10 MiB uploads already buffered by `busboy`.
  - *Hardcode Prisma `Bytes` directly inside services without a port:* Violates `D-19` and couples intake/worker/download logic to Postgres if S3 is introduced later.

### D-23: Isolated `DocumentBlob` Table with `STORAGE EXTERNAL` and Single-Transaction Persistence
- **Decision:** Store raw PDF bytes in a separate `DocumentBlob` table (`id`, `content BYTEA`, `sizeBytes BIGINT`, `sha256 TEXT`, `createdAt TIMESTAMPTZ`), referenced 1:1 from `SubmissionDocument.blobId` (`ON DELETE RESTRICT`). Configure `ALTER TABLE "DocumentBlob" ALTER COLUMN "content" SET STORAGE EXTERNAL` and `CHECK (octet_length("content") = "sizeBytes")`. Persist `DocumentBlob`, `AssetSubmission`, `SubmissionDocument`, `OutboxMessage`, and `AuditEvent` inside a **single Prisma transaction**. Store one blob row per uploaded document (per-originator dedupe via `supplierDocumentKey`, never cross-tenant blob sharing).
- **Rationale:**
  - Prisma fetches all scalar columns on queried models unless restricted with `select`; isolating `content` in `DocumentBlob` ensures list/detail queries and `submissionView` spreads can never accidentally load or leak multi-megabyte binaries.
  - PDFs use internal Flate compression; `STORAGE EXTERNAL` stores chunks out-of-line in TOAST without wasting CPU on redundant `pglz`/`lz4` compression.
  - Single-transaction writes eliminate uncertain-commit compensation logic.
  - Avoiding global cross-tenant content-addressed deduplication prevents cross-organization existence side-channels and retention coupling.

### D-24: Unified PDF-First Async Intake & Server-Anchored `documentHash` for Invoices and Bonds
- **Decision:** Both `INVOICE` (`kind = INVOICE_PDF`) and `MUNICIPAL_BOND` (`kind = BOND_OFFERING_DOCUMENT`) originations follow the same multi-step asynchronous submission lifecycle:
  1. `POST /api/{invoices|bonds}/submissions` — `multipart/form-data` (`file` field, ≤10 MiB, `%PDF-` magic-byte verified).
  2. Outbox extraction (`EXTRACT_INVOICE` / `EXTRACT_BOND`) — verifies `sha256` against stored `DocumentBlob`, extracts labelled fields via `pdf-parse`, records `draftFields` and `reviewIssues`, and transitions status to `READY_FOR_REVIEW`, `REVIEW_REQUIRED`, or `EXTRACTION_FAILED`.
  3. `PATCH .../draft` — optimistic concurrency (`expectedRevision`) to review/complete extracted fields.
  4. `POST .../verify` — creates `SubmissionVersion` with `documentHash` taken strictly from the server-verified `SubmissionDocument.sha256` (never client input) and queues `VERIFY_INVOICE` (`GST_IRN`) or `VERIFY_BOND` (`SEBI_ISIN`).
  5. `POST .../challenges` & `POST .../attest` — verifies originator signature and queues `REGISTER_INVOICE` or `REGISTER_BOND` (handled by the shared Drunix registration worker).
- **Rationale:** Guarantees every `documentHash` anchored on Drunix corresponds to an authentic stored PDF and upholds Blueprint Section 1.3 (one shared lifecycle engine across asset classes).

### D-25: Scoped Off-Ledger Document Read Authorization
- **Decision:** Expose `GET /api/documents/:id/content` behind `authenticate`. Authorize access **only** if:
  1. The caller's admitted ledger participant on the submission's channel matches `AssetSubmission.originatorParticipantId`, **or**
  2. The caller holds the `operations:verification` permission on the custodian participant (`citi`).
  Serve bytes from `DocumentStore.get(blobId)` after re-verifying `sha256`, with headers `Content-Type: application/pdf`, `Content-Disposition: inline; filename="<sanitized>"`, `Cache-Control: private, max-age=3600`, and `X-Content-Type-Options: nosniff`. Raw documents remain strictly off-ledger (`D-18`).
- **Rationale:** Gives originators/issuers and Citibank's custodian verification desk direct access to inspect source PDFs before ledger attestation, while blocking investors, unrelated originators, and unauthenticated callers.

### D-26: Originator Identity Locking, Organization Lookup & Dynamic Participant Signing
- **Decision:**
  - In draft review modals (Invoice and Bond), bind the Originator / Municipal Issuer name read-only to the authenticated user's organization (`user.organization` preferred over unverified OCR strings).
  - Use `/api/payer-lookup` + `OrgCombobox` consistently across both `MyInvoicesPage` and `SubmissionTracker` for invoice obligor selection.
  - Resolve submission signing keys dynamically via `participantKeyId(channelId, originatorParticipantId)` (`steelco-signing`, `bharat-signing`, `chennai-signing`) instead of hardcoding `'steelco-signing'`.
- **Rationale:** Eliminates UI drift between `/invoices` and `/invoices/new`, prevents originators from spoofing another organization's name in drafts, and unlocks multi-originator and municipal bond signing with zero per-tenant hardcoding.

---

## 3. Target Schema & Port Contracts

### Prisma Models (`backend/prisma/schema.prisma`)

```prisma
model DocumentBlob {
  id        String              @id @default(uuid())
  content   Bytes               // PostgreSQL BYTEA (STORAGE EXTERNAL)
  sizeBytes BigInt
  sha256    String
  createdAt DateTime            @default(now()) @db.Timestamptz(3)
  document  SubmissionDocument?

  @@index([sha256])
}

model SubmissionDocument {
  id                  String          @id @default(uuid())
  submissionId        String
  submission          AssetSubmission @relation(fields: [submissionId], references: [id])
  kind                String          @default("INVOICE_PDF")
  blobId              String          @unique
  blob                DocumentBlob    @relation(fields: [blobId], references: [id], onDelete: Restrict)
  fileName            String
  contentType         String
  sizeBytes           BigInt
  supplierDocumentKey String?         @unique
  sha256              String
  uploadedBy          String
  createdAt           DateTime        @default(now()) @db.Timestamptz(3)

  @@index([submissionId, sha256])
  @@index([submissionId, kind])
}
```

### Storage Port (`backend/src/ports/document-store.port.ts`)

```ts
export interface StoredBlob {
  blobId: string;
  sha256: string;
  sizeBytes: bigint;
}

export interface DocumentStore {
  put(tx: Prisma.TransactionClient, bytes: Buffer): Promise<StoredBlob>;
  get(blobId: string): Promise<Buffer>;
}
```

---

## 4. Consequences & Operational Notes

- **Database backup sizing:** PostgreSQL dumps now include `DocumentBlob` rows (bounded at ≤10 MiB per upload). Acceptable for MVP/demo scale; revisit with an S3/MinIO `DocumentStore` implementation when volume warrants it.
- **Dev database reset:** `backend/scripts/clear-db.ts` must include `DocumentBlob` in its `TRUNCATE ... CASCADE` list; `PRIVATE_DOCUMENT_DIR` and `backend/.private-documents/` are retired.
