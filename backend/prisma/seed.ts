import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ROLE_PERMISSIONS } from '../src/config/permissions';
import type { AppRole } from '../src/types';

const prisma = new PrismaClient();

const accounts: Array<{ name: string; email: string; organization: string; accountType: 'INDIVIDUAL' | 'ORGANIZATION'; role: AppRole; participantId: string; financialInstitution?: boolean; mspId?: string }> = [
  { name: 'SteelCo Administrator', email: 'organization@harvey.demo', organization: 'SteelCo Pvt Ltd', accountType: 'ORGANIZATION', role: 'ORIGINATOR', participantId: 'steelco', mspId: 'Org1MSP' },
  { name: 'SteelCo Admin', email: 'steelco@harvey.demo', organization: 'SteelCo Pvt Ltd', accountType: 'ORGANIZATION', role: 'ORIGINATOR', participantId: 'steelco', mspId: 'Org1MSP' },
  { name: 'Tata Motors Admin', email: 'tata@harvey.demo', organization: 'Tata Motors Ltd', accountType: 'ORGANIZATION', role: 'OBLIGOR', participantId: 'tata', mspId: 'Org1MSP' },
  { name: 'Tata Motors Admin', email: 'tata@tasr.demo', organization: 'Tata Motors Ltd', accountType: 'ORGANIZATION', role: 'OBLIGOR', participantId: 'tata', mspId: 'Org1MSP' },
  { name: 'Citibank Operations', email: 'citi@harvey.demo', organization: 'Citibank Operations', accountType: 'ORGANIZATION', role: 'CITI_OPERATIONS', participantId: 'citi', financialInstitution: true, mspId: 'Org2MSP' },
  { name: 'Citibank Operations', email: 'citiops@tasr.demo', organization: 'Citibank Operations', accountType: 'ORGANIZATION', role: 'CITI_OPERATIONS', participantId: 'citi', financialInstitution: true, mspId: 'Org2MSP' },
  { name: 'Priya Raman', email: 'individual@harvey.demo', organization: 'Priya Capital', accountType: 'INDIVIDUAL', role: 'PUBLIC_INVESTOR', participantId: 'investor', mspId: 'Org1MSP' },
];

async function main() {
  const password = process.env.HARVEY_DEMO_PASSWORD ?? 'Password123';
  const registrarIdentity = process.env.DEMO_ORG1_REGISTRAR_ID;
  const channelId = process.env.DRUNIX_CHANNEL ?? 'harvey';
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.$transaction(async (tx) => {
    for (const account of accounts) {
      const mspId = account.mspId ?? 'Org1MSP';
      const organization = await tx.organization.upsert({ where: { name: account.organization }, create: { name: account.organization, mspId }, update: { mspId } });
      const role = await tx.role.upsert({ where: { name: account.role }, create: { name: account.role }, update: {} });
      const user = await tx.user.upsert({
        where: { email: account.email },
        create: { email: account.email, name: account.name, organizationId: organization.id, passwordHash, accountType: account.accountType },
        update: { name: account.name, organizationId: organization.id, passwordHash, accountType: account.accountType },
      });
      // Retained only as internal authorization metadata for the chaincode routes;
      // public signup exposes account types, never stakeholder roles.
      await tx.userRoleAssignment.deleteMany({ where: { userId: user.id, roleId: { not: role.id } } });
      await tx.userRoleAssignment.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
      for (const name of ROLE_PERMISSIONS[account.role]) {
        const permission = await tx.permission.upsert({ where: { name }, create: { name }, update: {} });
        await tx.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } }, create: { roleId: role.id, permissionId: permission.id }, update: {} });
      }
      if (registrarIdentity) {
        await tx.ledgerParticipant.upsert({
          where: { channelId_participantId: { channelId, participantId: account.participantId } },
          create: { channelId, participantId: account.participantId, organizationId: organization.id, registrarIdentity, admitted: true, financialInstitution: Boolean(account.financialInstitution) },
          update: { organizationId: organization.id, registrarIdentity, admitted: true, financialInstitution: Boolean(account.financialInstitution) },
        });
      }
    }
    await tx.simulatorAccount.upsert({
      where: { participantId_currency: { participantId: 'investor', currency: 'INR' } },
      create: { id: 'investor:INR', participantId: 'investor', currency: 'INR', balanceMinor: 10_000_000n },
      update: {},
    });
  }, { timeout: 30_000 });
  console.log('Seeded Organization and Individual demo accounts.');
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
