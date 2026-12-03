import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Stepper } from '../../../components/ui';
import BondIssueForm from './BondIssueForm';
import BondSubmissionTracker from './BondSubmissionTracker';

const steps = [
  { id: 'upload', label: 'Upload Offering PDF' },
  { id: 'track', label: 'Review, Verify & Sign' },
  { id: 'lifecycle', label: 'Custody & Value' },
];

export default function BondWizard() {
  const [step, setStep] = useState(0);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);
  const qc = useQueryClient();

  const onUploaded = (id: string) => {
    setSubmissionId(id);
    setStep(1);
    qc.invalidateQueries({ queryKey: ['bond-submissions'] });
  };

  return (
    <div className="space-y-6">
      <Stepper steps={steps} currentIndex={registered ? 2 : step} />
      {step === 0 && <BondIssueForm onUploaded={onUploaded} />}
      {step === 1 && submissionId && (
        <BondSubmissionTracker submissionId={submissionId} onRegistered={() => setRegistered(true)} />
      )}
    </div>
  );
}
