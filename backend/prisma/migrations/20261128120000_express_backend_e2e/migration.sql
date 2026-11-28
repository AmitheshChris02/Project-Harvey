-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "activeOfferingId" TEXT,
ADD COLUMN     "chainState" TEXT,
ADD COLUMN     "claimFingerprint" BYTEA,
ADD COLUMN     "claimNamespace" TEXT,
ADD COLUMN     "counterpartyParticipantId" TEXT,
ADD COLUMN     "currentValuationId" TEXT,
ADD COLUMN     "custodianAttestationId" TEXT,
ADD COLUMN     "definitionVersion" INTEGER,
ADD COLUMN     "documentHash" BYTEA,
ADD COLUMN     "faceValueMinor" BIGINT,
ADD COLUMN     "fixedUnits" BIGINT,
ADD COLUMN     "issueUnitPriceMinor" BIGINT,
ADD COLUMN     "ledgerVersion" BIGINT,
ADD COLUMN     "originatorParticipantId" TEXT,
ADD COLUMN     "schedule" JSONB,
ADD COLUMN     "submissionVersionId" TEXT,
ADD COLUMN     "totalUnits" BIGINT,
ADD COLUMN     "verifiedReference" TEXT;

-- AlterTable
ALTER TABLE "AuditEvent" ADD COLUMN     "jobId" TEXT,
ADD COLUMN     "ledgerTxId" TEXT,
ADD COLUMN     "previousState" TEXT,
ADD COLUMN     "reasonCode" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "resultingState" TEXT,
ADD COLUMN     "submissionId" TEXT,
ADD COLUMN     "submissionVersionId" TEXT;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "financialInstitution" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kycStatus" TEXT NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "ledgerParticipantId" TEXT;

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestDigest" BYTEA NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "responseStatus" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SigningIdentity" (
    "keyId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "userId" TEXT,
    "purpose" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL DEFAULT 'ED25519',
    "publicKeyBase64" TEXT NOT NULL,
    "ledgerCategory" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "enrolledOnLedger" BOOLEAN NOT NULL DEFAULT false,
    "validFrom" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "SigningIdentity_pkey" PRIMARY KEY ("keyId")
);

-- CreateTable
CREATE TABLE "AssetSubmission" (
    "id" TEXT NOT NULL,
    "assetTypeCode" TEXT NOT NULL,
    "supplierOrgId" TEXT NOT NULL,
    "submittedByUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "statusReasonCode" TEXT,
    "draftFields" JSONB,
    "reviewIssues" JSONB,
    "draftRevision" INTEGER NOT NULL DEFAULT 1,
    "currentVersionId" TEXT,
    "assetId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "AssetSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionDocument" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "supplierOrgId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" BYTEA NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "SubmissionDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionVersion" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "documentId" TEXT NOT NULL,
    "definitionVersion" INTEGER NOT NULL,
    "supplierOrgId" TEXT NOT NULL,
    "buyerOrgId" TEXT,
    "documentNumber" TEXT NOT NULL,
    "financialYear" TEXT,
    "documentType" TEXT NOT NULL,
    "issueDate" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "faceValueMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "attributes" JSONB NOT NULL,
    "claimFingerprint" BYTEA NOT NULL,
    "attributesHash" BYTEA NOT NULL,
    "assetId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "statementBytes" BYTEA,
    "verifiedReference" TEXT,
    "supplierKeyId" TEXT,
    "supplierSignature" BYTEA,
    "issuerEnvelope" BYTEA,
    "signedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "SubmissionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimIdentity" (
    "assetTypeCode" TEXT NOT NULL,
    "claimFingerprint" BYTEA NOT NULL,
    "submissionId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "ClaimIdentity_pkey" PRIMARY KEY ("assetTypeCode","claimFingerprint")
);

