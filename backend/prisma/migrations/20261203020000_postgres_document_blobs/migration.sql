-- PostgreSQL BYTEA document storage (D-03 revised, D-23).
-- Retire disposable local-disk SubmissionDocument rows before replacing storageKey with blobId.
DELETE FROM "SubmissionDocument";

-- CreateTable
CREATE TABLE "DocumentBlob" (
    "id" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentBlob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DocumentBlob_size_check" CHECK (octet_length("content") = "sizeBytes")
);

-- Store pre-compressed PDF binaries out-of-line in TOAST without redundant compression CPU.
ALTER TABLE "DocumentBlob" ALTER COLUMN "content" SET STORAGE EXTERNAL;

-- CreateIndex
CREATE INDEX "DocumentBlob_sha256_idx" ON "DocumentBlob"("sha256");

-- AlterTable: SubmissionDocument
DROP INDEX IF EXISTS "SubmissionDocument_storageKey_key";

ALTER TABLE "SubmissionDocument"
    DROP COLUMN "storageKey",
    ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'INVOICE_PDF',
    ADD COLUMN "blobId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionDocument_blobId_key" ON "SubmissionDocument"("blobId");

-- CreateIndex
CREATE INDEX "SubmissionDocument_submissionId_kind_idx" ON "SubmissionDocument"("submissionId", "kind");

-- AddForeignKey
ALTER TABLE "SubmissionDocument" ADD CONSTRAINT "SubmissionDocument_blobId_fkey"
    FOREIGN KEY ("blobId") REFERENCES "DocumentBlob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
