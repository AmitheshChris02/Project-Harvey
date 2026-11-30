import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Stepper } from '../../../components/ui';
import BondIssueForm from './BondIssueForm';
import BondSubmissionTracker from './BondSubmissionTracker';

const steps = [
  { id: 'issue', label: 'Issue' },
  { id: 'track', label: 'Register & Lifecycle' },
];

export default function BondWizard() {
  const [submission, setSubmission] = useState<{ submissionId: string; assetId: string } | null>(null);
  const qc = useQueryClient();

  const onIssued = (submissionId: string, assetId: string) => {
    setSubmission({ submissionId, assetId });
    qc.invalidateQueries({ queryKey: ['bond-submissions'] });
  };

  return (
    <div className="space-y-6">
      <Stepper steps={steps} currentIndex={submission ? 1 : 0} />
      {!submission && <BondIssueForm onIssued={onIssued} />}
      {submission && <BondSubmissionTracker submissionId={submission.submissionId} assetId={submission.assetId} />}
    </div>
  );
}
