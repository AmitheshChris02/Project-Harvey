BEGIN;

-- Coupon collection account signed inside couponTerms.
ALTER TABLE "BondValuationTerms" ADD COLUMN "collectionAccount" TEXT;
UPDATE "BondValuationTerms" t
SET "collectionAccount" = b."cachedResponse"->'terms'->'couponTerms'->>'collectionAccount'
FROM "BusinessTransaction" b
WHERE b.id = t."valuationId" AND b."assetId" = t."assetId";
ALTER TABLE "BondValuationTerms" ALTER COLUMN "collectionAccount" SET NOT NULL;

-- People behind the payout maker and checker ledger identities.
ALTER TABLE "PayoutBatch" ADD COLUMN "makerUserId" TEXT, ADD COLUMN "checkerUserId" TEXT;

CREATE TABLE "FinancingRequest" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "sellerParticipantId" TEXT NOT NULL,
  "route" TEXT NOT NULL CHECK ("route" IN ('PUBLIC','DIRECT','ALL_INSTITUTIONS')),
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "totalUnits" BIGINT NOT NULL CHECK ("totalUnits" > 0),
  "offeredUnits" BIGINT NOT NULL CHECK ("offeredUnits" > 0 AND "offeredUnits" <= "totalUnits"),
  "directInstitutionId" TEXT,
  "currency" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "expectedLedgerVersion" TEXT NOT NULL,
  "ledgerOfferingId" TEXT NOT NULL,
  "selectedResponseId" TEXT,
  "operationId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "FinancingRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancingRequest_direct_check" CHECK (("route" = 'DIRECT') = ("directInstitutionId" IS NOT NULL)),
  CONSTRAINT "FinancingRequest_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("assetId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FinancingRequest_ledgerOfferingId_key" ON "FinancingRequest"("ledgerOfferingId");
CREATE UNIQUE INDEX "FinancingRequest_selectedResponseId_key" ON "FinancingRequest"("selectedResponseId");
CREATE UNIQUE INDEX "FinancingRequest_idempotencyKey_key" ON "FinancingRequest"("idempotencyKey");
CREATE INDEX "FinancingRequest_route_status_expiresAt_idx" ON "FinancingRequest"("route", "status", "expiresAt");
-- One active financing mandate per asset across all routes.
CREATE UNIQUE INDEX "FinancingRequest_one_active_per_asset" ON "FinancingRequest"("assetId")
  WHERE "status" IN ('OPEN', 'SELECTED', 'LISTED');

CREATE TABLE "FinancingResponse" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "institutionParticipantId" TEXT NOT NULL,
  "decision" TEXT NOT NULL CHECK ("decision" IN ('ACCEPTED','DECLINED')),
  "status" TEXT NOT NULL DEFAULT 'CURRENT',
  "quoteTotalMinor" BIGINT,
  "currency" TEXT,
  "quoteExpiresAt" TIMESTAMPTZ(3),
  "reasonCode" TEXT,
  "keyId" TEXT,
  "payload" BYTEA,
  "payloadHash" TEXT,
  "signature" BYTEA,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "FinancingResponse_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancingResponse_quote_check" CHECK (
    ("decision" = 'DECLINED' AND "quoteTotalMinor" IS NULL) OR
    ("decision" = 'ACCEPTED' AND "quoteTotalMinor" > 0 AND "currency" IS NOT NULL AND "quoteExpiresAt" IS NOT NULL
      AND "payload" IS NOT NULL AND "signature" IS NOT NULL)),
  CONSTRAINT "FinancingResponse_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "FinancingRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FinancingResponse_requestId_institutionParticipantId_key"
  ON "FinancingResponse"("requestId", "institutionParticipantId");

COMMIT;
