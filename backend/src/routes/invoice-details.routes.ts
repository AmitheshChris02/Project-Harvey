import { Router } from 'express';
import prisma from '../config/prisma';
import { BOND_TYPE_CODE, INVOICE_TYPE_CODE } from '../config/rail';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import { originatorScope } from '../services/submission.service';
import { handle } from '../controllers/submission.controller';
import type { AuthenticatedUser } from '../types';
import { assetAllowedActions } from './post-valuation.routes';
import { assetFinancingHistory } from '../services/financing.service';

const router = Router();

router.get<{ id: string }>('/:id/details', authenticate, authorize('assets:read'), async (req, res, next) => {
  try {
    const user = (req as typeof req & { user: AuthenticatedUser }).user;
    const scope = await originatorScope(user);
    const participant = scope.originatorParticipantId;
    const custodian = participant === 'citi' && user.permissions.includes('operations:verification');
    const invoice = await prisma.asset.findFirst({
      where: {
        assetId: req.params.id, ledgerChannel: scope.channelId, assetTypeCode: { in: [INVOICE_TYPE_CODE, BOND_TYPE_CODE] },
        ...(custodian ? {} : { OR: [{ originatorParticipantId: participant }, { counterpartyParticipantId: participant }] }),
      },
      select: {
        assetId: true, assetTypeCode: true, originatorParticipantId: true, counterpartyParticipantId: true, ledgerState: true, ledgerVersion: true, ledgerTxId: true,
        claimNamespace: true, verifiedReference: true, documentHash: true, attributesHash: true,
        registrationVersion: {
          select: {
            id: true,
            reviewedFields: true,
            submission: {
              select: {
                documents: {
                  select: { id: true, kind: true, fileName: true, sizeBytes: true, sha256: true },
                  orderBy: { createdAt: 'asc' },
                },
              },
            },
          },
        },
        attestations: { orderBy: { recordedAt: 'asc' } },
        valuations: { orderBy: { recordedAt: 'desc' }, include: { decision: true, bondTerms: true } },
      },
    });
    if (!invoice?.registrationVersion) {
      res.status(404).json({ error: { code: 'INVOICE_DETAILS_NOT_FOUND' } });
      return;
    }
    const { registrationVersion, valuations, ...asset } = invoice;
    const valuation = valuations[0];
    const actions = await prisma.businessTransaction.findMany({
      where: { assetId: asset.assetId, workflowState: 'COMPLETED', type: { in: ['CUSTODIAN_VERIFICATION', 'CUSTODIAN_VALUATION'] } },
      select: { id: true, type: true, cachedResponse: true },
    });
    const financingHistory = await assetFinancingHistory(asset.assetId);
    const canViewDocuments = custodian || asset.originatorParticipantId === participant;
    res.json({
      ...asset,
      submissionVersionId: registrationVersion.id,
      invoiceDetails: registrationVersion.reviewedFields,
      documents: canViewDocuments
        ? registrationVersion.submission.documents.map((doc) => ({
            ...doc,
            sizeBytes: doc.sizeBytes.toString(),
            contentUrl: `/api/documents/${doc.id}/content`,
          }))
        : [],
      valuation: valuation ? {
        valuationId: valuation.valuationId, amountMinor: valuation.amountMinor.toString(), currency: valuation.currency,
        minUnits: valuation.minUnits?.toString() ?? null, maxUnits: valuation.maxUnits?.toString() ?? null,
        unitPriceMinor: valuation.unitPriceMinor?.toString() ?? null, ledgerTxId: valuation.ledgerTxId,
        decision: valuation.decision?.decision ?? null, decisionLedgerTxId: valuation.decision?.ledgerTxId ?? null,
        couponTerms: valuation.bondTerms ? {
          projectValueMinor: valuation.bondTerms.projectValueMinor.toString(),
          annualCouponBps: valuation.bondTerms.annualCouponBps,
          paymentsPerYear: valuation.bondTerms.paymentsPerYear,
          collectionAccount: valuation.bondTerms.collectionAccount,
        } : null,
      } : null,
      allowedActions: await assetAllowedActions(asset, participant),
      financingRequest: financingHistory[0] ?? null,
      financingHistory,
      custodianActions: actions.map(({ id, type, cachedResponse }) => ({
        operationId: id, type, terms: cachedResponse && typeof cachedResponse === 'object' && !Array.isArray(cachedResponse)
          ? cachedResponse.terms : null,
      })),
    });
  } catch (error) {
    handle(error, res, next);
  }
});

export default router;
