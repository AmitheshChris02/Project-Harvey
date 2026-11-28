import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import prisma from '../config/prisma';
import { ROLE_PERMISSIONS, ROLE_DEFAULT_WORKSPACE, ROLE_ALLOWED_WORKSPACES } from '../config/permissions';
import type { AppRole } from '../types';
import { config } from '../config/env';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET ?? 'dev-secret-change-me');
const JWT_EXPIRY = '8h';

const ALL_ROLES: AppRole[] = [
  'ORIGINATOR', 'OBLIGOR', 'BANK_FINANCIER', 'CITI_BUYER',
  'MUNICIPAL_ISSUER', 'PUBLIC_INVESTOR', 'CITI_OPERATIONS', 'CITI_VALUATION',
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
    // Privileged roles come from governance, not from the caller (plan decision D12).
    if (!config().ALLOW_OPEN_ROLE_SIGNUP && role !== 'PUBLIC_INVESTOR') {
      res.status(403).json({ error: { code: 'ROLE_REQUIRES_GOVERNANCE', message: 'Only PUBLIC_INVESTOR accounts can self-register' } });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    // Upsert organization
    const mspId = ['CITI_BUYER', 'CITI_OPERATIONS'].includes(role) ? 'CitiMSP' : 'MarketParticipantMSP';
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
