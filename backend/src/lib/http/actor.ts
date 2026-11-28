import type { Request } from 'express';
import type { Db } from '../db';
import type { AppRole, AuthenticatedUser } from '../../types';
import { AppError, forbidden } from './errors';

export type Actor = {
  userId: string;
  organizationId: string;
  role: AppRole;
  permissions: string[];
  /** Ledger participant code of the user's organization, or null if not on the rail. */
  participantId: string | null;
};

const cache = new Map<string, string | null>();

export async function actorFrom(req: Request, db: Db): Promise<Actor> {
  const user = (req as Request & { user?: AuthenticatedUser }).user;
  if (!user?.id) throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  let participantId = cache.get(user.organizationId);
  if (participantId === undefined) {
    const org = await db.organization.findUnique({ where: { id: user.organizationId }, select: { ledgerParticipantId: true } });
    participantId = org?.ledgerParticipantId ?? null;
    cache.set(user.organizationId, participantId);
  }
  return { userId: user.id, organizationId: user.organizationId, role: user.role, permissions: user.permissions ?? [], participantId };
}

export function requireParticipant(actor: Actor): string {
  if (!actor.participantId) throw forbidden('ORG_NOT_ON_RAIL', 'Your organization is not admitted to the rail');
  return actor.participantId;
}

export function requirePermission(actor: Actor, permission: string): void {
  if (!actor.permissions.includes(permission)) throw forbidden('FORBIDDEN', `Missing permission ${permission}`);
}

/** Test hook: organization → participant mappings can change between test contexts. */
export function clearActorCache(): void {
  cache.clear();
}
