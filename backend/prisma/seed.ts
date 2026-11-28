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

async function upsertRole(name: string) {
  return prisma.role.upsert({
    where: { name },
    update: {},
    create: { id: id(), name },
  });
}

async function upsertUser(
  email: string,
  plainPassword: string,
  name: string,
  orgId: string,
  roleId: string,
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
      roleAssignments: { create: { roleId } },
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
  const orgCiti      = await upsertOrg('Citibank',                      'CitiMSP');
  const orgHdfc      = await upsertOrg('HDFC Bank',                     'MarketParticipantMSP');
  const orgChennai   = await upsertOrg('Chennai Municipal Corporation', 'MarketParticipantMSP');
  const orgInvestor  = await upsertOrg('Priya Capital',                 'MarketParticipantMSP');
  const orgNpci      = await upsertOrg('NPCI',                          'MarketParticipantMSP');
  const orgVerifier  = await upsertOrg('TASR Verifier',                 'MarketParticipantMSP');

  console.log('✓ Organisations ready');

  // ── Roles ─────────────────────────────────────────────────────────────────
  const roleOriginator       = await upsertRole('ORIGINATOR');
  const roleObligor          = await upsertRole('OBLIGOR');
  const roleCitiBuyer        = await upsertRole('CITI_BUYER');
  const roleBankFinancier    = await upsertRole('BANK_FINANCIER');
  const roleMunicipalIssuer  = await upsertRole('MUNICIPAL_ISSUER');
  const rolePublicInvestor   = await upsertRole('PUBLIC_INVESTOR');
  const roleCitiOps          = await upsertRole('CITI_OPERATIONS');
  const roleNetworkAdmin     = await upsertRole('NETWORK_ADMIN');
  const roleVerifier         = await upsertRole('VERIFIER');

  console.log('✓ Roles ready');

  // ── Users ────────────────────────────────────────────────────────────────
  // Password for every seed account: Password123
  const steelcoUser  = await upsertUser('steelco@tasr.demo',   'Password123', 'SteelCo Admin',              orgSteelco.id,  roleOriginator.id);
  const tataUser     = await upsertUser('tata@tasr.demo',      'Password123', 'Tata Motors Reviewer',       orgTata.id,     roleObligor.id);
  const citiUser     = await upsertUser('citi@tasr.demo',      'Password123', 'Citi Buyer Desk',            orgCiti.id,     roleCitiBuyer.id);
  const hdfcUser     = await upsertUser('hdfc@tasr.demo',      'Password123', 'HDFC Financing Desk',        orgHdfc.id,     roleBankFinancier.id);
  const chennaiUser  = await upsertUser('chennai@tasr.demo',   'Password123', 'Chennai Issuer',             orgChennai.id,  roleMunicipalIssuer.id);
  const priyaUser    = await upsertUser('priya@tasr.demo',     'Password123', 'Priya Raman',                orgInvestor.id, rolePublicInvestor.id);
  const citiOpsUser  = await upsertUser('citiops@tasr.demo',   'Password123', 'Citi Operations',            orgCiti.id,     roleCitiOps.id);
  const adminUser    = await upsertUser('admin@tasr.demo',     'Password123', 'NPCI Admin',                 orgNpci.id,     roleNetworkAdmin.id);
  const verifierUser = await upsertUser('verifier@tasr.demo',  'Password123', 'TASR Verifier',              orgVerifier.id, roleVerifier.id);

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
  console.log('  CITI_VALUATION  citival@tasr.demo');
  console.log('  CITI_OPERATIONS citichecker@tasr.demo (payout checker)');
  console.log('  ORIGINATOR      steelco@tasr.demo');
  console.log('  OBLIGOR         tata@tasr.demo');
  console.log('  CITI_BUYER      citi@tasr.demo');
  console.log('  BANK_FINANCIER  hdfc@tasr.demo');
  console.log('  MUNICIPAL_ISSUER  chennai@tasr.demo');
  console.log('  PUBLIC_INVESTOR priya@tasr.demo');
  console.log('  CITI_OPERATIONS citiops@tasr.demo');
  console.log('  NETWORK_ADMIN   admin@tasr.demo');
  console.log('  VERIFIER        verifier@tasr.demo');
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
