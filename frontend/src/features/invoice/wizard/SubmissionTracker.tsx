import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorState, Input, Modal, Skeleton } from '../../../components/ui';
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
const TERMINAL = new Set(['REGISTERED', 'REGISTRATION_REJECTED', 'EXTRACTION_FAILED']);

export default function SubmissionTracker({ submissionId, onRegistered }: { submissionId: string; onRegistered?: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  // Form state for editing draft fields
  const [draftFields, setDraftFields] = useState({
    invoiceNumber: 'INV-2026-0143',
    supplierName: 'SteelCo Pvt Ltd',
    payerName: 'Tata Motors',
    invoiceDate: '2026-11-01',
    dueDate: '2026-12-01',
    amountMinor: '7250000', // ₹72,50,000 — amounts are stored and entered as whole rupees
    currency: 'INR',
  });

  // How long the submission has sat in its current processing state, to explain long waits.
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

  const act = async (code: string) => {
    if (code === 'EDIT_DRAFT') {
      const existing = (sub.draftFields as any) || {};
      setDraftFields({
        invoiceNumber: existing.invoiceNumber || 'INV-2026-0143',
        supplierName: existing.supplierName || 'SteelCo Pvt Ltd',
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
        // Demo signing: challenge then attest with demo=true
        const ch = await api.challengeSubmission(submissionId, 'steelco-signing', sub.revision);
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
            <Input
              label="Supplier (Originator)"
              value={draftFields.supplierName}
              onChange={(e) => setDraftFields({ ...draftFields, supplierName: e.target.value })}
            />
            <Input
              label="Payer (Obligor)"
              value={draftFields.payerName}
              onChange={(e) => setDraftFields({ ...draftFields, payerName: e.target.value })}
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
      {/* Keep showing the lifecycle once registered — including the distribution route once
          chosen, Citi's valuation, and units sold — not just at the moment status is exactly
          REGISTERED; it used to disappear the moment the submission progressed any further. */}
      {sub.assetId && <div className="mt-6"><AssetLifecycle assetId={sub.assetId} /></div>}
    </>
  );
}
