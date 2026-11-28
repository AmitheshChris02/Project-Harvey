-- The product supports only two self-service account types. Legacy RBAC
-- assignment tables held the discontinued stakeholder personas.
CREATE TYPE "AccountType" AS ENUM ('INDIVIDUAL', 'ORGANIZATION');

ALTER TABLE "User"
  ADD COLUMN "accountType" "AccountType" NOT NULL DEFAULT 'ORGANIZATION';

DROP TABLE "RolePermission";
DROP TABLE "UserRoleAssignment";
DROP TABLE "Permission";
DROP TABLE "Role";

-- Remove the discontinued role-demo identities if this migration is applied
-- to an existing local development database.
DELETE FROM "User"
WHERE "email" IN (
  'steelco@tasr.demo', 'tata@tasr.demo', 'citi@tasr.demo',
  'hdfc@tasr.demo', 'chennai@tasr.demo', 'priya@tasr.demo',
  'citiops@tasr.demo', 'admin@tasr.demo', 'verifier@tasr.demo',
  'citival@tasr.demo', 'citichecker@tasr.demo'
);
