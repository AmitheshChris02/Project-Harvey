import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { api, type Submission } from '../../services/api-client';
import AssetLifecycle from '../invoice/wizard/AssetLifecycle';

const STATE_INFO: Record<string, { label: string; nextStep: string; tone: 'green' | 'amber' | 'red' | 'blue' }> = {
  UPLOADED: { label: 'Uploaded', nextStep: 'Extracting bond offering terms', tone: 'amber' },
  EXTRACTING: { label: 'Extracting', nextStep: 'Worker extracting fields', tone: 'amber' },
  EXTRACTION_FAILED: { label: 'Extraction failed', nextStep: 'Click Edit draft to provide fields', tone: 'red' },
  REVIEW_REQUIRED: { label: 'Review required', nextStep: 'Click Edit draft then Verify', tone: 'amber' },
  READY_FOR_REVIEW: { label: 'Ready for review', nextStep: 'Click Verify to validate claim', tone: 'blue' },
  VERIFYING: { label: 'Verifying', nextStep: 'Validating issuance particulars', tone: 'amber' },
  AWAITING_SIGNATURE: { label: 'Verified', nextStep: 'Click Sign & Register on Drunix', tone: 'blue' },
  REGISTRATION_PENDING: { label: 'Minting on Drunix', nextStep: 'Submitting bond registration to ledger', tone: 'amber' },
  REGISTERED: { label: 'Registered on Drunix', nextStep: 'Awaiting Citi custodian verification & valuation', tone: 'green' },
  REGISTRATION_REJECTED: { label: 'Registration rejected', nextStep: 'Check issuance reference and dates', tone: 'red' },
};

