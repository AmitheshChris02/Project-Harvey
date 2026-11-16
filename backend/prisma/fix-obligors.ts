import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();
const KNOWN_BUYERS = ['Tata Motors', 'Ashok Leyland', 'TVS Motor'];

async function main() {
  const tata = await p.organization.findFirst({ where: { name: 'Tata Motors' } });
  if (!tata) { console.log('ERROR: Tata Motors org not found'); return; }
  console.log('Tata Motors id:', tata.id);

  const invoices = await p.asset.findMany({
    where: { assetType: 'INVOICE' },
    select: { assetId: true, obligorId: true, invoiceDetails: true },
  });

  for (const inv of invoices) {
    const org = await p.organization.findUnique({ where: { id: inv.obligorId }, select: { name: true } });
    if (!org) continue;

    if (!KNOWN_BUYERS.includes(org.name)) {
      console.log(`Fixing ${inv.assetId}: obligor was "${org.name}" → "Tata Motors"`);
      await p.asset.update({ where: { assetId: inv.assetId }, data: { obligorId: tata.id } });
      if (inv.invoiceDetails) {
        await p.invoiceDetail.update({ where: { assetId: inv.assetId }, data: { buyerId: tata.id } });
      }
    } else {
      console.log(`OK     ${inv.assetId}: obligor = "${org.name}"`);
    }
  }

  // Remove orphan slug orgs that were accidentally created (no assets, no users)
  const allOrgs = await p.organization.findMany({ select: { id: true, name: true } });
  for (const org of allOrgs) {
    if (!org.name.includes('-')) continue; // skip normal names
    const assets = await p.asset.count({
      where: { OR: [{ obligorId: org.id }, { issuerOrOriginatorId: org.id }, { currentOwnerId: org.id }] },
    });
    const users = await p.user.count({ where: { organizationId: org.id } });
    if (assets === 0 && users === 0) {
      await p.organization.delete({ where: { id: org.id } });
      console.log(`Deleted orphan org: "${org.name}"`);
    }
  }

  console.log('\nDone.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => p.$disconnect());
