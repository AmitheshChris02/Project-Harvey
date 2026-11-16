require('dotenv').config({ path: require('path').join(__dirname, '../backend/.env') });
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  // Find Tata Motors
  const tata = await p.organization.findFirst({ where: { name: 'Tata Motors' } });
  if (!tata) { console.log('Tata Motors org not found'); return; }
  console.log('Tata Motors id:', tata.id);

  // Find all invoices originating from SteelCo whose obligor is NOT a known named org
  const knownBuyers = ['Tata Motors', 'Ashok Leyland', 'TVS Motor'];
  const invoices = await p.asset.findMany({
    where: { assetType: 'INVOICE' },
    select: { assetId: true, obligorId: true, invoiceDetails: true },
  });

  for (const inv of invoices) {
    const org = await p.organization.findUnique({ where: { id: inv.obligorId }, select: { name: true } });
    if (!org) continue;
    if (!knownBuyers.includes(org.name)) {
      // This obligor is a slug or unknown name — repair to Tata Motors
      // (the form default is Tata Motors, so this is the right fix for the broken invoice)
      console.log(`Fixing ${inv.assetId}: obligor was "${org.name}" -> "Tata Motors"`);
      await p.asset.update({ where: { assetId: inv.assetId }, data: { obligorId: tata.id } });
      if (inv.invoiceDetails) {
        await p.invoiceDetail.update({ where: { assetId: inv.assetId }, data: { buyerId: tata.id } });
      }
    } else {
      console.log(`OK ${inv.assetId}: obligor = "${org.name}"`);
    }
  }

  // Clean up orphan slug orgs that were accidentally created
  const orphanOrgs = await p.organization.findMany({
    where: { name: { contains: '-' } },
    select: { id: true, name: true },
  });
  for (const org of orphanOrgs) {
    // Only delete if no assets reference it
    const refCount = await p.asset.count({
      where: { OR: [{ obligorId: org.id }, { issuerOrOriginatorId: org.id }, { currentOwnerId: org.id }] },
    });
    if (refCount === 0) {
      // Also check users
      const userCount = await p.user.count({ where: { organizationId: org.id } });
      if (userCount === 0) {
        await p.organization.delete({ where: { id: org.id } });
        console.log(`Deleted orphan org: "${org.name}"`);
      }
    }
  }

  console.log('Done.');
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => p.$disconnect());
