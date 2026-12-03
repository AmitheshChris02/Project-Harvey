import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Only invoice/asset data and everything that cascades from it (submissions, valuations,
// listings, financing requests, settlements, payouts, transactions). Leaves identity/auth
// tables AND simulator account balances untouched, so demo logins and funded balances survive.
const TABLES = [
  'FinancingResponse', 'FinancingRequest', 'OutboxMessage', 'EventCheckpoint',
  'PayoutItem', 'PayoutBatch', 'CollectionReceipt', 'SnapshotEntry', 'RecordDateSnapshot',
  'ScheduledPayment', 'PaymentReceipt', 'PaymentOperation',
  'PurchaseConsent', 'Holding', 'ValuationDecision', 'BondValuationTerms', 'ValuationRecord',
  'AssetAttestation', 'VerificationAttempt', 'SignedEvidence', 'SubmissionVersion',
  'SubmissionDocument', 'DocumentBlob', 'AssetSubmission', 'MarketplaceOrder', 'MarketplaceListing',
  'AuditEvent', 'SettlementWorkflow', 'LedgerTransaction', 'BusinessTransactionEvent',
  'BusinessTransaction', 'Asset',
];

async function main() {
  await prisma.$transaction(
    TABLES.map((table) => prisma.$executeRawUnsafe(`TRUNCATE TABLE "${table}" RESTART IDENTITY CASCADE`)),
  );
  console.log(`Truncated ${TABLES.length} tables.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
