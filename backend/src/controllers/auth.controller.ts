import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import prisma from '../config/prisma';
import { ROLE_PERMISSIONS, ROLE_DEFAULT_WORKSPACE, ROLE_ALLOWED_WORKSPACES } from '../config/permissions';
import type { AppRole } from '../types';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET ?? 'dev-secret-change-me');
const JWT_EXPIRY = '8h';

type AccountType = 'INDIVIDUAL' | 'ORGANIZATION';
const accountRole = (accountType: AccountType): AppRole =>
  accountType === 'INDIVIDUAL' ? 'PUBLIC_INVESTOR' : 'ORIGINATOR';

// POST /api/auth/register
export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, email, password, accountType, organizationName } = req.body as {
      name: string; email: string; password: string; accountType: AccountType; organizationName: string;
    };

    if (!name || !email || !password || !accountType || !organizationName) {
      res.status(400).json({ error: 'name, email, password, accountType and organizationName are required' });
      return;
    }
    if (accountType !== 'INDIVIDUAL' && accountType !== 'ORGANIZATION') {
      res.status(400).json({ error: 'accountType must be INDIVIDUAL or ORGANIZATION' });
      return;
    }
    const role = accountRole(accountType);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    // Upsert organization
    const mspId = 'MarketParticipantMSP';
    const org = await prisma.organization.upsert({
      where: { name: organizationName },
      update: {},
      create: { name: organizationName, mspId },
    });

    // Upsert role record
    const roleRecord = await prisma.role.upsert({
      where: { name: role },
      update: {},
      create: { name: role },
    });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        organizationId: org.id,
        accountType,
        roleAssignments: { create: { roleId: roleRecord.id } },
      },
    });

    const token = await buildToken(user.id, user.name, user.email, role, org.id, org.name, mspId);
    res.status(201).json({ token, user: buildUserPayload(user.id, user.name, user.email, role, org.id, org.name, mspId) });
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

    const role = accountRole(user.accountType as AccountType);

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
