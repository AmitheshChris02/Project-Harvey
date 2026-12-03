import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorState, Input, Modal, Skeleton } from '../../../components/ui';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../services/api-client';
import AssetLifecycle from '../../invoice/wizard/AssetLifecycle';

const STATUS_LABEL: Record<string, string> = {
  UPLOADED: 'Uploaded — extracting bond terms…',
  EXTRACTING: 'Extracting bond offering fields…',
  EXTRACTION_FAILED: 'Extraction failed — review fields',
  REVIEW_REQUIRED: 'Review required — edit draft fields',
  READY_FOR_REVIEW: 'Ready — click Verify to validate issuance claim',
  VERIFYING: 'Verifying issuance claim…',
  AWAITING_SIGNATURE: 'Verified — sign to register bond on Drunix',
  REGISTRATION_PENDING: 'Registering bond on Drunix ledger…',
  REGISTERED: 'Registered on Drunix ✓',
  REGISTRATION_REJECTED: 'Registration rejected by ledger',
};

const POLL_STATUSES = new Set(['UPLOADED', 'EXTRACTING', 'VERIFYING', 'REGISTRATION_PENDING']);

const todayPlus = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function BondSubmissionTracker({
  submissionId,
  onRegistered,
}: {
  submissionId: string;
  onRegistered?: () => void;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const [draftFields, setDraftFields] = useState({
    issuanceReference: 'CHENNAI-2026-01',
    issuerName: 'Chennai Municipal Corporation',
    faceValueMinor: '100000000',
    currency: 'INR',
    issueDate: todayPlus(0),
    maturityDate: todayPlus(365),
    description: 'Chennai water supply upgrade project — municipal bond issuance.',
  });

  const [pendingSince, setPendingSince] = useState<{ status: string; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const query = useQuery({
    queryKey: ['bond-submission', submissionId],
    queryFn: () => api.getBondSubmission(submissionId),
    refetchInterval: (q) => (POLL_STATUSES.has(q.state.data?.status ?? '') ? 2000 : false),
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
  if (query.isError || !query.data) return <ErrorState message="Could not load the bond submission." onRetry={() => query.refetch()} />;

  const sub = query.data;
  const label = STATUS_LABEL[sub.status] ?? sub.status;
  const tone = sub.status === 'REGISTERED' ? 'green' as const
    : sub.status.includes('REJECTED') || sub.status.includes('FAILED') ? 'red' as const
    : 'amber' as const;

  const handleSaveDraft = async () => {
    setBusy(true);
    setError('');
    try {
      const normalized = {
        ...draftFields,
        issuanceReference: draftFields.issuanceReference.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-'),
      };
      await api.editBondDraft(submissionId, sub.revision, normalized);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['bond-submission', submissionId] });
      qc.invalidateQueries({ queryKey: ['bond-submissions'] });
    } catch (e: any) {
      setError(e.message ?? 'Failed to update bond draft');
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
        issuanceReference: existing.issuanceReference || 'CHENNAI-2026-01',
        issuerName: user?.organization || existing.issuerName || 'Chennai Municipal Corporation',
        faceValueMinor: existing.faceValueMinor || '100000000',
        currency: 'INR',
        issueDate: existing.issueDate || todayPlus(0),
        maturityDate: existing.maturityDate || todayPlus(365),
        description: existing.description || 'Chennai water supply upgrade project — municipal bond issuance.',
      });
      setEditing(true);
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (code === 'VERIFY') {
        await api.verifyBondSubmission(submissionId, sub.revision);
      } else if (code === 'SIGN') {
        const ch = await api.challengeBondSubmission(submissionId, sub.revision);
        await api.attestBondSubmission(submissionId, ch.challengeId, ch.keyId, true);
      }
      qc.invalidateQueries({ queryKey: ['bond-submission', submissionId] });
      qc.invalidateQueries({ queryKey: ['bond-submissions'] });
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
                Offering PDF: <span className="font-medium text-slate-700">{sub.documents[0].fileName}</span>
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
              {a.code === 'VERIFY' ? 'Verify issuance claim'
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
              ? 'The Drunix ledger has not confirmed this bond registration yet. Verify that the Drunix orderer and worker are running.'
              : 'This is taking longer than usual. Make sure the backend worker (npm run worker) is running.'}
          </p>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
      </Card>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit Municipal Bond Draft">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Confirm or complete the extracted bond offering fields before verification.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Issuance Reference"
              value={draftFields.issuanceReference}
              onChange={(e) => setDraftFields({ ...draftFields, issuanceReference: e.target.value })}
            />
            <Input
              label="Currency"
              value={draftFields.currency}
              disabled
            />
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label className="text-[11.5px] font-medium text-slate-500 select-none">
                Municipal Issuer (Originator)
              </label>
              <div className="w-full rounded-xl border border-rule-strong bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                {draftFields.issuerName || <span className="text-slate-400">—</span>}
              </div>
            </div>
            <Input
              label="Issue Date (YYYY-MM-DD)"
              type="date"
              value={draftFields.issueDate}
              onChange={(e) => setDraftFields({ ...draftFields, issueDate: e.target.value })}
            />
            <Input
              label="Maturity Date (YYYY-MM-DD)"
              type="date"
              value={draftFields.maturityDate}
              onChange={(e) => setDraftFields({ ...draftFields, maturityDate: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Face Value (₹)"
                type="text"
                value={draftFields.faceValueMinor}
                onChange={(e) => setDraftFields({ ...draftFields, faceValueMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                e.g. 100000000 = ₹10,00,00,000
              </p>
            </div>
            <div className="sm:col-span-2">
              <Input
                label="Project / Issuance Description"
                value={draftFields.description}
                onChange={(e) => setDraftFields({ ...draftFields, description: e.target.value })}
              />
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