const todayPlus = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function MyBondsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editingSub, setEditingSub] = useState<Submission | null>(null);
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);

  const [draftFields, setDraftFields] = useState({
    issuanceReference: 'CHENNAI-2026-01',
    issuerName: 'Chennai Municipal Corporation',
    faceValueMinor: '100000000',
    currency: 'INR',
    issueDate: todayPlus(0),
    maturityDate: todayPlus(365),
    description: 'Chennai water supply upgrade project — municipal bond issuance.',
  });

  const query = useQuery({ queryKey: ['bond-submissions'], queryFn: () => api.listBondSubmissions() });

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Your bonds could not be loaded." onRetry={() => query.refetch()} />;

  const items = query.data?.items ?? [];
  if (!items.length) {
    return (
      <EmptyState
        title="No bonds issued yet"
        body="Upload your first municipal bond offering PDF to get started."
        action={<Link to="/bonds/new" className="text-sm font-semibold text-teal-700">Upload bond PDF</Link>}
      />
    );
  }

  const openEditDraft = (sub: Submission) => {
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
    setEditingSub(sub);
    setActionError('');
  };

  const handleSaveDraft = async () => {
    if (!editingSub) return;
    setBusy(true);
    setActionError('');
    try {
      const normalized = {
        ...draftFields,
        issuanceReference: draftFields.issuanceReference.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-'),
      };
      await api.editBondDraft(editingSub.id, editingSub.revision, normalized);
      setEditingSub(null);
      qc.invalidateQueries({ queryKey: ['bond-submissions'] });
    } catch (e: any) {
      setActionError(e.message ?? 'Failed to update bond draft');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (sub: Submission) => {
    setBusy(true);
    setActionError('');
    try {
      await api.verifyBondSubmission(sub.id, sub.revision);
      qc.invalidateQueries({ queryKey: ['bond-submissions'] });
    } catch (e: any) {
      setActionError(e.message ?? 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSign = async (sub: Submission) => {
    setBusy(true);
    setActionError('');
    try {
      const ch = await api.challengeBondSubmission(sub.id, sub.revision);
      await api.attestBondSubmission(sub.id, ch.challengeId, ch.keyId, true);
      qc.invalidateQueries({ queryKey: ['bond-submissions'] });
    } catch (e: any) {
      setActionError(e.message ?? 'Signing failed');
    } finally {
      setBusy(false);
    }
  };

  const handleViewPdf = async (docId: string) => {
    setActionError('');
    try {
      await api.openDocument(docId);
    } catch (e: any) {
      setActionError(e.message ?? 'Could not open PDF');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Track, review, verify and register all your municipal bond offerings.</p>
        <Link
          to="/bonds/new"
          className="rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          + Upload new bond PDF
        </Link>
      </div>

      {actionError && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="p-4">Issuance / Submission</th>
              <th className="p-4">Asset ID</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((sub) => {
              const fields = (sub.draftFields as Record<string, string> | null) ?? null;
              const info = STATE_INFO[sub.status] ?? {
                label: sub.status.replaceAll('_', ' '),
                nextStep: 'Processing',
                tone: 'blue' as const,
              };
              const canEdit = sub.allowedActions?.some((a) => a.code === 'EDIT_DRAFT')
                || ['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'].includes(sub.status);
              const canVerify = sub.allowedActions?.some((a) => a.code === 'VERIFY')
                || sub.status === 'READY_FOR_REVIEW';
              const canSign = sub.allowedActions?.some((a) => a.code === 'SIGN')
                || sub.status === 'AWAITING_SIGNATURE';

              return (
                <React.Fragment key={sub.id}>
                  <tr className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="p-4">
                      <p className="font-semibold text-slate-800">
                        {fields?.issuanceReference || `${sub.id.slice(0, 8)}…`}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-400">{sub.id.slice(0, 8)}…</p>
                      {fields?.faceValueMinor && (
                        <p className="mt-1 text-xs text-slate-500">
                          Face value ₹{Number(fields.faceValueMinor).toLocaleString('en-IN')}
                          {fields.issueDate && fields.maturityDate ? ` · ${fields.issueDate} → ${fields.maturityDate}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="p-4">
                      {sub.assetId ? (
                        <Link className="font-semibold text-teal-700 hover:underline" to={`/marketplace/${sub.assetId}`}>
                          {sub.assetId}
                        </Link>
                      ) : (
                        <span className="text-slate-400">Minting pending</span>
                      )}
                    </td>
                    <td className="p-4">
                      <Badge tone={info.tone}>{info.label}</Badge>
                      <p className="mt-1 text-xs text-slate-500">{info.nextStep}</p>
                      {sub.assetId && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-3">
                          <Link
                            to={`/marketplace/${sub.assetId}`}
                            className="text-xs font-semibold text-teal-700 hover:underline"
                          >
                            Manage financing &amp; distribution →
                          </Link>
                          <button
                            type="button"
                            className="text-xs font-semibold text-slate-500 hover:underline"
                            onClick={() => setExpandedAssetId(expandedAssetId === sub.assetId ? null : sub.assetId)}
                          >
                            {expandedAssetId === sub.assetId ? 'Hide lifecycle' : 'View lifecycle'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {sub.documents?.[0] && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleViewPdf(sub.documents[0].id)}
                            disabled={busy}
                          >
                            View PDF
                          </Button>
                        )}
                        {canEdit && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openEditDraft(sub)}
                            disabled={busy}
                          >
                            Edit draft
                          </Button>
                        )}
                        {canVerify && (
                          <Button
                            size="sm"
                            onClick={() => handleVerify(sub)}
                            disabled={busy}
                          >
                            Verify
                          </Button>
                        )}
                        {canSign && (
                          <Button
                            size="sm"
                            onClick={() => handleSign(sub)}
                            disabled={busy}
                          >
                            Sign &amp; Register
                          </Button>
                        )}
                        {!sub.documents?.[0] && !canEdit && !canVerify && !canSign && (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                  {sub.assetId && expandedAssetId === sub.assetId && (
                    <tr className="border-t border-slate-100 bg-slate-50/50">
                      <td colSpan={4} className="p-4">
                        <AssetLifecycle assetId={sub.assetId} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Modal open={!!editingSub} onClose={() => setEditingSub(null)} title="Edit Municipal Bond Draft">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Update or complete bond offering fields before submitting for verification.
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
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setEditingSub(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={handleSaveDraft} loading={busy}>
              Save &amp; Continue
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
