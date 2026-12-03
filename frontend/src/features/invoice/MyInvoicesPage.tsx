import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, OrgCombobox, Skeleton } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { api, type Submission } from '../../services/api-client';
import AssetLifecycle from './wizard/AssetLifecycle';

const STATE_INFO: Record<string, { label: string; nextStep: string; tone: 'green' | 'amber' | 'red' | 'blue' }> = {
  UPLOADED: { label: 'Uploaded', nextStep: 'Extracting invoice data', tone: 'amber' },
  EXTRACTING: { label: 'Extracting', nextStep: 'Worker extracting fields', tone: 'amber' },
  EXTRACTION_FAILED: { label: 'Extraction failed', nextStep: 'Click Edit draft to provide fields', tone: 'red' },
  REVIEW_REQUIRED: { label: 'Review required', nextStep: 'Click Edit draft then Verify', tone: 'amber' },
  READY_FOR_REVIEW: { label: 'Ready for review', nextStep: 'Click Verify to attest claim', tone: 'blue' },
  VERIFYING: { label: 'Verifying', nextStep: 'Validating claim against GST IRP', tone: 'amber' },
  AWAITING_SIGNATURE: { label: 'Verified', nextStep: 'Click Sign & Register on Drunix', tone: 'blue' },
  REGISTRATION_PENDING: { label: 'Minting on Drunix', nextStep: 'Submitting transaction to ledger', tone: 'amber' },
  REGISTERED: { label: 'Registered on Drunix', nextStep: 'Awaiting Obligor (Tata Motors) acknowledgement', tone: 'green' },
  AWAITING_PAYER_ACKNOWLEDGEMENT: { label: 'Awaiting Tata', nextStep: 'Tata Motors acknowledging under Invoices to Review', tone: 'amber' },
  AWAITING_CUSTODIAN_VERIFICATION: { label: 'Awaiting Citi Verification', nextStep: 'Citibank Ops verifying under Validation Queue', tone: 'amber' },
  AWAITING_VALUATION: { label: 'Awaiting Citi Valuation', nextStep: 'Citibank submitting financing valuation offer', tone: 'amber' },
  AWAITING_VALUATION_DECISION: { label: 'Valuation Received', nextStep: 'Action required: Review & accept Citi valuation offer', tone: 'blue' },
  VALUATION_ACCEPTED: { label: 'Valuation Accepted', nextStep: 'Action required: Choose distribution strategy (Marketplace / Citi / All)', tone: 'blue' },
  LISTED: { label: 'Offering Active', nextStep: 'Units available on marketplace — awaiting buyers', tone: 'green' },
  SETTLED: { label: 'Settled ✓', nextStep: 'All units funded — funds disbursed to SteelCo', tone: 'green' },
};

export default function MyInvoicesPage() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editingSub, setEditingSub] = useState<Submission | null>(null);
  // Which registered invoice's lifecycle timeline is expanded (persists only in page state,
  // since the goal here is just to make it reachable again from the persistent invoice list).
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);

  const [draftFields, setDraftFields] = useState({
    invoiceNumber: 'INV-2026-0143',
    supplierName: 'SteelCo Pvt Ltd',
    payerName: 'Tata Motors',
    invoiceDate: '2026-11-01',
    dueDate: '2026-12-01',
    amountMinor: '7250000', // ₹72,50,000 — amounts are stored and entered as whole rupees
    currency: 'INR',
  });

  const { user } = useAuth();

  const payerLookupQuery = useQuery({
    queryKey: ['payer-lookup'],
    queryFn: () => api.payerLookup(),
    staleTime: 5 * 60 * 1000,
  });
  const payerOrgs = payerLookupQuery.data?.organizations ?? [];

  const query = useQuery({
    queryKey: ['my-submissions'],
    queryFn: () => api.listSubmissions(),
  });

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError)
    return <ErrorState message="Your invoices could not be loaded." onRetry={() => query.refetch()} />;

  const items = query.data?.items ?? [];

  if (!items.length)
    return (
      <EmptyState
        title="No invoices yet"
        body="Upload your first invoice PDF to get started."
        action={
          <Link to="/invoices/new" className="text-sm font-semibold text-teal-700">
            Upload invoice
          </Link>
        }
      />
    );

  const openEditDraft = (sub: Submission) => {
    const existing = (sub.draftFields as any) || {};
    setDraftFields({
      invoiceNumber: existing.invoiceNumber || 'INV-2026-0143',
      supplierName: existing.supplierName || (user?.organization ?? ''),
      payerName: existing.payerName || 'Tata Motors Ltd',
      invoiceDate: existing.invoiceDate || '2026-11-01',
      dueDate: existing.dueDate || '2026-12-01',
      amountMinor: existing.amountMinor || '7250000',
      currency: 'INR',
    });
    setEditingSub(sub);
    setActionError('');
  };

  const handleSaveDraft = async () => {
    if (!editingSub) return;
    setBusy(true);
    setActionError('');
    try {
      await api.editDraft(editingSub.id, editingSub.revision, draftFields);
      setEditingSub(null);
      qc.invalidateQueries({ queryKey: ['my-submissions'] });
    } catch (e: any) {
      setActionError(e.message ?? 'Failed to update draft');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (sub: Submission) => {
    setBusy(true);
    setActionError('');
    try {
      await api.verifySubmission(sub.id, sub.revision);
      qc.invalidateQueries({ queryKey: ['my-submissions'] });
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
      const ch = await api.challengeSubmission(sub.id, undefined, sub.revision);
      await api.attestSubmission(sub.id, ch.challengeId, ch.keyId, true);
      qc.invalidateQueries({ queryKey: ['my-submissions'] });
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
        <p className="text-sm text-slate-500">Track, edit, verify and register all your uploaded invoices.</p>
        <Link
          to="/invoices/new"
          className="rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          + Upload new invoice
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
              <th className="p-4">Submission ID</th>
              <th className="p-4">Asset ID</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((sub) => {
              const info = STATE_INFO[sub.status] ?? {
                label: sub.status.replaceAll('_', ' '),
                nextStep: sub.status === 'REGISTERED' ? 'Waiting for Tata to acknowledge' : 'Processing',
                tone: 'blue' as const,
              };
              const canEdit = sub.allowedActions?.some((a) => a.code === 'EDIT_DRAFT') ||
                ['REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED'].includes(sub.status);
              const canVerify = sub.allowedActions?.some((a) => a.code === 'VERIFY') ||
                sub.status === 'READY_FOR_REVIEW';
              const canSign = sub.allowedActions?.some((a) => a.code === 'SIGN') ||
                sub.status === 'AWAITING_SIGNATURE';

              return (
                <React.Fragment key={sub.id}>
                <tr className="border-t border-slate-100 hover:bg-slate-50/50">
                  <td className="p-4 font-mono text-xs text-slate-700">{sub.id.slice(0, 8)}…</td>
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

      <Modal open={!!editingSub} onClose={() => setEditingSub(null)} title="Edit Invoice Draft">
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Update or complete invoice fields before submitting for verification.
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
