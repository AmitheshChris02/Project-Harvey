import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ROLE_PERMISSIONS } from '../src/config/permissions';

const prisma = new PrismaClient();

async function main() {
  const password = process.env.HARVEY_DEMO_PASSWORD;
  const org1 = process.env.DEMO_ORG1_REGISTRAR_ID;
  const org2 = process.env.DEMO_ORG2_REGISTRAR_ID;
  const channelId = process.env.DRUNIX_CHANNEL ?? 'harvey';

  if (!password || password.length < 12 || !org1 || !org2) {
    throw new Error('Set HARVEY_DEMO_PASSWORD (at least 12 characters) and both demo registrar IDs before seeding');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const accounts = [
    { name: 'SteelCo Admin', email: 'steelco@tasr.demo', organization: 'SteelCo Pvt Ltd',
      role: 'ORIGINATOR', mspId: 'Org1MSP', participantId: 'steelco', registrarIdentity: org1 },
    { name: 'Tata Motors Reviewer', email: 'tata@tasr.demo', organization: 'Tata Motors',
      role: 'OBLIGOR', mspId: 'Org1MSP', participantId: 'tata', registrarIdentity: org1 },
    { name: 'Citi Operations', email: 'citiops@tasr.demo', organization: 'Citibank',
      role: 'CITI_OPERATIONS', mspId: 'Org2MSP', participantId: 'citi', registrarIdentity: org2 },
    // A distinct Citi user approves payout batches (checker) on the checker ledger identity.
    { name: 'Citi Operations Checker', email: 'citichecker@tasr.demo', organization: 'Citibank',
      role: 'CITI_OPERATIONS', mspId: 'Org2MSP', participantId: 'citi', registrarIdentity: org2 },
    { name: 'HDFC Financing Desk', email: 'hdfc@tasr.demo', organization: 'HDFC Bank',
      role: 'BANK_FINANCIER', mspId: 'Org2MSP', participantId: 'hdfc', registrarIdentity: org2, financialInstitution: true },
    { name: 'Harvey Operator', email: 'harvey@tasr.demo', organization: 'Harvey',
      role: 'NETWORK_ADMIN', mspId: 'Org1MSP' },
    { name: 'Demo Buyer', email: 'buyer@tasr.demo', organization: 'Demo Buyer',
      role: 'PUBLIC_INVESTOR', mspId: 'Org1MSP', participantId: 'investor', registrarIdentity: org1 },
  ] as const;

  await prisma.$transaction(async (tx) => {
    for (const account of accounts) {
      const organization = await tx.organization.upsert({
        where: { name: account.organization },
        create: { name: account.organization, mspId: account.mspId },
        update: { mspId: account.mspId },
      });
      const role = await tx.role.upsert({ where: { name: account.role }, create: { name: account.role }, update: {} });
      const user = await tx.user.upsert({
        where: { email: account.email },
        create: { email: account.email, name: account.name, organizationId: organization.id, passwordHash },
        update: { name: account.name, organizationId: organization.id, passwordHash },
      });
      await tx.userRoleAssignment.deleteMany({ where: { userId: user.id, roleId: { not: role.id } } });
      await tx.userRoleAssignment.upsert({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
        create: { userId: user.id, roleId: role.id }, update: {},
      });
      for (const name of ROLE_PERMISSIONS[account.role]) {
        const permission = await tx.permission.upsert({ where: { name }, create: { name }, update: {} });
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
          create: { roleId: role.id, permissionId: permission.id }, update: {},
        });
      }
      if ('participantId' in account) {
        const mapping = {
          organizationId: organization.id, registrarIdentity: account.registrarIdentity, admitted: true,
          financialInstitution: 'financialInstitution' in account && account.financialInstitution === true,
        };
        await tx.ledgerParticipant.upsert({
          where: { channelId_participantId: { channelId, participantId: account.participantId } },
          create: { channelId, participantId: account.participantId, ...mapping }, update: mapping,
        });
      }
    }
    await tx.simulatorAccount.upsert({
      where: { participantId_currency: { participantId: 'investor', currency: 'INR' } },
      create: { id: 'investor:INR', participantId: 'investor', currency: 'INR', balanceMinor: 10_000_000n },
      update: {},
    });
  }, { timeout: 30_000 });

  console.log('Seeded SteelCo, Tata, Citi (maker and checker), HDFC, Harvey and test buyer demo accounts.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
