import { useMemo, useState } from 'react';
import { Button, Input, Stepper } from '../../components/ui';
import { api } from '../../services/api-client';

export default function PurchaseWizard({
  offeringId,
  availableUnits,
  unitPriceMinor,
  /** What one unit redeems for at maturity, in rupees — shown alongside the purchase cost. */
  maturityPerUnitMinor,
  /** A bond's return comes from its coupon, not from a discount on the unit price (unlike an
   * invoice) — so when set, this is shown alongside the maturity payout. */
  coupon,
}: {
  offeringId: string;
  availableUnits: string;
  unitPriceMinor: string;
  maturityPerUnitMinor?: number | null;
  coupon?: { annualCouponBps: number; paymentsPerYear: number } | null;
}) {
  const [qty, setQty] = useState(1);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [purchaseId, setPurchaseId] = useState('');

  const maxUnits = Number(availableUnits);
  const unitPrice = Number(unitPriceMinor);
  const total = useMemo(() => qty * unitPrice, [qty, unitPrice]);
  const maturityTotal = maturityPerUnitMinor != null ? qty * maturityPerUnitMinor : null;
  // Coupon is paid on face value (what a unit redeems for), not on the purchase price.
  const couponPerPeriod = coupon && maturityPerUnitMinor != null
    ? (qty * maturityPerUnitMinor * coupon.annualCouponBps) / 10_000 / coupon.paymentsPerYear
    : null;
  const couponNote = coupon && couponPerPeriod != null
    ? `Plus a ${(coupon.annualCouponBps / 100).toFixed(2)}% annual coupon — ₹${Math.round(couponPerPeriod).toLocaleString('en-IN')} every payment, ${coupon.paymentsPerYear}×/year until maturity.`
    : null;

  const confirm = async () => {
    try {
      setError('');
      const result = await api.buyUnits(offeringId, String(qty));
      setPurchaseId(result.purchaseId);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Purchase failed');
    }
  };

  return (
    <div className="mt-6 space-y-4">
      <Stepper
        steps={[{ id: 'quantity', label: 'Quantity' }, { id: 'review', label: 'Review' }, { id: 'confirm', label: 'Confirm' }, { id: 'success', label: 'Success' }]}
        currentIndex={step}
      />
      {step === 0 && (
        <>
          <Input label="Quantity" type="number" min={1} max={maxUnits} value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            error={qty < 1 || qty > maxUnits ? `Enter 1–${maxUnits} units` : undefined} />
          <p className="text-sm">Total: ₹{total.toLocaleString('en-IN')}</p>
          {maturityTotal != null && (
            <p className="text-xs text-slate-500">You'll receive ₹{maturityTotal.toLocaleString('en-IN')} at maturity.</p>
          )}
          {couponNote && <p className="text-xs text-teal-700">{couponNote}</p>}
          <Button disabled={qty < 1 || qty > maxUnits} onClick={() => setStep(1)}>Review order</Button>
        </>
      )}
      {step === 1 && (
        <>
          <p className="text-sm">{qty} units at ₹{unitPrice.toLocaleString('en-IN')} each. Total ₹{total.toLocaleString('en-IN')}.</p>
          {maturityTotal != null && (
            <p className="text-xs text-slate-500">Maturity payout: ₹{maturityTotal.toLocaleString('en-IN')}.</p>
          )}
          {couponNote && <p className="text-xs text-teal-700">{couponNote}</p>}
          <Button onClick={() => setStep(2)}>Continue</Button>
        </>
      )}
      {step === 2 && (
        <>
          <p className="text-sm">Confirm this order to reserve available units on-chain.</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button onClick={confirm}>Confirm purchase</Button>
        </>
      )}
      {step === 3 && (
        <p className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
          Purchase submitted. ID: {purchaseId}. Settlement is processing on-chain.
        </p>
      )}
    </div>
  );
}
