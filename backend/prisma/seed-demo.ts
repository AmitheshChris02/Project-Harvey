/**
 * Demo seed — creates the 3 accounts needed for the invoice flow demo.
 * Run: npm run seed:demo
 *
 * Accounts created:
 *   steelco@harvey.demo   ORIGINATOR   → participant: steelco  (uploads invoice)
 *   tata@harvey.demo      OBLIGOR      → participant: tata     (acknowledges invoice)
 *   citi@harvey.demo      CITI_OPERATIONS → participant: citi  (verifies + valuates)
 *
 * Password for all: Harvey@123
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ROLE_PERMISSIONS } from '../src/config/permissions';
import type { AppRole } from '../src/types';

const prisma = new PrismaClient();
const PASSWORD = 'Harvey@123';
const CHANNEL = process.env.DRUNIX_CHANNEL ?? 'harvey';
const REGISTRAR = process.env.DEMO_ORG1_REGISTRAR_ID ?? 'Org1MSP.admin';

const accounts: Array<{
  name: string; email: string; orgName: string; role: AppRole;
  participantId: string; financialInstitution: boolean; mspId: string;
}> = [
  {
    name: 'SteelCo Admin',
    email: 'steelco@harvey.demo',
    orgName: 'SteelCo Pvt Ltd',
    role: 'ORIGINATOR',
    participantId: 'steelco',
    financialInstitution: false,
    mspId: 'Org1MSP',
  },
  {
    name: 'Tata Motors Admin',
    email: 'tata@harvey.demo',
    orgName: 'Tata Motors Ltd',
    role: 'OBLIGOR',
    participantId: 'tata',
    financialInstitution: false,
    mspId: 'Org1MSP',
  },
  {
    name: 'Citi Operations',
    email: 'citi@harvey.demo',
    orgName: 'Citibank Operations',
    role: 'CITI_OPERATIONS',
    participantId: 'citi',
    financialInstitution: true,
    mspId: 'Org2MSP',
  },
];

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 12);

  for (const a of accounts) {
    await prisma.$transaction(async (tx) => {
      // 1. Organization
      const org = await tx.organization.upsert({
        where: { name: a.orgName },
        create: { name: a.orgName, mspId: a.mspId },
        update: { mspId: a.mspId },
      });

      // 2. Role + permissions
      const role = await tx.role.upsert({
        where: { name: a.role },
        create: { name: a.role },
        update: {},
      });
      for (const perm of ROLE_PERMISSIONS[a.role]) {
        const p = await tx.permission.upsert({ where: { name: perm }, create: { name: perm }, update: {} });
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: p.id } },
          create: { roleId: role.id, permissionId: p.id },
          update: {},
        });
      }

      // 3. User
      const user = await tx.user.upsert({
        where: { email: a.email },
        create: { name: a.name, email: a.email, passwordHash: hash, accountType: 'ORGANIZATION', organizationId: org.id },
        update: { name: a.name, passwordHash: hash, organizationId: org.id },
      });

      // 4. Role assignment (clear old, set correct)
      await tx.userRoleAssignment.deleteMany({ where: { userId: user.id } });
      await tx.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id } });

      // 5. LedgerParticipant — maps org → chaincode participant ID
      await tx.ledgerParticipant.upsert({
        where: { channelId_participantId: { channelId: CHANNEL, participantId: a.participantId } },
        create: {
          channelId: CHANNEL, participantId: a.participantId, organizationId: org.id,
          registrarIdentity: REGISTRAR, admitted: true, financialInstitution: a.financialInstitution,
        },
        update: { organizationId: org.id, admitted: true, financialInstitution: a.financialInstitution },
      });

      console.log(`✓ ${a.email}  [${a.role}]  participant=${a.participantId}`);
    });
  }

  console.log(`\nAll 3 demo accounts ready. Password: ${PASSWORD}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
