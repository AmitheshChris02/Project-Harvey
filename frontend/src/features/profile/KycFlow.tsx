import { useState } from 'react';
import { Button, Input, Stepper } from '../../components/ui';
import { api } from '../../services/api-client';
import { DemoDataLabel } from '../../components/ui';

export default function KycFlow({ onVerified }: { onVerified?: () => void }) {
  const [step, setStep] = useState(0);
  const [reference, setReference] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await api.submitKyc({ panNumber: reference, address: 'Provided during KYC', documentType: 'PAN' });
      setMessage(result.status === 'VERIFIED' ? 'KYC verified successfully.' : 'KYC application submitted successfully.');
      setStep(2);
      if (result.status === 'VERIFIED') onVerified?.();
    } catch {
      setMessage('Unable to submit KYC. Your entries were retained.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-lg border border-slate-200 p-5">
      <div className="flex justify-between gap-3">
        <h2 className="section-title">KYC verification</h2>
        <DemoDataLabel />
      </div>
      <Stepper steps={[{ id: 'details', label: 'Details' }, { id: 'review', label: 'Review' }, { id: 'complete', label: 'Verified' }]} currentIndex={step} />
      {step === 0 && (
        <div className="mt-5">
          <Input label="PAN / identity reference" value={reference} onChange={(e) => setReference(e.target.value)} hint="Enter your PAN or KYC document reference." />
          <Button className="mt-4" disabled={!reference.trim()} onClick={() => setStep(1)}>Review application</Button>
        </div>
      )}
      {step === 1 && (
        <div className="mt-5">
          <p className="text-sm text-slate-600">Reference: {reference}</p>
          <Button className="mt-4" loading={busy} onClick={submit}>Submit KYC</Button>
        </div>
      )}
      {message && <p className="mt-4 text-sm text-teal-700" role="status">{message}</p>}
    </section>
  );
}
