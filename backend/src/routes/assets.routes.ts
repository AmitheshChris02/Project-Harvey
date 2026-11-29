import { Router } from 'express';
import prisma from '../config/prisma';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';

const router = Router();

router.get<{ id: string }>('/:id', authenticate, authorize('assets:read'), async (req, res, next) => {
  try {
    const asset = await prisma.asset.findFirst({
      where: { assetId: req.params.id, ledgerChannel: process.env.DRUNIX_CHANNEL ?? 'harvey' },
      select: {
        assetId: true, assetTypeCode: true, ledgerChannel: true, definitionVersion: true,
        originatorParticipantId: true, counterpartyParticipantId: true,
        faceValueMinor: true, currency: true, issueDate: true, maturityDate: true,
        totalUnits: true, ledgerState: true, ledgerVersion: true, ledgerTxId: true,
        registeredAt: true, updatedAt: true,
      },
    });
    if (!asset) {
      res.status(404).json({ error: { code: 'ASSET_NOT_FOUND', message: 'Registered asset not found' } });
      return;
    }
    res.json({
      ...asset,
      faceValueMinor: asset.faceValueMinor.toString(),
      totalUnits: asset.totalUnits?.toString() ?? null,
      issueDate: asset.issueDate.toISOString().slice(0, 10),
      maturityDate: asset.maturityDate.toISOString().slice(0, 10),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
