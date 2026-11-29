import { useRef, useState } from 'react';
import { Button, Card } from '../../../components/ui';
import { api } from '../../../services/api-client';

export default function InvoiceUpload({ onUploaded }: { onUploaded: (submissionId: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const choose = (candidate?: File) => {
    if (!candidate) return;
    if (candidate.type !== 'application/pdf') return setError('File type not supported — PDF only.');
    if (candidate.size > 10 * 1024 * 1024) return setError('File exceeds the 10 MB limit.');
    setError('');
    setFile(candidate);
  };

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      const result = await api.uploadInvoice(fd);
      // Backend returns { submissionId, ... } — fall back to .id for safety
      const id = (result as any).submissionId ?? (result as any).id;
      if (!id) throw new Error('No submission ID returned from server.');
      onUploaded(id);
    } catch (e: any) {
      setError(e.message ?? 'Upload failed. Please retry.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card className="space-y-4 p-6">
      <div>
        <h2 className="section-title">Upload invoice document</h2>
        <p className="mt-1 text-sm text-slate-500">Upload a PDF — Harvey will extract fields, verify the claim, and register it on the Drunix ledger.</p>
      </div>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}
        className="rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-10 text-center"
      >
        <p className="font-semibold text-[#0F2A4A]">Drag and drop your invoice PDF here</p>
        <p className="mt-1 text-xs text-slate-500">PDF only · maximum file size 10 MB</p>
        <Button variant="secondary" className="mt-4" onClick={() => inputRef.current?.click()}>Browse PDF</Button>
        <input ref={inputRef} className="hidden" type="file" accept="application/pdf" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {file && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4 text-sm">
          <span>Selected: <strong>{file.name}</strong></span>
          <Button onClick={upload} disabled={uploading}>{uploading ? 'Uploading…' : 'Upload & extract fields'}</Button>
        </div>
      )}
    </Card>
  );
}
