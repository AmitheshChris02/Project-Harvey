BEGIN;

-- The old simulation records cannot be converted into confirmed ledger rows.
-- Stop before dropping data so existing environments can plan their cutover.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Asset")
        OR EXISTS (SELECT 1 FROM "MarketplaceListing")
        OR EXISTS (SELECT 1 FROM "MarketplaceOrder")
        OR EXISTS (SELECT 1 FROM "SettlementWorkflow")
        OR EXISTS (SELECT 1 FROM "BusinessTransaction" WHERE "amount" IS NOT NULL)
        OR EXISTS (SELECT 1 FROM "BusinessTransactionEvent" WHERE "amount" IS NOT NULL)
    THEN
        RAISE EXCEPTION 'Legacy Harvey data exists. Use a fresh database or migrate the existing records before applying the unified rail schema.';
    END IF;
END
$$;

-- DropForeignKey
ALTER TABLE "InvoiceDetail" DROP CONSTRAINT "InvoiceDetail_assetId_fkey";

-- DropForeignKey
ALTER TABLE "BondDetail" DROP CONSTRAINT "BondDetail_assetId_fkey";

-- DropForeignKey
ALTER TABLE "BondHolding" DROP CONSTRAINT "BondHolding_assetId_fkey";

-- DropForeignKey
ALTER TABLE "AssetDocument" DROP CONSTRAINT "AssetDocument_assetId_fkey";

-- DropIndex
DROP INDEX "Asset_assetId_key";

-- DropIndex
DROP INDEX "MarketplaceListing_idempotencyKey_key";

-- DropIndex
DROP INDEX "MarketplaceOrder_idempotencyKey_key";

-- AlterTable
ALTER TABLE "Asset" DROP CONSTRAINT "Asset_pkey",
DROP COLUMN "assetType",
DROP COLUMN "createdAt",
DROP COLUMN "currentOwnerId",
DROP COLUMN "dueDateOrMaturity",
DROP COLUMN "faceValue",
DROP COLUMN "id",
DROP COLUMN "issuerOrOriginatorId",
DROP COLUMN "legalInstrumentType",
DROP COLUMN "lifecycleStatus",
DROP COLUMN "obligorId",
DROP COLUMN "pledgeStatus",
DROP COLUMN "transferRestrictions",
DROP COLUMN "verificationStatus",
ADD COLUMN     "assetTypeCode" TEXT NOT NULL,
ADD COLUMN     "attributesHash" TEXT NOT NULL,
ADD COLUMN     "claimNamespace" TEXT NOT NULL,
ADD COLUMN     "counterpartyParticipantId" TEXT,
ADD COLUMN     "definitionVersion" INTEGER NOT NULL,
ADD COLUMN     "documentHash" TEXT NOT NULL,
ADD COLUMN     "faceValueMinor" BIGINT NOT NULL,
ADD COLUMN     "ledgerChannel" TEXT NOT NULL,
ADD COLUMN     "ledgerVersion" TEXT NOT NULL,
ADD COLUMN     "maturityDate" DATE NOT NULL,
ADD COLUMN     "originatorParticipantId" TEXT NOT NULL,
ADD COLUMN     "registeredAt" TIMESTAMPTZ(3) NOT NULL,
ADD COLUMN     "totalUnits" BIGINT,
ADD COLUMN     "verifiedReference" TEXT NOT NULL,
ALTER COLUMN "currency" DROP DEFAULT,
ALTER COLUMN "issueDate" SET DATA TYPE DATE,
ALTER COLUMN "ledgerTxId" SET NOT NULL,
ALTER COLUMN "ledgerState" DROP DEFAULT,
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3),
ADD CONSTRAINT "Asset_pkey" PRIMARY KEY ("assetId");

-- AlterTable
ALTER TABLE "BusinessTransaction" DROP COLUMN "amount",
ADD COLUMN     "amountMinor" BIGINT,
ADD COLUMN     "requestHash" TEXT,
ADD COLUMN     "subjectId" TEXT,
ADD COLUMN     "subjectType" TEXT;

-- AlterTable
ALTER TABLE "BusinessTransactionEvent" DROP COLUMN "amount",
ADD COLUMN     "amountMinor" BIGINT;