-- CreateTable
CREATE TABLE "SignedEvidence" (
    "id" TEXT NOT NULL,
    "submissionVersionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "issuerId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "payload" BYTEA NOT NULL,
    "payloadSha256" BYTEA NOT NULL,
    "isSimulated" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "SignedEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationAttempt" (
    "id" TEXT NOT NULL,
    "submissionVersionId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "attemptNo" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "reasonCode" TEXT,
    "evidenceId" TEXT,
    "startedAt" TIMESTAMPTZ NOT NULL,
    "finishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "VerificationAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SigningChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "payload" BYTEA NOT NULL,
    "purpose" TEXT NOT NULL,
    "action" TEXT,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "context" JSONB,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "consumedAt" TIMESTAMPTZ,
    "signature" BYTEA,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SigningChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAttestation" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "gateCode" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "signerKeyId" TEXT NOT NULL,
    "documentHash" BYTEA NOT NULL,
    "evidenceHash" BYTEA,
    "reasonCode" TEXT,
    "approvalPayload" BYTEA NOT NULL,
    "signature" BYTEA NOT NULL,
    "ledgerOperationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "AssetAttestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationRecord" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "custodianAttestationId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "calculationHash" BYTEA,
    "signerKeyId" TEXT NOT NULL,
    "approvalPayload" BYTEA NOT NULL,
    "signature" BYTEA NOT NULL,
    "ledgerOperationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "ValuationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationDecision" (
    "id" TEXT NOT NULL,
    "valuationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "reasonCode" TEXT,
    "signerKeyId" TEXT NOT NULL,
    "approvalPayload" BYTEA NOT NULL,
    "signature" BYTEA NOT NULL,
    "ledgerOperationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "ValuationDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Offering" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "ownerParticipantId" TEXT NOT NULL,
    "valuationId" TEXT,
    "mode" TEXT NOT NULL,
    "secondary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "totalUnits" BIGINT NOT NULL,
    "offeredUnits" BIGINT NOT NULL,
    "availableUnits" BIGINT NOT NULL,
    "reservedUnits" BIGINT NOT NULL DEFAULT 0,
    "unitFaceMinor" BIGINT NOT NULL,
    "unitPriceMinor" BIGINT,
    "dealTotalMinor" BIGINT,
    "currency" TEXT NOT NULL,
    "inviteeParticipantId" TEXT,
    "closesAt" TIMESTAMPTZ NOT NULL,
    "ledgerOperationId" TEXT NOT NULL,
    "closeOperationId" TEXT,
    "ledgerVersion" BIGINT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Offering_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holding" (
    "assetId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "ownedUnits" BIGINT NOT NULL,
    "lockedUnits" BIGINT NOT NULL,
    "refreshedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holding_pkey" PRIMARY KEY ("assetId","participantId")
);

-- CreateTable
CREATE TABLE "PurchaseConsent" (
    "purchaseId" TEXT NOT NULL,
    "offeringId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "buyerParticipantId" TEXT NOT NULL,
    "sellerParticipantId" TEXT NOT NULL,
    "buyerUserId" TEXT NOT NULL,
    "units" BIGINT NOT NULL,
    "unitPriceMinor" BIGINT,
    "totalMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "channelId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "canonicalPayload" BYTEA NOT NULL,
    "payloadDigest" BYTEA NOT NULL,
    "signature" BYTEA,
    "sellerKeyId" TEXT,
    "sellerSignature" BYTEA,
    "status" TEXT NOT NULL,
    "failureCode" TEXT,
    "ledgerOperationId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "PurchaseConsent_pkey" PRIMARY KEY ("purchaseId")
);

-- CreateTable
CREATE TABLE "SettlementCase" (
    "settlementId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "offeringId" TEXT NOT NULL,
    "buyerParticipantId" TEXT NOT NULL,
    "sellerParticipantId" TEXT NOT NULL,
    "units" BIGINT NOT NULL,
    "totalMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "ledgerState" TEXT NOT NULL,
    "sagaState" TEXT NOT NULL,
    "holdRef" TEXT,
    "holdReceipt" BYTEA,
    "releaseReceipt" BYTEA,
    "cancelReceipt" BYTEA,
    "transferTxId" TEXT,
    "reservationTxId" TEXT,
    "cancelReasonCode" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "SettlementCase_pkey" PRIMARY KEY ("settlementId")
);

-- CreateTable
CREATE TABLE "ScheduledPaymentProjection" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recordDate" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "collectedMinor" BIGINT NOT NULL DEFAULT 0,
    "outstandingMinor" BIGINT NOT NULL,
    "status" TEXT NOT NULL,
    "due" BOOLEAN NOT NULL DEFAULT false,
    "overdue" BOOLEAN NOT NULL DEFAULT false,
    "snapshotTaken" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ScheduledPaymentProjection_pkey" PRIMARY KEY ("assetId","paymentId")
);

