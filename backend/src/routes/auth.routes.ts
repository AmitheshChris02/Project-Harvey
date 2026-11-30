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

// Lightweight demo KYC: no document/identity verification engine exists, so a submission with a
// non-empty reference is accepted immediately (consistent with every other "demo-verifier" flow
// in this app — invoice/bond registration proof is likewise fixture-attested, not real-world verified).
router.get('/me/kyc', authenticate, async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { kycStatus: true, kycReference: true } });
    res.json({ status: row.kycStatus, reference: row.kycReference });
  } catch (error) { next(error); }
});
router.post('/me/kyc', authenticate, async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const { panNumber } = req.body as { panNumber?: string };
    if (!panNumber || !panNumber.trim()) { res.status(400).json({ error: { code: 'REFERENCE_REQUIRED', message: 'A PAN or identity reference is required' } }); return; }
    const row = await prisma.user.update({ where: { id: user.id }, data: { kycStatus: 'VERIFIED', kycReference: panNumber.trim() }, select: { kycStatus: true, kycReference: true } });
    res.json({ status: row.kycStatus, reference: row.kycReference });
  } catch (error) { next(error); }
});

// Simulated bank balance for the signed-in participant (or, for an individual signup with no
// ledger participant of their own, the balance seeded directly against their user ID).
router.get('/me/balance', authenticate, async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const channelId = process.env.DRUNIX_CHANNEL ?? 'harvey';
    const participants = await prisma.ledgerParticipant.findMany({
      where: { channelId, organizationId: user.organizationId, admitted: true },
      select: { participantId: true },
      take: 2,
    });
    const accountOwner = participants.length === 1 ? participants[0].participantId : user.id;
    const account = await prisma.simulatorAccount.findUnique({
      where: { participantId_currency: { participantId: accountOwner, currency: 'INR' } },
    });
    if (!account) { res.json({ currency: 'INR', balanceMinor: '0', heldMinor: '0', availableMinor: '0' }); return; }
    res.json({
      currency: account.currency, balanceMinor: account.balanceMinor.toString(),
      heldMinor: account.heldMinor.toString(), availableMinor: (account.balanceMinor - account.heldMinor).toString(),
    });
  } catch (error) { next(error); }
});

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
