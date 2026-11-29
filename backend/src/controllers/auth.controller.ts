import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import prisma from '../config/prisma';
import { ROLE_PERMISSIONS, ROLE_DEFAULT_WORKSPACE, ROLE_ALLOWED_WORKSPACES } from '../config/permissions';
import type { AppRole } from '../types';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET ?? 'dev-secret-change-me');
const JWT_EXPIRY = '8h';
const DEMO_STARTING_BALANCE_MINOR = 1_000_000_000n; // INR 1 crore in paise.

const ALL_ROLES: AppRole[] = [
  'ORIGINATOR', 'OBLIGOR', 'BANK_FINANCIER', 'CITI_BUYER',
  'MUNICIPAL_ISSUER', 'PUBLIC_INVESTOR', 'CITI_OPERATIONS',
  'REGULATOR_OBSERVER', 'NETWORK_ADMIN', 'VERIFIER',
];

// POST /api/auth/register
export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, email, password, role, organizationName } = req.body as {
      name: string; email: string; password: string; role: AppRole; organizationName: string;
    };

    if (!name || !email || !password || !role || !organizationName) {
      res.status(400).json({ error: 'name, email, password, role and organizationName are required' });
      return;
    }
    if (!ALL_ROLES.includes(role)) {
      res.status(400).json({ error: `Invalid role. Must be one of: ${ALL_ROLES.join(', ')}` });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const mspId = ['CITI_BUYER', 'CITI_OPERATIONS'].includes(role) ? 'CitiMSP' : 'MarketParticipantMSP';
    const passwordHash = await bcrypt.hash(password, 12);
    const { org, user, demoBalance } = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.upsert({
        where: { name: organizationName },
        update: {},
        create: { name: organizationName, mspId },
      });

      // Upsert role record
      const roleRecord = await tx.role.upsert({
        where: { name: role },
        update: {},
        create: { name: role },
      });

      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          organizationId: org.id,
          roleAssignments: { create: { roleId: roleRecord.id } },
        },
      });

      let demoBalance;
      if (process.env.NODE_ENV !== 'production') {
        const participants = await tx.ledgerParticipant.findMany({
          where: { organizationId: org.id, channelId: process.env.DRUNIX_CHANNEL ?? 'harvey', admitted: true },
          select: { participantId: true },
          take: 2,
        });
        const participantId = participants.length === 1 ? participants[0].participantId : org.id;
        const isIndividual = role === 'PUBLIC_INVESTOR' && participants.length === 0;
        const accountOwner = isIndividual ? user.id : participantId;
        const account = await tx.simulatorAccount.upsert({
          where: { participantId_currency: { participantId: accountOwner, currency: 'INR' } },
          create: { id: accountOwner + ':INR', participantId: accountOwner, currency: 'INR', balanceMinor: DEMO_STARTING_BALANCE_MINOR },
          update: {},
        });
        demoBalance = { currency: account.currency, availableMinor: (account.balanceMinor - account.heldMinor).toString() };
      }
      return { org, user, demoBalance };
    });

    const token = await buildToken(user.id, user.name, user.email, role, org.id, org.name, mspId);
    res.status(201).json({ token, user: buildUserPayload(user.id, user.name, user.email, role, org.id, org.name, mspId), demoBalance });
  } catch (e) { next(e); }
}

// POST /api/auth/login
export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body as { email: string; password: string };
    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        organization: true,
        roleAssignments: { include: { role: true } },
      },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const role = user.roleAssignments[0]?.role.name as AppRole;
    if (!role) {
      res.status(403).json({ error: 'No role assigned to this user' });
      return;
    }

    const token = await buildToken(user.id, user.name, user.email, role, user.organization.id, user.organization.name, user.organization.mspId);
    res.json({ token, user: buildUserPayload(user.id, user.name, user.email, role, user.organization.id, user.organization.name, user.organization.mspId) });
  } catch (e) { next(e); }
}

// GET /api/me
export async function me(req: Request, res: Response) {
  res.json((req as any).user);
}

async function buildToken(id: string, name: string, email: string, role: AppRole, orgId: string, orgName: string, mspId: string) {
  return new SignJWT({ id, name, email, role, organizationId: orgId, organization: orgName, mspId, permissions: ROLE_PERMISSIONS[role], allowedWorkspaces: ROLE_ALLOWED_WORKSPACES[role], defaultWorkspace: ROLE_DEFAULT_WORKSPACE[role] })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(JWT_EXPIRY)
    .sign(JWT_SECRET);
}

function buildUserPayload(id: string, name: string, email: string, role: AppRole, orgId: string, orgName: string, mspId: string) {
  return {
    id, name, email, role,
    organizationId: orgId,
    organization: orgName,
    mspId,
    permissions: ROLE_PERMISSIONS[role],
    allowedWorkspaces: ROLE_ALLOWED_WORKSPACES[role],
    defaultWorkspace: ROLE_DEFAULT_WORKSPACE[role],
  };
}
