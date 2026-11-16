// Persists transaction IDs and submission state, awaits async commit status, updates PostgreSQL.

export type LedgerTxRecord = {
  id: string;
  businessTransactionId: string;
  assetId: string;
  transactionFunction: string;
  ledgerTransactionId?: string;
  submissionStatus: 'DRAFT' | 'SUBMITTED' | 'PENDING_COMMIT' | 'COMMITTED' | 'FAILED';
  commitStatus?: string;
  validationCode?: string;
  idempotencyKey: string;
  submittedAt?: Date;
  committedAt?: Date;
  errorMessage?: string;
};

export async function persistSubmission(record: Omit<LedgerTxRecord, 'id'>): Promise<LedgerTxRecord> {
  // TODO: prisma.ledgerTransaction.create({ data: record })
  throw new Error('persistSubmission not yet implemented');
}

export async function updateCommitStatus(id: string, ledgerTransactionId: string, status: string, code?: string): Promise<void> {
  // TODO: prisma.ledgerTransaction.update({ where: { id }, data: { ledgerTransactionId, commitStatus: status, validationCode: code, committedAt: new Date() } })
  throw new Error('updateCommitStatus not yet implemented');
}
