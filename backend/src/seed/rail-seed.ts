// Seeds the Postgres side of the rail: ledger participant codes, signing identities,
// rail-specific users and simulated bank balances. Idempotent; safe to run repeatedly.
import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { KEYS, PARTICIPANTS, SIM_OPENING_BALANCES } from '../config/ledger-catalog';
import type { DevKeyFile } from '../config/dev-keys';

export type RailUser = { email: string; name: string; role: string; participantId: string };

export const RAIL_USERS: RailUser[] = [
  { email: 'citival@tasr.demo', name: 'Citi Valuation Desk', role: 'CITI_VALUATION', participantId: 'ORG-CITI' },
  { email: 'citichecker@tasr.demo', name: 'Citi Operations Checker', role: 'CITI_OPERATIONS', participantId: 'ORG-CITI' },
];

/** Core demo users the rail needs, created here when the legacy seed has not run (tests). */
export const CORE_USERS: RailUser[] = [
  { email: 'steelco@tasr.demo', name: 'SteelCo Admin', role: 'ORIGINATOR', participantId: 'ORG-STEELCO' },
  { email: 'tata@tasr.demo', name: 'Tata Motors Reviewer', role: 'OBLIGOR', participantId: 'ORG-TATA' },
  { email: 'citi@tasr.demo', name: 'Citi Buyer Desk', role: 'CITI_BUYER', participantId: 'ORG-CITI' },
  { email: 'hdfc@tasr.demo', name: 'HDFC Financing Desk', role: 'BANK_FINANCIER', participantId: 'ORG-HDFC' },
  { email: 'chennai@tasr.demo', name: 'Chennai Issuer', role: 'MUNICIPAL_ISSUER', participantId: 'ORG-CHENNAI' },
  { email: 'priya@tasr.demo', name: 'Priya Raman', role: 'PUBLIC_INVESTOR', participantId: 'ORG-PRIYA' },
  { email: 'citiops@tasr.demo', name: 'Citi Operations', role: 'CITI_OPERATIONS', participantId: 'ORG-CITI' },
];

export async function seedRail(
  prisma: PrismaClient,
  devKeys: DevKeyFile,
  options: { password?: string; includeCoreUsers?: boolean } = {},
): Promise<void> {
  const actor = 'seed';
  const orgIds: Record<string, string> = {};
  for (const entry of PARTICIPANTS) {
    const org = await prisma.organization.upsert({
      where: { name: entry.organizationName },
      update: { ledgerParticipantId: entry.participantId, financialInstitution: entry.financialInstitution, mspId: entry.mspId },
      create: {
        name: entry.organizationName,
        mspId: entry.mspId,
        ledgerParticipantId: entry.participantId,
        financialInstitution: entry.financialInstitution,
      },
    });
    orgIds[entry.participantId] = org.id;
  }

  const passwordHash = await bcrypt.hash(options.password ?? 'Password123', 10);
  const users = options.includeCoreUsers ? [...CORE_USERS, ...RAIL_USERS] : RAIL_USERS;
  for (const user of users) {
    const role = await prisma.role.upsert({ where: { name: user.role }, update: {}, create: { name: user.role } });
    const existing = await prisma.user.findUnique({ where: { email: user.email } });
    if (existing) continue;
    await prisma.user.create({
      data: {
        email: user.email,
        name: user.name,
        passwordHash,
        organizationId: orgIds[user.participantId],
        roleAssignments: { create: { roleId: role.id } },
      },
    });
  }

  for (const entry of KEYS) {
    const pair = devKeys.keys[entry.keyId];
    if (!pair) throw new Error(`Dev key ${entry.keyId} is missing; run npm run keys:dev`);
    await prisma.signingIdentity.upsert({
      where: { keyId: entry.keyId },
      update: { publicKeyBase64: pair.publicKeyBase64, updatedBy: actor },
      create: {
        keyId: entry.keyId,
        organizationId: orgIds[entry.participantId],
        participantId: entry.participantId,
        purpose: entry.purpose,
        publicKeyBase64: pair.publicKeyBase64,
        ledgerCategory: entry.category,
        createdBy: actor,
        updatedBy: actor,
      },
    });
  }

  for (const [participantId, balance] of Object.entries(SIM_OPENING_BALANCES)) {
    await prisma.simAccount.upsert({
      where: { participantId },
      update: {},
      create: { participantId, balanceMinor: balance },
    });
  }
}
