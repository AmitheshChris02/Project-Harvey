import { Router } from 'express';
import { register, login, me } from '../controllers/auth.controller';
import { authenticate } from '../middleware/authentication';
import prisma from '../config/prisma';
import type { AuthenticatedUser } from '../types';

const router = Router();

router.post('/auth/register', register);
router.post('/auth/login', login);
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

// Portfolio: bond holdings for the authenticated user's org
router.get('/portfolio', authenticate, async (req, res, next) => {
  try {
    const user = (req as any).user as AuthenticatedUser;
    const holdings = await prisma.bondHolding.findMany({
      where: { holderId: user.organizationId },
    });
    res.json(holdings.map((h) => ({
      assetId: h.assetId,
      holderId: h.holderId,
      holderName: user.organization,
      units: h.units,
      acquiredAt: h.acquiredAt.toISOString(),
    })));
  } catch (e) { next(e); }
});

export default router;
