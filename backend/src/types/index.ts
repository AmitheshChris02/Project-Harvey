export type AppRole =
  | 'ORIGINATOR'
  | 'OBLIGOR'
  | 'VERIFIER'
  | 'BANK_FINANCIER'
  | 'MUNICIPAL_ISSUER'
  | 'PUBLIC_INVESTOR'
  | 'CITI_BUYER'
  | 'CITI_OPERATIONS'
  | 'CITI_VALUATION'
  | 'REGULATOR_OBSERVER'
  | 'NETWORK_ADMIN';

export type WorkflowState =
  | 'CREATED'
  | 'ELIGIBILITY_CHECKED'
  | 'RESERVED'
  | 'FUNDS_HOLD_PENDING'
  | 'FUNDS_HELD'
  | 'LEDGER_TRANSFER_PENDING'
  | 'COMPLETED'
  | 'REJECTED'
  | 'FUNDS_HOLD_FAILED'
  | 'LEDGER_TRANSFER_FAILED'
  | 'COMPENSATION_PENDING'
  | 'EXPIRED'
  | 'CANCELLED';

export type LedgerState = 'DRAFT' | 'SUBMITTED' | 'PENDING_COMMIT' | 'COMMITTED' | 'FAILED';

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  organizationId: string;
  organization: string;
  mspId: string;
  permissions: string[];
  allowedWorkspaces: string[];
};
