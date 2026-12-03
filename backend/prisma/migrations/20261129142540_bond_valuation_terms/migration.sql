BEGIN;
ALTER TABLE "ValuationRecord"
  ADD COLUMN "minUnits" BIGINT,
  ADD COLUMN "maxUnits" BIGINT,
  ADD COLUMN "unitPriceMinor" BIGINT,
  ADD CONSTRAINT "ValuationRecord_unit_terms_check" CHECK (
    num_nonnulls("minUnits","maxUnits","unitPriceMinor") = 0 OR
    (num_nonnulls("minUnits","maxUnits","unitPriceMinor") = 3 AND
     "minUnits" > 0 AND "maxUnits" >= "minUnits" AND "unitPriceMinor" > 0)
  );

UPDATE "ValuationRecord" v
SET "minUnits" = (b."cachedResponse"->'terms'->>'minUnits')::bigint,
    "maxUnits" = (b."cachedResponse"->'terms'->>'maxUnits')::bigint,
    "unitPriceMinor" = (b."cachedResponse"->'terms'->>'unitPriceMinor')::bigint
FROM "BusinessTransaction" b
WHERE b.id = v."valuationId" AND b."assetId" = v."assetId"
  AND b.type = 'CUSTODIAN_VALUATION' AND b."workflowState" = 'COMPLETED'
  AND (b."cachedResponse"->'terms') ?& ARRAY['minUnits','maxUnits','unitPriceMinor'];

CREATE TABLE "BondValuationTerms" (
  "assetId" TEXT NOT NULL,
  "valuationId" TEXT NOT NULL,
  "projectValueMinor" BIGINT NOT NULL CHECK ("projectValueMinor" > 0),
  "annualCouponBps" INTEGER NOT NULL CHECK ("annualCouponBps" >= 0),
  "paymentsPerYear" SMALLINT NOT NULL CHECK ("paymentsPerYear" > 0),
  PRIMARY KEY ("assetId","valuationId"),
  FOREIGN KEY ("assetId","valuationId") REFERENCES "ValuationRecord" ("assetId","valuationId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMIT;
