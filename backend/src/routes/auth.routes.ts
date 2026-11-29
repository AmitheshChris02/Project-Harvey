import { Router } from 'express';
import { login, me, register } from '../controllers/auth.controller';
import { authenticate } from '../middleware/authentication';
import prisma from '../config/prisma';
import type { AuthenticatedUser } from '../types';

const router = Router();

router.post('/auth/login', login);
router.post('/auth/register', register);
router.get('/me', authenticate, me);
router.get('/me/workspaces', authenticate, (req, res) => { res.json({ workspaces: (req as any).user?.allowedWorkspaces ?? [] }); });
router.get('/me/permissions', authenticate, (req, res) => { res.json({ permissions: (req as any).user?.permissions ?? [] }); });

// Lightweight notifications derived from recent transactions
router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const user = (req as any).user as AuthenticatedUser;
    const txs = await prisma.businessTransaction.findMany({
      where: { counterparties: { has: user.organizationId } },
      include: { events: { orderBy: { at: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const notifications = txs.map((t, i) => ({
      id: t.id,
      title: t.type.replaceAll('_', ' '),
      body: t.events[0]?.note ?? t.reference,
      time: t.createdAt.toISOString(),
      unread: i < 3,
    }));
    res.json(notifications);
  } catch (e) { next(e); }
});

router.get('/portfolio', authenticate, async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const participants = await prisma.ledgerParticipant.findMany({
      where: { organizationId: user.organizationId, admitted: true },
      select: { participantId: true, channelId: true },
    });
    const holdings = await prisma.holding.findMany({
      where: {
        ownedUnits: { gt: 0n },
        OR: participants.map(({ participantId, channelId }) => ({
          holderParticipantId: participantId,
          asset: { ledgerChannel: channelId },
        })),
      },
    });
    res.json(holdings.map((holding) => ({
      assetId: holding.assetId,
      holderId: holding.holderParticipantId,
      holderName: user.organization,
      units: holding.ownedUnits.toString(),
      lockedUnits: holding.lockedUnits.toString(),
      updatedAt: holding.updatedAt.toISOString(),
    })));
  } catch (error) {
    next(error);
  }
});

export default router;
