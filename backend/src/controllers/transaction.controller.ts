import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';

function ledgerState(workflowState: string): string {
  if (workflowState === 'COMPLETED') return 'COMMITTED';
  if (workflowState === 'CANCELLED' || workflowState === 'REJECTED') return 'FAILED';
  return 'PENDING_COMMIT';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapTx(t: any) {
  return {
    id: t.id as string,
    reference: t.reference as string,
    type: t.type as string,
    assetId: t.assetId as string,
    amount: t.amount != null ? Number(t.amount.toString()) : null,
    counterparties: t.counterparties as string[],
    workflowState: t.workflowState as string,
    events: ((t.events ?? []) as Array<{ at: Date; actor: string; action: string; note: string | null }>).map((e) => ({
      at: e.at.toISOString(),
      actor: e.actor,
      action: e.action,
      note: e.note ?? '',
    })),
    ledger: {
      state: ledgerState(t.workflowState as string),
      transactionId: null as string | null,
    },
    settlementSimulated: true,
    createdAt: (t.createdAt as Date).toISOString(),
  };
}

export async function listTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const txs = await prisma.businessTransaction.findMany({
      include: { events: { orderBy: { at: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(txs.map(mapTx));
  } catch (e) { next(e); }
}

export async function getTransaction(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params['id'] as string;
    const t = await prisma.businessTransaction.findUnique({
      where: { id },
      include: { events: { orderBy: { at: 'asc' } } },
    });
    if (!t) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    res.json(mapTx(t));
  } catch (e) { next(e); }
}