-- CreateTable
CREATE TABLE "PayoutBatchProjection" (
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "maker" TEXT NOT NULL,
    "checker" TEXT,
    "preparedByUserId" TEXT,
    "approvedByUserId" TEXT,
    "items" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "PayoutBatchProjection_pkey" PRIMARY KEY ("assetId","paymentId")
);

-- CreateTable
CREATE TABLE "CollectionReceipt" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "payerParticipantId" TEXT NOT NULL,
    "receiptBytes" BYTEA NOT NULL,
    "proofHash" BYTEA NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "CollectionReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutExecution" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "holderParticipantId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "receiptBytes" BYTEA,
    "proofHash" BYTEA,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "PayoutExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerOperation" (
    "id" TEXT NOT NULL,
    "contractName" TEXT NOT NULL,
    "functionName" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "identityName" TEXT NOT NULL,
    "argsJson" JSONB NOT NULL,
    "transientRefs" JSONB,
    "argsDigest" BYTEA NOT NULL,
    "status" TEXT NOT NULL,
    "resultJson" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "onCommit" TEXT,
    "onReject" TEXT,
    "context" JSONB,
    "businessTransactionId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "LedgerOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAttempt" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "attemptNo" INTEGER NOT NULL,
    "txId" TEXT,
    "submittedAt" TIMESTAMPTZ,
    "finishedAt" TIMESTAMPTZ,
    "outcome" TEXT,
    "code" TEXT,
    "message" TEXT,

    CONSTRAINT "LedgerAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxMessage" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 8,
    "nextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMPTZ,
    "lastErrorCode" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "OutboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowEvent" (
    "id" BIGSERIAL NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "organizationIds" TEXT[],
    "status" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Discrepancy" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedBy" TEXT,
    "resolution" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Discrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimAccount" (
    "participantId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "balanceMinor" BIGINT NOT NULL,
    "heldMinor" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SimAccount_pkey" PRIMARY KEY ("participantId")
);

-- CreateTable
CREATE TABLE "SimHold" (
    "holdRef" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "buyerParticipantId" TEXT NOT NULL,
    "sellerParticipantId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "termsDigest" BYTEA NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SimHold_pkey" PRIMARY KEY ("holdRef")
);

-- CreateTable
CREATE TABLE "SimOperation" (
    "operationRef" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "settlementId" TEXT,
    "resultJson" JSONB NOT NULL,
    "receiptBytes" BYTEA,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimOperation_pkey" PRIMARY KEY ("operationRef")
);

-- CreateTable
CREATE TABLE "SimPosting" (
    "id" TEXT NOT NULL,
    "operationRef" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "deltaMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimPosting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_scope_key_key" ON "IdempotencyRecord"("scope", "key");

-- CreateIndex
CREATE INDEX "SigningIdentity_participantId_purpose_idx" ON "SigningIdentity"("participantId", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "AssetSubmission_currentVersionId_key" ON "AssetSubmission"("currentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetSubmission_assetId_key" ON "AssetSubmission"("assetId");

-- CreateIndex
CREATE INDEX "AssetSubmission_supplierOrgId_status_idx" ON "AssetSubmission"("supplierOrgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionDocument_supplierOrgId_sha256_key" ON "SubmissionDocument"("supplierOrgId", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionVersion_operationId_key" ON "SubmissionVersion"("operationId");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionVersion_submissionId_version_key" ON "SubmissionVersion"("submissionId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationAttempt_jobId_attemptNo_key" ON "VerificationAttempt"("jobId", "attemptNo");

-- CreateIndex
CREATE INDEX "SigningChallenge_subjectType_subjectId_idx" ON "SigningChallenge"("subjectType", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetAttestation_ledgerOperationId_key" ON "AssetAttestation"("ledgerOperationId");

-- CreateIndex
CREATE INDEX "AssetAttestation_assetId_gateCode_idx" ON "AssetAttestation"("assetId", "gateCode");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationRecord_ledgerOperationId_key" ON "ValuationRecord"("ledgerOperationId");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationDecision_ledgerOperationId_key" ON "ValuationDecision"("ledgerOperationId");

-- CreateIndex
CREATE INDEX "ValuationDecision_valuationId_idx" ON "ValuationDecision"("valuationId");

-- CreateIndex
CREATE UNIQUE INDEX "Offering_ledgerOperationId_key" ON "Offering"("ledgerOperationId");

-- CreateIndex
CREATE INDEX "Offering_assetId_status_idx" ON "Offering"("assetId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseConsent_ledgerOperationId_key" ON "PurchaseConsent"("ledgerOperationId");

-- CreateIndex
CREATE INDEX "PurchaseConsent_offeringId_status_idx" ON "PurchaseConsent"("offeringId", "status");

-- CreateIndex
CREATE INDEX "SettlementCase_sagaState_idx" ON "SettlementCase"("sagaState");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionReceipt_reference_key" ON "CollectionReceipt"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutExecution_reference_key" ON "PayoutExecution"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutExecution_assetId_paymentId_holderParticipantId_key" ON "PayoutExecution"("assetId", "paymentId", "holderParticipantId");

-- CreateIndex
CREATE INDEX "LedgerOperation_status_idx" ON "LedgerOperation"("status");

-- CreateIndex
CREATE INDEX "LedgerOperation_subjectType_subjectId_idx" ON "LedgerOperation"("subjectType", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAttempt_txId_key" ON "LedgerAttempt"("txId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAttempt_operationId_attemptNo_key" ON "LedgerAttempt"("operationId", "attemptNo");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxMessage_dedupeKey_key" ON "OutboxMessage"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxMessage_status_nextAttemptAt_idx" ON "OutboxMessage"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "SimHold_settlementId_key" ON "SimHold"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "SimOperation_idempotencyKey_key" ON "SimOperation"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_submissionVersionId_key" ON "Asset"("submissionVersionId");

-- CreateIndex
CREATE INDEX "AuditEvent_resourceType_resourceId_idx" ON "AuditEvent"("resourceType", "resourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_ledgerParticipantId_key" ON "Organization"("ledgerParticipantId");

-- AddForeignKey
ALTER TABLE "SubmissionDocument" ADD CONSTRAINT "SubmissionDocument_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssetSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionVersion" ADD CONSTRAINT "SubmissionVersion_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssetSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerAttempt" ADD CONSTRAINT "LedgerAttempt_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "LedgerOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimPosting" ADD CONSTRAINT "SimPosting_operationRef_fkey" FOREIGN KEY ("operationRef") REFERENCES "SimOperation"("operationRef") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Raw SQL not expressible in Prisma schema (plan section 6.1)
-- At most one active primary offering per asset; secondary resale listings are unrestricted.
CREATE UNIQUE INDEX "Offering_one_active_primary" ON "Offering"("assetId")
  WHERE "secondary" = false AND "status" IN ('PENDING_OPEN', 'OPEN', 'CLOSING');

ALTER TABLE "Offering" ADD CONSTRAINT "Offering_units_check"
  CHECK ("availableUnits" >= 0 AND "availableUnits" <= "offeredUnits" AND "reservedUnits" >= 0 AND "offeredUnits" <= "totalUnits");

ALTER TABLE "Holding" ADD CONSTRAINT "Holding_units_check"
  CHECK ("ownedUnits" >= 0 AND "lockedUnits" >= 0 AND "lockedUnits" <= "ownedUnits");

ALTER TABLE "SimAccount" ADD CONSTRAINT "SimAccount_balance_check"
  CHECK ("balanceMinor" >= 0 AND "heldMinor" >= 0 AND "heldMinor" <= "balanceMinor");

ALTER TABLE "SubmissionVersion" ADD CONSTRAINT "SubmissionVersion_face_value_check" CHECK ("faceValueMinor" > 0);
ALTER TABLE "PurchaseConsent" ADD CONSTRAINT "PurchaseConsent_amounts_check" CHECK ("units" > 0 AND "totalMinor" > 0);
