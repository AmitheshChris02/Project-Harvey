-- The product supports only two self-service account types. RBAC is retained
-- internally for authorization of chaincode operations, but is not exposed
-- as a selectable account type.
CREATE TYPE "AccountType" AS ENUM ('INDIVIDUAL', 'ORGANIZATION');

ALTER TABLE "User"
  ADD COLUMN "accountType" "AccountType" NOT NULL DEFAULT 'ORGANIZATION';

-- Remove the discontinued role-demo identities if this migration is applied
-- to an existing local development database.
DELETE FROM "User"
WHERE "email" IN (
  'steelco@tasr.demo', 'tata@tasr.demo', 'citi@tasr.demo',
  'hdfc@tasr.demo', 'chennai@tasr.demo', 'priya@tasr.demo',
  'citiops@tasr.demo', 'admin@tasr.demo', 'verifier@tasr.demo',
  'citival@tasr.demo', 'citichecker@tasr.demo'
);
