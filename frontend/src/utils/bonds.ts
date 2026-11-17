import type { BondDetails } from '../types';

const MONTHS_PER_COUPON: Record<string, number> = { ANNUAL: 12, SEMI_ANNUAL: 6, QUARTERLY: 3, MONTHLY: 1 };

/** Next coupon date for a bond, stepping back from maturity by the coupon period. */
export function nextCouponDate(bond: Pick<BondDetails, 'maturityDate' | 'couponFrequency'>, now = Date.now()): Date | undefined {
  const step = MONTHS_PER_COUPON[bond.couponFrequency] ?? 12;
  let d = new Date(bond.maturityDate);
  if (isNaN(+d) || +d < now) return undefined;
  for (;;) {
    const prev = new Date(d);
    prev.setMonth(prev.getMonth() - step);
    if (+prev <= now) return d;
    d = prev;
  }
}

/** Earliest upcoming coupon date across several bonds. */
export function earliestCoupon(bonds: Array<Pick<BondDetails, 'maturityDate' | 'couponFrequency'> | undefined>): Date | undefined {
  return bonds
    .map((b) => (b ? nextCouponDate(b) : undefined))
    .filter((d): d is Date => !!d)
    .sort((a, b) => +a - +b)[0];
}
