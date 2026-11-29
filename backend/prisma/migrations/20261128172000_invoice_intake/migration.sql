BEGIN;

ALTER TABLE "AssetSubmission" ADD COLUMN "channelId" TEXT NOT NULL DEFAULT 'harvey';
DROP INDEX "AssetSubmission_originatorParticipantId_status_idx";
CREATE INDEX "AssetSubmission_channelId_originatorParticipantId_status_idx"
    ON "AssetSubmission"("channelId", "originatorParticipantId", "status");

ALTER TABLE "SubmissionDocument" ADD COLUMN "supplierDocumentKey" TEXT;
CREATE UNIQUE INDEX "SubmissionDocument_supplierDocumentKey_key"
    ON "SubmissionDocument"("supplierDocumentKey");

COMMIT;