-- AlterTable
ALTER TABLE "LedgerTransaction" ADD COLUMN     "attempt" INTEGER,
ADD COLUMN     "blockNumber" BIGINT,
ADD COLUMN     "proposalHash" TEXT;

-- AlterTable
ALTER TABLE "SettlementWorkflow" DROP COLUMN "amount",
DROP COLUMN "assetId",
DROP COLUMN "buyerId",
DROP COLUMN "completedAt",
DROP COLUMN "currency",
DROP COLUMN "expiresAt",
DROP COLUMN "failureReason",
DROP COLUMN "fundsHeldAt",
DROP COLUMN "sellerId",
ADD COLUMN     "failureCode" TEXT,
ADD COLUMN     "ownershipTxId" TEXT,
ADD COLUMN     "paymentProvider" TEXT,
ADD COLUMN     "releaseTxId" TEXT,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "MarketplaceListing" DROP COLUMN "businessTransactionId",
DROP COLUMN "idempotencyKey",
DROP COLUMN "price",
DROP COLUMN "quantity",
DROP COLUMN "remainingQuantity",
DROP COLUMN "sellerId",
DROP COLUMN "sellerOrgId",
ADD COLUMN     "availableUnits" BIGINT NOT NULL,
ADD COLUMN     "dealTotalMinor" BIGINT,
ADD COLUMN     "inviteeParticipantId" TEXT,
ADD COLUMN     "ledgerOfferingId" TEXT NOT NULL,
ADD COLUMN     "ledgerTxId" TEXT NOT NULL,
ADD COLUMN     "listedUnits" BIGINT NOT NULL,
ADD COLUMN     "reservedUnits" BIGINT NOT NULL,
ADD COLUMN     "saleRoute" TEXT NOT NULL,
ADD COLUMN     "sellerParticipantId" TEXT NOT NULL,
ADD COLUMN     "unitPriceMinor" BIGINT,
ALTER COLUMN "currency" DROP DEFAULT,
ALTER COLUMN "status" DROP DEFAULT,
ALTER COLUMN "expiresAt" SET NOT NULL,
ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "MarketplaceOrder" DROP COLUMN "businessTransactionId",
DROP COLUMN "buyerId",
DROP COLUMN "buyerOrgId",
DROP COLUMN "currency",
DROP COLUMN "idempotencyKey",
DROP COLUMN "price",
DROP COLUMN "quantity",
ADD COLUMN     "ledgerReservationTxId" TEXT,
ALTER COLUMN "status" DROP DEFAULT,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3);

-- DropTable
DROP TABLE "InvoiceDetail";

-- DropTable
DROP TABLE "BondDetail";

-- DropTable
DROP TABLE "BondHolding";

-- DropTable
DROP TABLE "AssetDocument";

-- CreateTable
CREATE TABLE "LedgerParticipant" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "registrarIdentity" TEXT NOT NULL,
    "admitted" BOOLEAN NOT NULL DEFAULT false,
    "financialInstitution" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LedgerParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SigningIdentity" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "registry" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "publicKeyBase64" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "ledgerTxId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SigningIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetSubmission" (
    "id" TEXT NOT NULL,
    "assetTypeCode" TEXT NOT NULL,
    "originatorParticipantId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "draftFields" JSONB,
    "reviewIssues" JSONB,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AssetSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionDocument" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubmissionDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionVersion" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definitionVersion" INTEGER NOT NULL,
    "reviewedFields" JSONB NOT NULL,
    "documentHash" TEXT NOT NULL,
    "attributesHash" TEXT NOT NULL,
    "claimFingerprint" TEXT NOT NULL,
    "claimNamespace" TEXT,
    "verifiedReference" TEXT,
    "signedStatement" BYTEA,
    "registeredAssetId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "SubmissionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignedEvidence" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "issuerId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "payload" BYTEA,
    "storageKey" TEXT,
    "signature" BYTEA,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignedEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationAttempt" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reasonCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "VerificationAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAttestation" (
    "assetId" TEXT NOT NULL,
    "gateCode" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "signerKeyId" TEXT NOT NULL,
    "proofHash" TEXT NOT NULL,
    "reasonCode" TEXT,
    "ledgerTxId" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AssetAttestation_pkey" PRIMARY KEY ("assetId","gateCode")
);

