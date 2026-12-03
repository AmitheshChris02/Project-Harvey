import { Router } from 'express';
import prisma from '../config/prisma';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { assetFinancingHistory } from '../services/financing.service';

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
    // Deliberately not scoped to the originator/counterparty — unlike /invoices/:id/details,
    // this is what any eligible buyer (investor or institution) viewing /marketplace/:id needs
    // in order to even see a non-public listing's units-left and price (and, for a bond, its
    // coupon terms — a buyer's return comes from the coupon, not a discount on the unit price).
    const [financingHistory, valuation] = await Promise.all([
      assetFinancingHistory(asset.assetId),
      prisma.valuationRecord.findFirst({ where: { assetId: asset.assetId }, orderBy: { recordedAt: 'desc' }, include: { decision: true, bondTerms: true } }),
    ]);
    res.json({
      ...asset,
      faceValueMinor: asset.faceValueMinor.toString(),
      totalUnits: asset.totalUnits?.toString() ?? null,
      issueDate: asset.issueDate.toISOString().slice(0, 10),
      maturityDate: asset.maturityDate.toISOString().slice(0, 10),
      // financingRequest = the current/most recent round, for callers that only care about "now";
      // financingHistory = every round ever offered, most recent first, so past rounds (how much
      // sold, on which channel) don't just vanish once closed and replaced by a new one.
      financingRequest: financingHistory[0] ?? null,
      financingHistory,
      valuation: valuation ? {
        valuationId: valuation.valuationId, amountMinor: valuation.amountMinor.toString(), currency: valuation.currency,
        minUnits: valuation.minUnits?.toString() ?? null, maxUnits: valuation.maxUnits?.toString() ?? null,
        unitPriceMinor: valuation.unitPriceMinor?.toString() ?? null,
        decision: valuation.decision?.decision ?? null,
        couponTerms: valuation.bondTerms ? {
          projectValueMinor: valuation.bondTerms.projectValueMinor.toString(),
          annualCouponBps: valuation.bondTerms.annualCouponBps,
          paymentsPerYear: valuation.bondTerms.paymentsPerYear,
          collectionAccount: valuation.bondTerms.collectionAccount,
        } : null,
      } : null,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
