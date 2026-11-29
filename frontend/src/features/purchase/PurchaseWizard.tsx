import { useMemo, useState } from 'react';
import { Button, Input, Stepper } from '../../components/ui';
import { api } from '../../services/api-client';

export default function PurchaseWizard({
  offeringId,
  availableUnits,
  unitPriceMinor,
}: {
  offeringId: string;
  availableUnits: string;
  unitPriceMinor: string;
}) {
  const [qty, setQty] = useState(1);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [purchaseId, setPurchaseId] = useState('');

  const maxUnits = Number(availableUnits);
  const unitPrice = Number(unitPriceMinor) / 100;
  const total = useMemo(() => qty * unitPrice, [qty, unitPrice]);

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
          <Button disabled={qty < 1 || qty > maxUnits} onClick={() => setStep(1)}>Review order</Button>
        </>
      )}
      {step === 1 && (
        <>
          <p className="text-sm">{qty} units at ₹{unitPrice.toLocaleString('en-IN')} each. Total ₹{total.toLocaleString('en-IN')}.</p>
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
