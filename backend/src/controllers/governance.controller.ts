import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';

const channel = () => process.env.DRUNIX_CHANNEL ?? 'harvey';

export async function getNetwork(req: Request, res: Response, next: NextFunction) {
  try {
    const channelId = channel();
    const [participants, assetCounts, txCounts] = await Promise.all([
      prisma.ledgerParticipant.findMany({ where: { channelId } }),
      prisma.asset.groupBy({ by: ['assetTypeCode'], where: { ledgerChannel: channelId }, _count: true }),
      prisma.ledgerTransaction.groupBy({ by: ['commitStatus'], where: { channelId }, _count: true }),
    ]);
    res.json({
      channelId,
      participants: { total: participants.length, admitted: participants.filter((p) => p.admitted).length,
        financialInstitutions: participants.filter((p) => p.financialInstitution).length },
      assetsByType: Object.fromEntries(assetCounts.map((a) => [a.assetTypeCode, a._count])),
      transactionsByStatus: Object.fromEntries(txCounts.map((t) => [t.commitStatus ?? 'UNKNOWN', t._count])),
    });
  } catch (e) { next(e); }
}

export async function getOrganizations(req: Request, res: Response, next: NextFunction) {
  try {
    const channelId = channel();
    const orgs = await prisma.organization.findMany({
      include: { ledgerParticipants: { where: { channelId } }, _count: { select: { users: true } } },
      orderBy: { name: 'asc' },
    });
    res.json(orgs.map((o) => ({
      organizationId: o.id, name: o.name, mspId: o.mspId, userCount: o._count.users,
      participants: o.ledgerParticipants.map((p) => ({
        participantId: p.participantId, admitted: p.admitted, financialInstitution: p.financialInstitution,
        admittedSince: p.createdAt.toISOString(),
      })),
    })));
  } catch (e) { next(e); }
}

export async function getLedgerTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await prisma.ledgerTransaction.findMany({
      where: { channelId: channel() },
      orderBy: { submittedAt: 'desc' },
      take: 100,
      select: {
        businessTransactionId: true, assetId: true, transactionFunction: true, submittingOrg: true,
        submissionStatus: true, commitStatus: true, validationCode: true, ledgerTransactionId: true,
        submittedAt: true, committedAt: true, errorMessage: true,
      },
    });
    res.json(rows.map((r) => ({ ...r, submittedAt: r.submittedAt?.toISOString() ?? null, committedAt: r.committedAt?.toISOString() ?? null })));
  } catch (e) { next(e); }
}

export async function getAudit(req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await prisma.auditEvent.findMany({ orderBy: { at: 'desc' }, take: 200 });
    res.json(rows.map((r) => ({ ...r, at: r.at.toISOString() })));
  } catch (e) { next(e); }
}

export async function getCompliance(req: Request, res: Response, next: NextFunction) {
  try {
    const channelId = channel();
    const [rejectedAssets, failedSettlements, staleTransactions, unverifiedParticipants] = await Promise.all([
      prisma.asset.findMany({
        where: { ledgerChannel: channelId, ledgerState: { in: ['REGISTRATION_REJECTED', 'DISPUTED', 'VALUATION_REJECTED', 'VALUATION_NOT_ACCEPTED'] } },
        select: { assetId: true, assetTypeCode: true, ledgerState: true, originatorParticipantId: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' }, take: 50,
      }),
      prisma.settlementWorkflow.findMany({
        where: { state: { in: ['FUNDS_HOLD_FAILED', 'TRANSFER_FAILED', 'CANCELLED'] } },
        select: { id: true, state: true, failureCode: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' }, take: 50,
      }),
      prisma.ledgerTransaction.findMany({
        where: { channelId, submissionStatus: 'IN_FLIGHT' },
        select: { businessTransactionId: true, assetId: true, transactionFunction: true, submittedAt: true },
        orderBy: { submittedAt: 'asc' }, take: 50,
      }),
      prisma.ledgerParticipant.findMany({ where: { channelId, admitted: false }, select: { participantId: true, createdAt: true } }),
    ]);
    res.json({
      rejectedAssets, failedSettlements, staleTransactions, unverifiedParticipants,
      exceptionCount: rejectedAssets.length + failedSettlements.length + staleTransactions.length + unverifiedParticipants.length,
    });
  } catch (e) { next(e); }
}
