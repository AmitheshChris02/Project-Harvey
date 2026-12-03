import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, Stepper } from '../../../components/ui';
import InvoiceUpload from '../upload/InvoiceUpload';
import SubmissionTracker from './SubmissionTracker';

const steps = [
  { id: 'upload', label: 'Upload' },
  { id: 'track', label: 'Verify & Register' },
  { id: 'lifecycle', label: 'Acknowledge & Value' },
];

export default function InvoiceWizard() {
  const [step, setStep] = useState(0);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);
  const qc = useQueryClient();

  const onUploaded = (id: string) => {
    setSubmissionId(id);
    setStep(1);
    qc.invalidateQueries({ queryKey: ['submissions'] });
  };

  return (
    <div className="space-y-6">
      <Stepper steps={steps} currentIndex={registered ? 2 : step} />
      {step === 0 && <InvoiceUpload onUploaded={onUploaded} />}
      {step === 1 && submissionId && <SubmissionTracker submissionId={submissionId} onRegistered={() => setRegistered(true)} />}
    </div>
  );
}
