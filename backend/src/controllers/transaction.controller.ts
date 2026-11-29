import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';

import { Prisma } from '@prisma/client';

const transactionDetails = {
  events: { orderBy: { at: 'asc' } },
  ledgerTxs: { orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.BusinessTransactionInclude;

function mapTx(transaction: Prisma.BusinessTransactionGetPayload<{ include: typeof transactionDetails }>) {
  const latestLedgerAttempt = transaction.ledgerTxs[0];
  return {
    id: transaction.id,
    reference: transaction.reference,
    type: transaction.type,
    assetId: transaction.assetId,
    amountMinor: transaction.amountMinor?.toString() ?? null,
    currency: transaction.currency,
    counterparties: transaction.counterparties,
    workflowState: transaction.workflowState,
    events: transaction.events.map((event) => ({
      at: event.at.toISOString(),
      actor: event.actor,
      action: event.action,
      note: event.note ?? '',
    })),
    ledger: {
      state: latestLedgerAttempt?.commitStatus ?? latestLedgerAttempt?.submissionStatus ?? null,
      transactionId: latestLedgerAttempt?.ledgerTransactionId ?? null,
    },
    createdAt: transaction.createdAt.toISOString(),
  };
}

export async function listTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const txs = await prisma.businessTransaction.findMany({
      include: transactionDetails,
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
      include: transactionDetails,
    });
    if (!t) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    res.json(mapTx(t));
  } catch (e) { next(e); }
}
