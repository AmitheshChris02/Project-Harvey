import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import type { AuthenticatedUser } from '../types';

const channel = () => process.env.DRUNIX_CHANNEL ?? 'harvey';

export async function getVerificationQueue(req: Request, res: Response, next: NextFunction) {
  try {
    const items = await prisma.asset.findMany({
      where: {
        ledgerChannel: channel(),
        ledgerState: { in: ['AWAITING_CUSTODIAN_VERIFICATION', 'AWAITING_VALUATION'] },
      },
      select: {
        assetId: true, assetTypeCode: true, ledgerState: true, ledgerVersion: true,
        faceValueMinor: true, currency: true, originatorParticipantId: true,
        counterpartyParticipantId: true, registeredAt: true,
        registrationVersion: {
          select: {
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
      },
      orderBy: { registeredAt: 'asc' },
      take: 100,
    });
    res.json({
      items: items.map(({ registrationVersion, ...a }) => ({
        ...a,
        faceValueMinor: a.faceValueMinor.toString(),
        documents: (registrationVersion?.submission.documents ?? []).map((doc) => ({
          ...doc,
          sizeBytes: doc.sizeBytes.toString(),
          contentUrl: `/api/documents/${doc.id}/content`,
        })),
      })),
    });
  } catch (e) { next(e); }
}

export async function getSettlements(req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await prisma.settlementWorkflow.findMany({
      where: { state: { in: ['CREATED', 'HELD', 'RESERVED'] } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ items: rows });
  } catch (e) { next(e); }
}

export async function getCustody(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as Request & { user: AuthenticatedUser }).user;
    const items = await prisma.asset.findMany({
      where: { ledgerChannel: channel(), ledgerState: { in: ['AWAITING_CUSTODIAN_VERIFICATION', 'AWAITING_VALUATION', 'AWAITING_VALUATION_DECISION'] } },
      select: { assetId: true, assetTypeCode: true, ledgerState: true, faceValueMinor: true, currency: true, originatorParticipantId: true },
      orderBy: { registeredAt: 'asc' },
      take: 100,
    });
    res.json({ items: items.map((a) => ({ ...a, faceValueMinor: a.faceValueMinor.toString() })) });
  } catch (e) { next(e); }
}

export async function getServicing(req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await prisma.scheduledPayment.findMany({
      where: { status: { not: 'CLOSED' }, outstandingMinor: { gt: 0n } },
      orderBy: { dueDate: 'asc' },
      take: 100,
    });
    res.json({
      items: rows.map((p) => ({
        assetId: p.assetId, paymentId: p.paymentId, kind: p.kind,
        dueDate: p.dueDate.toISOString().slice(0, 10),
        amountMinor: p.amountMinor.toString(), outstandingMinor: p.outstandingMinor.toString(),
        status: p.status, due: p.due, overdue: p.overdue,
      })),
    });
  } catch (e) { next(e); }
}

export async function getReconciliation(req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await prisma.ledgerTransaction.findMany({
      where: { submissionStatus: { in: ['IN_FLIGHT'] } },
      orderBy: { submittedAt: 'desc' },
      take: 100,
    });
    res.json({ items: rows });
  } catch (e) { next(e); }
}