-- CreateTable
CREATE TABLE "ValuationRecord" (
    "assetId" TEXT NOT NULL,
    "valuationId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "signerKeyId" TEXT NOT NULL,
    "proofHash" TEXT NOT NULL,
    "ledgerTxId" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ValuationRecord_pkey" PRIMARY KEY ("assetId","valuationId")
);

-- CreateTable
CREATE TABLE "ValuationDecision" (
    "assetId" TEXT NOT NULL,
    "valuationId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "signerKeyId" TEXT NOT NULL,
    "proofHash" TEXT NOT NULL,
    "ledgerTxId" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ValuationDecision_pkey" PRIMARY KEY ("assetId","valuationId")
);

-- CreateTable
CREATE TABLE "Holding" (
    "assetId" TEXT NOT NULL,
    "holderParticipantId" TEXT NOT NULL,
    "ownedUnits" BIGINT NOT NULL,
    "lockedUnits" BIGINT NOT NULL,
    "ledgerTxId" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Holding_pkey" PRIMARY KEY ("assetId","holderParticipantId")
);

-- CreateTable
CREATE TABLE "PurchaseConsent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT,
    "channelId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "ledgerOfferingId" TEXT NOT NULL,
    "buyerParticipantId" TEXT NOT NULL,
    "sellerParticipantId" TEXT NOT NULL,
    "units" BIGINT NOT NULL,
    "unitPriceMinor" BIGINT,
    "totalMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "buyerKeyId" TEXT NOT NULL,
    "sellerKeyId" TEXT,
    "payload" BYTEA NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "buyerSignature" BYTEA NOT NULL,
    "sellerSignature" BYTEA,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOperation" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT,
    "payoutItemId" TEXT,
    "providerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "providerRef" TEXT,
    "holdRef" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaymentOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceipt" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "operationId" TEXT,
    "keyId" TEXT NOT NULL,
    "payload" BYTEA NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "signature" BYTEA NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulatorAccount" (
    "id" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "balanceMinor" BIGINT NOT NULL DEFAULT 0,
    "heldMinor" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SimulatorAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulatorEntry" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "operationKey" TEXT NOT NULL,
    "balanceDeltaMinor" BIGINT NOT NULL,
    "heldDeltaMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulatorEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledPayment" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "payerParticipantId" TEXT NOT NULL,
    "payingAgentId" TEXT NOT NULL,
    "collectionAccountRef" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "collectedMinor" BIGINT NOT NULL DEFAULT 0,
    "outstandingMinor" BIGINT NOT NULL,
    "recordDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "due" BOOLEAN NOT NULL DEFAULT false,
    "overdue" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "ledgerTxId" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ScheduledPayment_pkey" PRIMARY KEY ("assetId","paymentId")
);

-- CreateTable
CREATE TABLE "RecordDateSnapshot" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "totalUnits" BIGINT NOT NULL,
    "ledgerTxId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordDateSnapshot_pkey" PRIMARY KEY ("assetId","paymentId")
);

-- CreateTable
CREATE TABLE "SnapshotEntry" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "holderParticipantId" TEXT NOT NULL,
    "units" BIGINT NOT NULL,

    CONSTRAINT "SnapshotEntry_pkey" PRIMARY KEY ("assetId","paymentId","holderParticipantId")
);

-- CreateTable
CREATE TABLE "CollectionReceipt" (
    "receiptId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "status" TEXT NOT NULL,
    "ledgerTxId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionReceipt_pkey" PRIMARY KEY ("receiptId")
);

-- CreateTable
CREATE TABLE "PayoutBatch" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "maker" TEXT NOT NULL,
    "checker" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PREPARED',
    "ledgerTxId" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PayoutBatch_pkey" PRIMARY KEY ("assetId","paymentId")
);

-- CreateTable
CREATE TABLE "PayoutItem" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "holderParticipantId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "ledgerTxId" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PayoutItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxMessage" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMPTZ(3),
    "leaseToken" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OutboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCheckpoint" (
    "channelId" TEXT NOT NULL,
    "consumer" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "eventIndex" INTEGER NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventCheckpoint_pkey" PRIMARY KEY ("channelId","consumer")
);

