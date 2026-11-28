/**
 * TASR — Database seed
 *
 * Creates the minimum viable dataset for end-to-end UI testing:
 *   • One Organisation + User per required role
 *   • One invoice (SteelCo → Tata Motors, PENDING acknowledgement)
 *   • One municipal bond (Chennai Municipal, ACTIVE / DISTRIBUTING)
 *
 * Run:  npx ts-node --project tsconfig.json prisma/seed.ts
 *   or: npm run db:seed   (once the script entry is added to package.json)
 */

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { seedRail } from '../src/seed/rail-seed';
import { ensureDevKeys } from '../src/config/dev-keys';

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function id() {
  return randomUUID();
}

async function upsertOrg(name: string, mspId: string) {
  return prisma.organization.upsert({
    where: { name },
    update: { mspId },
    create: { id: id(), name, mspId },
  });
}

async function upsertUser(
  email: string,
  plainPassword: string,
  name: string,
  orgId: string,
  accountType: 'INDIVIDUAL' | 'ORGANIZATION',
) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`  ✓ user already exists: ${email}`);
    return existing;
  }
  const passwordHash = await bcrypt.hash(plainPassword, 12);
  const user = await prisma.user.create({
    data: {
      id: id(),
      name,
      email,
      passwordHash,
      organizationId: orgId,
      accountType,
    },
  });
  console.log(`  + created user: ${email}`);
  return user;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('\n🌱  Seeding TASR demo data…\n');

  // ── Organisations ────────────────────────────────────────────────────────
  const orgSteelco   = await upsertOrg('SteelCo Pvt Ltd',              'MarketParticipantMSP');
  const orgTata      = await upsertOrg('Tata Motors',                   'MarketParticipantMSP');
  const orgChennai   = await upsertOrg('Chennai Municipal Corporation', 'MarketParticipantMSP');
  const orgInvestor  = await upsertOrg('Priya Capital',                 'MarketParticipantMSP');

  console.log('✓ Organisations ready');

  // ── Roles ─────────────────────────────────────────────────────────────────
  console.log('✓ Roles ready');

  // ── Users ────────────────────────────────────────────────────────────────
  // Password for every seed account: Password123
  const steelcoUser = await upsertUser('organization@harvey.demo', 'Password123', 'SteelCo Administrator', orgSteelco.id, 'ORGANIZATION');
  const priyaUser = await upsertUser('individual@harvey.demo', 'Password123', 'Priya Raman', orgInvestor.id, 'INDIVIDUAL');
  // Counterparty organizations remain as asset facts; only the two account
  // types above receive seed logins.
  const chennaiUser = steelcoUser;

  console.log('✓ Users ready\n');

  // ── Invoice asset ────────────────────────────────────────────────────────
  const invoiceAssetId = 'INV-2026-0143';

  const existingInvoice = await prisma.asset.findUnique({ where: { assetId: invoiceAssetId } });
  if (!existingInvoice) {
    const asset = await prisma.asset.create({
      data: {
        id: id(),
        assetId: invoiceAssetId,
        assetType: 'INVOICE',
        legalInstrumentType: 'Trade receivable',
        faceValue: 7250000,
        currency: 'INR',
        issueDate: new Date('2026-10-01'),
        dueDateOrMaturity: new Date('2026-12-28'),
        obligorId: orgTata.id,
        issuerOrOriginatorId: orgSteelco.id,
        currentOwnerId: orgSteelco.id,
        verificationStatus: 'PENDING',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'ACTIVE',
        ledgerState: 'DRAFT',
        transferRestrictions: [],
      },
    });

    await prisma.invoiceDetail.create({
      data: {
        assetId: invoiceAssetId,
        invoiceNumber: invoiceAssetId,
        supplierId: orgSteelco.id,
        buyerId: orgTata.id,
        deliveryReference: 'DC-STEEL-143',
        paymentTerms: 90,
        acknowledgementStatus: 'PENDING',
        purchaseStatus: 'NONE',
      },
    });

    // Add two documents
    await prisma.assetDocument.createMany({
      data: [
        {
          id: id(),
          assetId: invoiceAssetId,
          name: 'Tax Invoice.pdf',
          hash: 'sha256:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
          storageKey: 'docs/invoices/INV-2026-0143/tax-invoice.pdf',
          uploader: steelcoUser.id,
        },
        {
          id: id(),
          assetId: invoiceAssetId,
          name: 'Delivery Challan.pdf',
          hash: 'sha256:b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
          storageKey: 'docs/invoices/INV-2026-0143/delivery-challan.pdf',
          uploader: steelcoUser.id,
        },
      ],
    });

    // Seed BusinessTransaction for creation audit trail
    const bizTxId = id();
    const bizTx = await prisma.businessTransaction.create({
      data: {
        id: bizTxId,
        type: 'INVOICE_CREATION',
        assetId: invoiceAssetId,
        reference: `TASR/SEED/${Date.now()}`,
        counterparties: [orgSteelco.id, orgTata.id],
        idempotencyKey: `seed-invoice-creation-${invoiceAssetId}`,
        workflowState: 'COMPLETED',
        cachedResponse: {},
      },
    });

    await prisma.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'INVOICE_CREATED',
        actor: steelcoUser.id,
        note: `Invoice ${invoiceAssetId} created by seed script`,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actor: steelcoUser.id,
        organizationId: orgSteelco.id,
        action: 'CREATE_INVOICE',
        resourceType: 'Asset',
        resourceId: invoiceAssetId,
        outcome: 'SUCCESS',
        note: 'Created by seed script',
      },
    });

    console.log(`✓ Invoice created: ${invoiceAssetId}  (SteelCo → Tata Motors, ₹72.5 L, PENDING)`);
  } else {
    console.log(`✓ Invoice already exists: ${invoiceAssetId}`);
  }

  // ── Municipal bond asset ─────────────────────────────────────────────────
  const bondAssetId = 'MUN-CHN-2041';

  const existingBond = await prisma.asset.findUnique({ where: { assetId: bondAssetId } });
  if (!existingBond) {
    await prisma.asset.create({
      data: {
        id: id(),
        assetId: bondAssetId,
        assetType: 'MUNICIPAL_BOND',
        legalInstrumentType: 'Municipal debt security',
        faceValue: 5000000000,
        currency: 'INR',
        issueDate: new Date('2026-01-01'),
        dueDateOrMaturity: new Date('2041-01-01'),
        obligorId: orgChennai.id,
        issuerOrOriginatorId: orgChennai.id,
        currentOwnerId: orgChennai.id,
        verificationStatus: 'VERIFIED',
        pledgeStatus: 'FREE',
        lifecycleStatus: 'ACTIVE',
        ledgerState: 'COMMITTED',
        transferRestrictions: [],
      },
    });

    await prisma.bondDetail.create({
      data: {
        assetId: bondAssetId,
        issuerId: orgChennai.id,
        projectReference: 'TN-WS-2041',
        totalUnits: 1000000,
        unitValue: 5000,
        couponRate: 8,
        couponFrequency: 'SEMI_ANNUAL',
        maturityDate: new Date('2041-01-01'),
        distributionStatus: 'DISTRIBUTING',
        unitsIssued: 62000,
      },
    });

    // Seed Priya's holding
    await prisma.bondHolding.create({
      data: {
        id: id(),
        assetId: bondAssetId,
        holderId: orgInvestor.id,
        units: 120,
      },
    });

    // Add an offer document
    await prisma.assetDocument.create({
      data: {
        id: id(),
        assetId: bondAssetId,
        name: 'Offer Document.pdf',
        hash: 'sha256:c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
        storageKey: 'docs/bonds/MUN-CHN-2041/offer-document.pdf',
        uploader: chennaiUser.id,
      },
    });

    // Seed BusinessTransaction
    const bizTxId = id();
    const bizTx = await prisma.businessTransaction.create({
      data: {
        id: bizTxId,
        type: 'BOND_ISSUANCE',
        assetId: bondAssetId,
        reference: `TASR/SEED/${Date.now() + 1}`,
        counterparties: [orgChennai.id],
        idempotencyKey: `seed-bond-issuance-${bondAssetId}`,
        workflowState: 'COMPLETED',
        cachedResponse: {},
      },
    });

    await prisma.businessTransactionEvent.create({
      data: {
        businessTransactionId: bizTx.id,
        action: 'BOND_ISSUED',
        actor: chennaiUser.id,
        note: `Bond ${bondAssetId} issued by seed script`,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actor: chennaiUser.id,
        organizationId: orgChennai.id,
        action: 'ISSUE_BOND',
        resourceType: 'Asset',
        resourceId: bondAssetId,
        outcome: 'SUCCESS',
        note: 'Created by seed script',
      },
    });

    console.log(`✓ Bond created: ${bondAssetId}  (Chennai Municipal, ₹500 Cr, DISTRIBUTING)`);
  } else {
    console.log(`✓ Bond already exists: ${bondAssetId}`);
  }

  // ── Marketplace listing for the bond ────────────────────────────────────
  const listingKey = 'seed-listing-MUN-CHN-2041-priya';
  const existingListing = await prisma.marketplaceListing.findFirst({
    where: { idempotencyKey: listingKey },
  });
  if (!existingListing) {
    await prisma.marketplaceListing.create({
      data: {
        id: id(),
        assetId: bondAssetId,
        sellerId: priyaUser.id,
        sellerOrgId: orgInvestor.id,
        quantity: 20,
        remainingQuantity: 20,
        price: 5100,
        currency: 'INR',
        status: 'ACTIVE',
        idempotencyKey: listingKey,
      },
    });
    console.log('✓ Marketplace listing created for bond (Priya, 20 units @ ₹5100)');
  } else {
    console.log('✓ Marketplace listing already exists');
  }

  // ── Rail: ledger participants, signing identities, simulated balances ───
  const devKeysFile = path.resolve(process.env.DEV_KEYS_FILE ?? './.keys/dev-keys.json');
  await seedRail(prisma, ensureDevKeys(devKeysFile));
  console.log('✓ Rail participants, signing identities and simulated balances ready');

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  console.log('Demo login credentials (password: Password123)\n');
  console.log('  ORGANIZATION  organization@harvey.demo');
  console.log('  INDIVIDUAL    individual@harvey.demo');
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
