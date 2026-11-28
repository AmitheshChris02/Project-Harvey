import { useState } from 'react';
import { Card, Stepper } from '../../../components/ui';
import type { InvoiceFields } from '../../../types/invoice';
import type { DistributionMode } from '../../../types/distribution';
import InvoiceUpload from '../upload/InvoiceUpload';
import FieldExtractionForm from '../extraction/FieldExtractionForm';
import SubmitStep from './SubmitStep';
import ValidationTracker from '../../validation/tracker/ValidationTracker';
import DistributionSelector from '../../distribution/DistributionSelector';

const steps = [{ id: 'upload', label: 'Upload' }, { id: 'extract', label: 'Map fields' }, { id: 'submit', label: 'Review' }, { id: 'validation', label: 'Validation' }, { id: 'distribution', label: 'Distribution' }];

export default function InvoiceWizard() {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<InvoiceFields | null>(null);
  const [mode, setMode] = useState<DistributionMode | null>(null);
  return <div className="space-y-6">
    <Stepper steps={steps} currentIndex={step} />
    {file && step > 0 && <Card className="flex items-center justify-between gap-4 p-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Source document</p><p className="mt-1 text-sm font-semibold text-[#0F2A4A]">{file.name}</p></div><button className="text-sm font-semibold text-teal-700" onClick={() => setStep(0)}>Replace PDF</button></Card>}
    {step === 0 && <InvoiceUpload onUploaded={(uploadedFile) => { setFile(uploadedFile); setStep(1); }} />}
    {step === 1 && <FieldExtractionForm fileName={file?.name} onComplete={(values) => { setFields(values); setStep(2); }} />}
    {step === 2 && fields && <SubmitStep fields={fields} onSubmit={() => setStep(3)} />}
    {step === 3 && <ValidationTracker onComplete={() => setStep(4)} />}
    {step === 4 && <DistributionSelector onComplete={setMode} />}
    {mode && <div className="rounded-lg bg-green-50 p-4 text-sm text-green-800">Invoice distribution configured: {mode.replaceAll('_', ' ')}.</div>}
  </div>;
}
