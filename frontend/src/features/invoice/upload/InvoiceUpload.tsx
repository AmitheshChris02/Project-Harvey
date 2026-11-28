import { useRef, useState } from 'react';
import { Button, Card } from '../../../components/ui';

export default function InvoiceUpload({ onUploaded }: { onUploaded: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const choose = (candidate?: File) => {
    if (!candidate) return;
    if (candidate.type !== 'application/pdf') return setError('File type not supported — PDF only.');
    if (candidate.size > 10 * 1024 * 1024) return setError('File exceeds the 10 MB limit.');
    setError('');
    setFile(candidate);
  };

  return <Card className="space-y-4 p-6">
    <div><h2 className="section-title">Upload invoice document</h2><p className="mt-1 text-sm text-slate-500">Upload a PDF, review the extracted field mappings, then submit the asset for validation.</p></div>
    <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); choose(event.dataTransfer.files[0]); }} className="rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-10 text-center">
      <p className="font-semibold text-[#0F2A4A]">Drag and drop your invoice PDF here</p><p className="mt-1 text-xs text-slate-500">PDF only · maximum file size 10 MB</p>
      <Button variant="secondary" className="mt-4" onClick={() => inputRef.current?.click()}>Browse PDF</Button>
      <input ref={inputRef} className="hidden" type="file" accept="application/pdf" onChange={(event) => choose(event.target.files?.[0])} />
    </div>
    {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    {file && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4 text-sm"><span>Selected document: <strong>{file.name}</strong></span><Button onClick={() => onUploaded(file)}>Extract fields</Button></div>}
  </Card>;
}
