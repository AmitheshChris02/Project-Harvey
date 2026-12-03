// Mirrors chaincode/trusted-asset/engine/coupon.go and servicing.go so invalid terms are
// rejected before anything is signed. The ledger remains the source of truth for schedules.

export type PaymentTerms = { id: string; kind: 'INTEREST' | 'PRINCIPAL'; recordDate: string; dueDate: string; amountMinor: string };
export type PaymentSchedule = { payerId: string; agentId: string; collectionAccount: string; payments: PaymentTerms[] };
export type CouponTerms = { projectValueMinor: string; annualCouponBps: number; paymentsPerYear: number; collectionAccount: string };
type ScheduleAsset = { faceValueMinor: string; issueDate: string; maturityDate: string; payerId: string };

export class ScheduleError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const QUANTITY = /^[1-9][0-9]{0,18}$/;
/** engine.IsClaimReference */
export const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;

export const utcDate = (date: Date) => date.toISOString().slice(0, 10);
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return utcDate(value);
}

/** Equal full calendar periods from issue; day clipped to the month's last day; principal at maturity. */
export function couponSchedule(asset: ScheduleAsset, agentId: string, terms: CouponTerms): PaymentSchedule {
  const invalid = (message: string) => new ScheduleError('ERR_COUPON_TERMS', message);
  if (!QUANTITY.test(asset.faceValueMinor)) throw invalid('Face value must be a positive amount');
  if (!QUANTITY.test(terms.projectValueMinor)) throw invalid('Project value must be a positive amount');
  const freq = terms.paymentsPerYear;
  if (!Number.isInteger(freq) || freq <= 0 || 12 % freq !== 0) throw invalid('Payments per year must divide 12');
  if (!Number.isInteger(terms.annualCouponBps) || terms.annualCouponBps < 0) throw invalid('Coupon basis points must be zero or more');
  if (!terms.collectionAccount) throw invalid('A collection account is required');
  if (!DATE.test(asset.issueDate) || !DATE.test(asset.maturityDate) || asset.maturityDate <= asset.issueDate) {
    throw invalid('Maturity must follow issue');
  }
  const payments: PaymentTerms[] = [];
  const add = (id: string, kind: PaymentTerms['kind'], amountMinor: string, dueDate: string) =>
    payments.push({ id, kind, recordDate: addDays(dueDate, -1), dueDate, amountMinor });
  if (terms.annualCouponBps > 0) {
    const den = BigInt(10_000 * freq);
    const coupon = (BigInt(asset.faceValueMinor) * BigInt(terms.annualCouponBps) + den / 2n) / den;
    if (coupon <= 0n || coupon > 9_223_372_036_854_775_807n) throw invalid('Each coupon must be at least one minor unit');
    const [y, m, d] = asset.issueDate.split('-').map(Number);
    for (let i = 1; ; i += 1) {
      const first = new Date(Date.UTC(y, m - 1 + i * (12 / freq), 1));
      const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      const due = utcDate(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))));
      if (due > asset.maturityDate) throw invalid('A positive-rate bond must mature on a coupon period boundary');
      add(`coupon-${i}`, 'INTEREST', coupon.toString(), due);
      if (due === asset.maturityDate) break;
    }
  }
  add('principal', 'PRINCIPAL', asset.faceValueMinor, asset.maturityDate);
  const schedule = { payerId: asset.payerId, agentId, collectionAccount: terms.collectionAccount, payments };
  validateSchedule(schedule, asset);
  return schedule;
}

/** One principal payment for an invoice; record date is the preceding UTC calendar day. */
export function invoiceSchedule(asset: ScheduleAsset, agentId: string, collectionAccount: string): PaymentSchedule {
  const schedule: PaymentSchedule = {
    payerId: asset.payerId, agentId, collectionAccount,
    payments: [{ id: 'principal', kind: 'PRINCIPAL', recordDate: addDays(asset.maturityDate, -1), dueDate: asset.maturityDate, amountMinor: asset.faceValueMinor }],
  };
  validateSchedule(schedule, asset);
  return schedule;
}

export function validateSchedule(s: PaymentSchedule, asset: ScheduleAsset) {
  if (!s.agentId || !s.collectionAccount || !s.payments.length || s.payerId !== asset.payerId) {
    throw new ScheduleError('ERR_INVALID_SCHEDULE', 'Schedule parties are incomplete');
  }
  const ids = new Set<string>();
  let previous = '';
  s.payments.forEach((p, i) => {
    if (!REFERENCE.test(p.id) || ids.has(p.id) || !DATE.test(p.recordDate) || !DATE.test(p.dueDate) || !QUANTITY.test(p.amountMinor) ||
        p.recordDate < asset.issueDate || p.recordDate < previous || p.recordDate > p.dueDate || p.dueDate > asset.maturityDate) {
      throw new ScheduleError('ERR_INVALID_SCHEDULE', `Payment ${p.id} has invalid dates or amount`);
    }
    const final = i === s.payments.length - 1;
    if ((final && (p.kind !== 'PRINCIPAL' || p.dueDate !== asset.maturityDate || p.amountMinor !== asset.faceValueMinor)) ||
        (!final && p.kind !== 'INTEREST')) {
      throw new ScheduleError('ERR_INVALID_SCHEDULE_TERMS', 'Coupons precede a final principal payment at maturity');
    }
    ids.add(p.id);
    previous = p.recordDate;
  });
}

/** The ledger requires the first record date to be strictly after today (UTC). */
export function assertBeforeFirstRecordDate(s: PaymentSchedule, now = new Date()) {
  if (s.payments[0].recordDate <= utcDate(now)) {
    throw new ScheduleError('ERR_HISTORICAL_SCHEDULE', 'Acceptance must precede the first record date (T-1)');
  }
}
