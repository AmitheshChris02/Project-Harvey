import { AppError } from '../http/errors';

const CODE = /ERR_[A-Z0-9_]+/;

/** Extracts the chaincode error code from an endorsement message. */
export function ledgerErrorCode(message: string | undefined): string {
  return (message && CODE.exec(message)?.[0]) || 'ERR_CHAINCODE_INPUT';
}

const NOT_FOUND = new Set([
  'ERR_ASSET_NOT_FOUND', 'ERR_HOLDING_NOT_FOUND', 'ERR_OFFERING_NOT_FOUND', 'ERR_SETTLEMENT_NOT_FOUND',
  'ERR_SNAPSHOT_NOT_FOUND', 'ERR_BATCH_NOT_FOUND', 'ERR_SCHEDULE_NOT_FOUND', 'ERR_PAYMENT_NOT_FOUND', 'ERR_KEY_NOT_FOUND',
]);
const FORBIDDEN = new Set(['ERR_UNAUTHORIZED']);
const BAD_SIGNATURE = new Set([
  'ERR_INVALID_APPROVAL', 'ERR_UNTRUSTED_KEY', 'ERR_INVALID_SIGNATURE', 'ERR_UNTRUSTED_PAYMENT_KEY',
]);
const CONFLICT = new Set([
  'ERR_STALE_ASSET', 'ERR_OPERATION_CONFLICT', 'ERR_PURCHASE_CONFLICT', 'ERR_ASSET_EXISTS', 'ERR_DUPLICATE_REFERENCE',
  'ERR_OFFERING_EXISTS', 'ERR_KEY_EXISTS', 'ERR_CLAIM_ALIAS_CONFLICT', 'ERR_CANCELLATION_CONFLICT',
  'ERR_PAYMENT_REFERENCE_REUSED', 'ERR_RECEIPT_REUSED', 'ERR_GATE_NOT_DUE', 'ERR_VALUATION_NOT_DUE',
  'ERR_OFFERING_NOT_ALLOWED', 'ERR_OFFERING_NOT_ACTIVE', 'ERR_RESERVATION_NOT_CANCELLABLE',
  'ERR_RESERVATION_NOT_TRANSFERABLE', 'ERR_TRANSFER_NOT_COMMITTED', 'ERR_ASSET_MATURED', 'ERR_FINAL_RECORD_DATE',
  'ERR_RECORD_DATE_FREEZE', 'ERR_BEFORE_RECORD_DATE', 'ERR_BEFORE_DUE_DATE', 'ERR_PAYMENT_NOT_DUE_OR_FUNDED',
  'ERR_PAYOUT_INCOMPLETE', 'ERR_OPEN_OBLIGATION', 'ERR_CANCELLATION_FENCE_REQUIRED', 'ERR_INSUFFICIENT_UNITS',
  'ERR_INSUFFICIENT_FREE_UNITS', 'ERR_ALREADY_BOOTSTRAPPED', 'ERR_DEFINITION_VERSION',
  'ERR_SCHEDULE_ALREADY_SET_OR_ASSET_MISSING', 'ERR_HISTORICAL_SCHEDULE',
]);
const UNAVAILABLE = new Set(['ERR_PAYMENT_PROVIDER_NOT_CONFIGURED', 'ERR_WORKFLOW_NOT_CONFIGURED']);

export function ledgerErrorStatus(code: string): number {
  if (NOT_FOUND.has(code)) return 404;
  if (FORBIDDEN.has(code)) return 403;
  if (BAD_SIGNATURE.has(code)) return 422;
  if (CONFLICT.has(code)) return 409;
  if (UNAVAILABLE.has(code)) return 503;
  return 422;
}

/** Inconsistent ledger data indicates a bug or tampering and must open a discrepancy. */
export const isInconsistency = (code: string) => code.startsWith('ERR_INCONSISTENT_');

export class LedgerRejection extends AppError {
  constructor(public readonly ledgerCode: string, message?: string) {
    super(ledgerCode, ledgerErrorStatus(ledgerCode), message ?? ledgerCode);
    this.name = 'LedgerRejection';
  }
}

/** Raised when the ledger could not be reached or the outcome is unknown. */
export class LedgerUnavailable extends AppError {
  constructor(message = 'Ledger is unavailable') {
    super('LEDGER_UNAVAILABLE', 503, message);
    this.name = 'LedgerUnavailable';
  }
}
