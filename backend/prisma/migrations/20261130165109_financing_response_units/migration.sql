-- Buyer-chosen unit quantity and the fixed per-unit price it was quoted at
-- (= the custodian's accepted valuation unit price), so a quote is units * unitPriceMinor
-- rather than an arbitrary total.
ALTER TABLE "FinancingResponse" ADD COLUMN "units" BIGINT;
ALTER TABLE "FinancingResponse" ADD COLUMN "unitPriceMinor" BIGINT;
