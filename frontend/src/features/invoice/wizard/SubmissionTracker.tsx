import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorState, Input, Modal, OrgCombobox, Skeleton } from '../../../components/ui';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../services/api-client';
import AssetLifecycle from './AssetLifecycle';

const STATUS_LABEL: Record<string, string> = {
  UPLOADED: 'Uploaded — extracting fields…',
  EXTRACTING: 'Extracting invoice fields…',
  EXTRACTION_FAILED: 'Extraction failed — review fields',
  REVIEW_REQUIRED: 'Review required — edit draft fields',
  READY_FOR_REVIEW: 'Ready — click Verify to check the claim',
  VERIFYING: 'Verifying claim against GST IRP…',
  AWAITING_SIGNATURE: 'Verified — sign to register on Drunix',
  REGISTRATION_PENDING: 'Registering on Drunix ledger…',
  REGISTERED: 'Registered on Drunix ✓',
  REGISTRATION_REJECTED: 'Registration rejected by ledger',
};

const POLL_STATUSES = new Set(['UPLOADED', 'EXTRACTING', 'VERIFYING', 'REGISTRATION_PENDING']);

export default function SubmissionTracker({ submissionId, onRegistered }: { submissionId: string; onRegistered?: () => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const [draftFields, setDraftFields] = useState({
    invoiceNumber: 'INV-2026-0143',
    supplierName: 'SteelCo Pvt Ltd',
    payerName: 'Tata Motors Ltd',
    invoiceDate: '2026-11-01',
    dueDate: '2026-12-01',
    amountMinor: '7250000',
    currency: 'INR',
  });

  const payerLookupQuery = useQuery({
    queryKey: ['payer-lookup'],
    queryFn: () => api.payerLookup(),
    staleTime: 5 * 60 * 1000,
  });
  const payerOrgs = payerLookupQuery.data?.organizations ?? [];

  const [pendingSince, setPendingSince] = useState<{ status: string; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const query = useQuery({
    queryKey: ['submission', submissionId],
    queryFn: () => api.getSubmission(submissionId),
    refetchInterval: (q) => {
      const status = q.state.data?.status ?? '';
      return POLL_STATUSES.has(status) ? 2000 : false;
    },
  });

  const currentStatus = query.data?.status ?? '';
  useEffect(() => {
    if (!POLL_STATUSES.has(currentStatus)) { setPendingSince(null); return; }
    setPendingSince((prev) => (prev?.status === currentStatus ? prev : { status: currentStatus, at: Date.now() }));
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [currentStatus]);
  useEffect(() => { if (currentStatus === 'REGISTERED') onRegistered?.(); }, [currentStatus, onRegistered]);
  const waitingLong = pendingSince !== null && now - pendingSince.at > 45000;

  if (query.isLoading) return <Skeleton lines={4} />;
  if (query.isError || !query.data) return <ErrorState message="Could not load submission status." onRetry={() => query.refetch()} />;

  const sub = query.data;
  const label = STATUS_LABEL[sub.status] ?? sub.status;
  const tone = sub.status === 'REGISTERED' ? 'green' as const
    : sub.status.includes('REJECTED') || sub.status.includes('FAILED') ? 'red' as const
    : 'amber' as const;

  const handleSaveDraft = async () => {
    setBusy(true);
    setError('');
    try {
      await api.editDraft(submissionId, sub.revision, draftFields);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['submission', submissionId] });
    } catch (e: any) {
      setError(e.message ?? 'Failed to update draft');
    } finally {
      setBusy(false);
    }
  };

  const handleViewPdf = async (docId: string) => {
    setError('');
    try {
      await api.openDocument(docId);
    } catch (e: any) {
      setError(e.message ?? 'Could not open PDF');
    }
  };

  const act = async (code: string) => {
    if (code === 'EDIT_DRAFT') {
      const existing = (sub.draftFields as any) || {};
      setDraftFields({
        invoiceNumber: existing.invoiceNumber || 'INV-2026-0143',
        supplierName: user?.organization || existing.supplierName || 'SteelCo Pvt Ltd',
        payerName: existing.payerName || 'Tata Motors Ltd',
        invoiceDate: existing.invoiceDate || '2026-11-01',
        dueDate: existing.dueDate || '2026-12-01',
        amountMinor: existing.amountMinor || '7250000',
        currency: 'INR',
      });
      setEditing(true);
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (code === 'VERIFY') {
        await api.verifySubmission(submissionId, sub.revision);
      } else if (code === 'SIGN') {
        const ch = await api.challengeSubmission(submissionId, undefined, sub.revision);
        await api.attestSubmission(submissionId, ch.challengeId, ch.keyId, true);
      }
      qc.invalidateQueries({ queryKey: ['submission', submissionId] });
    } catch (e: any) {
      setError(e.message ?? 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 font-mono">{submissionId}</p>
            <p className="mt-1 text-sm font-semibold">{label}</p>
            {sub.documents?.[0] && (
              <p className="mt-1 text-xs text-slate-500">
                Document: <span className="font-medium text-slate-700">{sub.documents[0].fileName}</span>
              </p>
            )}
          </div>
          <Badge tone={tone}>{sub.status.replaceAll('_', ' ')}</Badge>
        </div>

        {sub.reviewIssues?.length > 0 && (
          <ul className="text-sm text-amber-700 list-disc list-inside">
            {sub.reviewIssues.map((issue, i) => <li key={i}>{issue}</li>)}
          </ul>
        )}

        {sub.assetId && (
          <p className="text-sm text-green-700">Asset ID: <strong>{sub.assetId}</strong></p>
        )}

        <div className="flex flex-wrap gap-3">
          {sub.documents?.[0] && (
            <Button variant="secondary" onClick={() => handleViewPdf(sub.documents[0].id)} disabled={busy}>
              View PDF
            </Button>
          )}
          {sub.allowedActions?.map((a) => (
            <Button key={a.code} onClick={() => act(a.code)} disabled={busy}>
              {a.code === 'VERIFY' ? 'Verify claim'
                : a.code === 'SIGN' ? 'Sign & register on Drunix'
                : a.code === 'EDIT_DRAFT' ? 'Edit draft fields'
                : a.code.replaceAll('_', ' ')}
            </Button>
          ))}
          {POLL_STATUSES.has(sub.status) && (
            <p className="text-xs text-slate-400 self-center">Processing… auto-refreshing</p>
          )}
        </div>

        {waitingLong && (
          <p className="text-sm text-amber-700">
            {sub.status === 'REGISTRATION_PENDING'
              ? 'The Drunix ledger has not confirmed this registration yet. The worker keeps retrying; if this persists, check that the Drunix orderer is up and has a Raft leader, and that the worker is running.'
              : 'This is taking longer than usual. Make sure the backend worker (npm run worker) is running.'}
          </p>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
      </Card>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit Invoice Draft">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Confirm or complete the extracted invoice fields before verification.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Invoice Number"
              value={draftFields.invoiceNumber}
              onChange={(e) => setDraftFields({ ...draftFields, invoiceNumber: e.target.value })}
            />
            <Input
              label="Currency"
              value={draftFields.currency}
              disabled
            />
            <div className="flex flex-col gap-1">
              <label className="text-[11.5px] font-medium text-slate-500 select-none">
                Supplier (Originator)
              </label>
              <div className="w-full rounded-xl border border-rule-strong bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                {draftFields.supplierName || <span className="text-slate-400">—</span>}
              </div>
            </div>
            <OrgCombobox
              label="Payer (Obligor)"
              value={draftFields.payerName}
              onChange={(name) => setDraftFields({ ...draftFields, payerName: name })}
              options={payerOrgs}
              placeholder="Search organisations…"
            />
            <Input
              label="Invoice Date (YYYY-MM-DD)"
              type="date"
              value={draftFields.invoiceDate}
              onChange={(e) => setDraftFields({ ...draftFields, invoiceDate: e.target.value })}
            />
            <Input
              label="Due Date (YYYY-MM-DD)"
              type="date"
              value={draftFields.dueDate}
              onChange={(e) => setDraftFields({ ...draftFields, dueDate: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Invoice Amount (₹)"
                type="text"
                value={draftFields.amountMinor}
                onChange={(e) => setDraftFields({ ...draftFields, amountMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                e.g. 7250000 = ₹72,50,000
              </p>
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={handleSaveDraft} loading={busy}>
              Save &amp; Continue
            </Button>
          </div>
        </div>
      </Modal>
      {sub.assetId && <div className="mt-6"><AssetLifecycle assetId={sub.assetId} /></div>}
    </>
  );
}
