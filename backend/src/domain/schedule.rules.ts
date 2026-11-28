// Payment schedules for the registration statement. validateSchedule mirrors engine.ValidateSchedule
// in chaincode/trusted-asset/engine/servicing.go so problems surface before a ledger call.
import type { PaymentSchedule, PaymentTerms } from '../integrations/drunix/types';
import { addDays, isDateOnly } from '../lib/time';
import { isReference } from '../lib/ledger/patterns';
import { mulExact, parseQuantity } from '../lib/money';

export const INVOICE_RECORD_DAYS_BEFORE_DUE = 3;

export function collectionAccountFor(assetId: string): string {
  return `CITI-COLL-${assetId}`;
}

/** One PRINCIPAL payment of the face value on the due date; record date 3 days earlier (not before issue). */
export function invoiceSchedule(input: {
  assetId: string;
  payerId: string;
  agentId: string;
  issueDate: string;
  dueDate: string;
  faceValueMinor: string;
}): PaymentSchedule {
  const candidate = addDays(input.dueDate, -INVOICE_RECORD_DAYS_BEFORE_DUE);
  const recordDate = candidate < input.issueDate ? input.issueDate : candidate;
  return {
    payerId: input.payerId,
    agentId: input.agentId,
    collectionAccount: collectionAccountFor(input.assetId),
    payments: [{ id: 'PRINCIPAL-1', kind: 'PRINCIPAL', recordDate, dueDate: input.dueDate, amountMinor: input.faceValueMinor }],
  };
}

/**
 * Annual coupons at couponBps of face value on each anniversary of the issue date, then principal
 * at maturity. Record dates fall recordDaysBefore days before each due date.
 */
export function bondSchedule(input: {
  assetId: string;
  payerId: string;
  agentId: string;
  issueDate: string;
  maturityDate: string;
  faceValueMinor: string;
  couponBps: number;
  recordDaysBefore?: number;
}): PaymentSchedule {
  const face = parseQuantity(input.faceValueMinor);
  const coupon = mulExact(face, BigInt(input.couponBps)) / 10_000n;
  const days = input.recordDaysBefore ?? 15;
  const payments: PaymentTerms[] = [];
  const startYear = Number(input.issueDate.slice(0, 4));
  const maturityYear = Number(input.maturityDate.slice(0, 4));
  for (let year = startYear + 1; year < maturityYear; year += 1) {
    const due = `${year}${input.issueDate.slice(4)}`;
    if (due >= input.maturityDate) break;
    payments.push({ id: `COUPON-${year}`, kind: 'INTEREST', recordDate: addDays(due, -days), dueDate: due, amountMinor: coupon.toString() });
  }
  payments.push({
    id: 'PRINCIPAL-1',
    kind: 'PRINCIPAL',
    recordDate: addDays(input.maturityDate, -days),
    dueDate: input.maturityDate,
    amountMinor: input.faceValueMinor,
  });
  return { payerId: input.payerId, agentId: input.agentId, collectionAccount: collectionAccountFor(input.assetId), payments };
}

/** Returns a reason code, or null when the chaincode would accept the schedule. */
export function validateSchedule(
  schedule: PaymentSchedule,
  asset: { counterpartyOrgId: string; originatorOrgId: string; issueDate: string; maturityDate: string; faceValueMinor: string },
): string | null {
  const payer = asset.counterpartyOrgId || asset.originatorOrgId;
  if (schedule.payerId !== payer || !schedule.agentId || !schedule.collectionAccount || schedule.payments.length === 0) {
    return 'ERR_INVALID_SCHEDULE';
  }
  const ids = new Set<string>();
  let previous = '';
  for (let i = 0; i < schedule.payments.length; i += 1) {
    const p = schedule.payments[i];
    let amountOk = true;
    try {
      parseQuantity(p.amountMinor);
    } catch {
      amountOk = false;
    }
    if (
      !isReference(p.id) || ids.has(p.id) || !isDateOnly(p.recordDate) || !isDateOnly(p.dueDate) || !amountOk ||
      p.recordDate < asset.issueDate || p.recordDate < previous || p.recordDate > p.dueDate || p.dueDate > asset.maturityDate
    ) {
      return 'ERR_INVALID_SCHEDULE';
    }
    const final = i === schedule.payments.length - 1;
    if ((final && (p.kind !== 'PRINCIPAL' || p.dueDate !== asset.maturityDate || p.amountMinor !== asset.faceValueMinor)) || (!final && p.kind !== 'INTEREST')) {
      return 'ERR_INVALID_SCHEDULE_TERMS';
    }
    ids.add(p.id);
    previous = p.recordDate;
  }
  return null;
}