-- CreateIndex
CREATE INDEX "LedgerParticipant_organizationId_idx" ON "LedgerParticipant"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerParticipant_channelId_participantId_key" ON "LedgerParticipant"("channelId", "participantId");

-- CreateIndex
CREATE INDEX "SigningIdentity_channelId_ownerId_idx" ON "SigningIdentity"("channelId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "SigningIdentity_channelId_registry_keyId_key" ON "SigningIdentity"("channelId", "registry", "keyId");

-- CreateIndex
CREATE INDEX "AssetSubmission_originatorParticipantId_status_idx" ON "AssetSubmission"("originatorParticipantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionDocument_storageKey_key" ON "SubmissionDocument"("storageKey");

-- CreateIndex
CREATE INDEX "SubmissionDocument_submissionId_sha256_idx" ON "SubmissionDocument"("submissionId", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionVersion_registeredAssetId_key" ON "SubmissionVersion"("registeredAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionVersion_submissionId_version_key" ON "SubmissionVersion"("submissionId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "SignedEvidence_versionId_kind_issuerId_keyId_payloadHash_key" ON "SignedEvidence"("versionId", "kind", "issuerId", "keyId", "payloadHash");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationAttempt_versionId_provider_attempt_key" ON "VerificationAttempt"("versionId", "provider", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "AssetAttestation_operationId_key" ON "AssetAttestation"("operationId");

-- CreateIndex
CREATE INDEX "Holding_holderParticipantId_idx" ON "Holding"("holderParticipantId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseConsent_orderId_key" ON "PurchaseConsent"("orderId");

-- CreateIndex
CREATE INDEX "PurchaseConsent_assetId_ledgerOfferingId_idx" ON "PurchaseConsent"("assetId", "ledgerOfferingId");

-- CreateIndex
CREATE INDEX "PaymentOperation_settlementId_kind_idx" ON "PaymentOperation"("settlementId", "kind");

-- CreateIndex
CREATE INDEX "PaymentOperation_payoutItemId_idx" ON "PaymentOperation"("payoutItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_providerId_idempotencyKey_key" ON "PaymentOperation"("providerId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_providerId_reference_key" ON "PaymentReceipt"("providerId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "SimulatorAccount_participantId_currency_key" ON "SimulatorAccount"("participantId", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "SimulatorEntry_accountId_operationKey_key" ON "SimulatorEntry"("accountId", "operationKey");

-- CreateIndex
CREATE INDEX "ScheduledPayment_status_dueDate_idx" ON "ScheduledPayment"("status", "dueDate");

-- CreateIndex
CREATE INDEX "ScheduledPayment_recordDate_idx" ON "ScheduledPayment"("recordDate");

-- CreateIndex
CREATE INDEX "CollectionReceipt_assetId_paymentId_idx" ON "CollectionReceipt"("assetId", "paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutItem_assetId_paymentId_holderParticipantId_key" ON "PayoutItem"("assetId", "paymentId", "holderParticipantId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxMessage_dedupeKey_key" ON "OutboxMessage"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxMessage_status_nextAttemptAt_idx" ON "OutboxMessage"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "Asset_assetTypeCode_ledgerState_idx" ON "Asset"("assetTypeCode", "ledgerState");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_ledgerChannel_claimNamespace_verifiedReference_key" ON "Asset"("ledgerChannel", "claimNamespace", "verifiedReference");

-- CreateIndex
CREATE INDEX "BusinessTransaction_subjectType_subjectId_idx" ON "BusinessTransaction"("subjectType", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_channelId_ledgerTransactionId_key" ON "LedgerTransaction"("channelId", "ledgerTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_businessTransactionId_attempt_key" ON "LedgerTransaction"("businessTransactionId", "attempt");

-- CreateIndex
CREATE INDEX "SettlementWorkflow_state_updatedAt_idx" ON "SettlementWorkflow"("state", "updatedAt");

-- CreateIndex
CREATE INDEX "MarketplaceListing_status_expiresAt_idx" ON "MarketplaceListing"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceListing_assetId_ledgerOfferingId_key" ON "MarketplaceListing"("assetId", "ledgerOfferingId");

-- CreateIndex
CREATE INDEX "MarketplaceOrder_listingId_status_idx" ON "MarketplaceOrder"("listingId", "status");

-- AddForeignKey
ALTER TABLE "SettlementWorkflow" ADD CONSTRAINT "SettlementWorkflow_id_fkey" FOREIGN KEY ("id") REFERENCES "PurchaseConsent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceListing" ADD CONSTRAINT "MarketplaceListing_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerParticipant" ADD CONSTRAINT "LedgerParticipant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionDocument" ADD CONSTRAINT "SubmissionDocument_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssetSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionVersion" ADD CONSTRAINT "SubmissionVersion_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssetSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionVersion" ADD CONSTRAINT "SubmissionVersion_registeredAssetId_fkey" FOREIGN KEY ("registeredAssetId") REFERENCES "Asset"("assetId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignedEvidence" ADD CONSTRAINT "SignedEvidence_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "SubmissionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationAttempt" ADD CONSTRAINT "VerificationAttempt_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "SubmissionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAttestation" ADD CONSTRAINT "AssetAttestation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationRecord" ADD CONSTRAINT "ValuationRecord_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationDecision" ADD CONSTRAINT "ValuationDecision_assetId_valuationId_fkey" FOREIGN KEY ("assetId", "valuationId") REFERENCES "ValuationRecord"("assetId", "valuationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Holding" ADD CONSTRAINT "Holding_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseConsent" ADD CONSTRAINT "PurchaseConsent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketplaceOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "SettlementWorkflow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_payoutItemId_fkey" FOREIGN KEY ("payoutItemId") REFERENCES "PayoutItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "PaymentOperation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulatorEntry" ADD CONSTRAINT "SimulatorEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SimulatorAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledPayment" ADD CONSTRAINT "ScheduledPayment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordDateSnapshot" ADD CONSTRAINT "RecordDateSnapshot_assetId_paymentId_fkey" FOREIGN KEY ("assetId", "paymentId") REFERENCES "ScheduledPayment"("assetId", "paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SnapshotEntry" ADD CONSTRAINT "SnapshotEntry_assetId_paymentId_fkey" FOREIGN KEY ("assetId", "paymentId") REFERENCES "RecordDateSnapshot"("assetId", "paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionReceipt" ADD CONSTRAINT "CollectionReceipt_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PaymentReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionReceipt" ADD CONSTRAINT "CollectionReceipt_assetId_paymentId_fkey" FOREIGN KEY ("assetId", "paymentId") REFERENCES "ScheduledPayment"("assetId", "paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutBatch" ADD CONSTRAINT "PayoutBatch_assetId_paymentId_fkey" FOREIGN KEY ("assetId", "paymentId") REFERENCES "ScheduledPayment"("assetId", "paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutItem" ADD CONSTRAINT "PayoutItem_assetId_paymentId_fkey" FOREIGN KEY ("assetId", "paymentId") REFERENCES "PayoutBatch"("assetId", "paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Holding" ADD CONSTRAINT "Holding_valid_units"
    CHECK ("ownedUnits" >= 0 AND "lockedUnits" >= 0 AND "lockedUnits" <= "ownedUnits");

ALTER TABLE "MarketplaceListing" ADD CONSTRAINT "MarketplaceListing_valid_units"
    CHECK ("listedUnits" > 0 AND "availableUnits" >= 0 AND "reservedUnits" >= 0
           AND "reservedUnits" <= "listedUnits" - "availableUnits");

ALTER TABLE "PurchaseConsent" ADD CONSTRAINT "PurchaseConsent_positive_amount"
    CHECK ("units" > 0 AND "totalMinor" > 0 AND ("unitPriceMinor" IS NULL OR "unitPriceMinor" > 0));

ALTER TABLE "ScheduledPayment" ADD CONSTRAINT "ScheduledPayment_balances"
    CHECK ("amountMinor" > 0 AND "collectedMinor" >= 0 AND "outstandingMinor" >= 0
           AND "outstandingMinor" = "amountMinor" - "collectedMinor" AND "recordDate" <= "dueDate");

ALTER TABLE "SimulatorAccount" ADD CONSTRAINT "SimulatorAccount_valid_balance"
    CHECK ("balanceMinor" >= 0 AND "heldMinor" >= 0 AND "heldMinor" <= "balanceMinor");

COMMIT;
