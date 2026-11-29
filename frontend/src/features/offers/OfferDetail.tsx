import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Badge, Button, Card, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';

export default function OfferDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [quote, setQuote] = useState('');

  const data = useQuery({
    queryKey: ['financing-request', id],
    queryFn: () => api.listFinancingResponses(id),
  });

  const respData = data.data as any;
  const requestId = respData?.requestId ?? id;
  const status = respData?.status ?? 'OPEN';
  const items = respData?.items ?? [];
  const faceValueMinor = respData?.faceValueMinor;
  const assetId = respData?.assetId;
  const totalUnits = respData?.totalUnits;

  // Auto-fill quote with face value if available and not yet set
  useEffect(() => {
    if (faceValueMinor && !quote) {
      setQuote(faceValueMinor);
    }
  }, [faceValueMinor, quote]);

  if (data.isLoading) return <Skeleton lines={4} />;
  if (data.isError || !data.data) return <ErrorState message="Financing request was not found." onRetry={() => data.refetch()} />;

  const isSeller = user?.role === 'ORIGINATOR';

  const respond = async (decision: 'ACCEPTED' | 'DECLINED') => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const reqExpMs = respData?.expiresAt ? new Date(respData.expiresAt).getTime() : Date.now() + 86400000;
      const targetExp = Math.min(Date.now() + 3600_000, reqExpMs - 60_000);
      const expiresAt = new Date(Math.max(Date.now() + 30_000, targetExp)).toISOString().replace(/\.\d{3}Z$/, 'Z');
      const quoteVal = quote || faceValueMinor || '0';
      const quoteCurrency = respData?.currency ?? 'INR';
      await api.respondToFinancingRequest(requestId, decision === 'ACCEPTED'
        ? { decision, quoteTotalMinor: quoteVal, currency: quoteCurrency, expiresAt }
        : { decision });
      qc.invalidateQueries({ queryKey: ['financing-request', id] });
      qc.invalidateQueries({ queryKey: ['financing-requests'] });
      setSuccess(decision === 'ACCEPTED'
        ? 'Financing offer accepted! Purchase instruction committed on Drunix. Ownership will finalize upon settlement.'
        : 'Offer declined.');
    } catch (e: any) {
      setError(e.message ?? 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const select = async (responseId: string) => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.selectFinancingResponse(requestId, responseId);
      qc.invalidateQueries({ queryKey: ['financing-request', id] });
      qc.invalidateQueries({ queryKey: ['financing-requests'] });
      setSuccess('Winner selected! Delivery-vs-Payment settlement initiated. Ownership is being transferred on Drunix ledger.');
    } catch (e: any) {
      setError(e.message ?? 'Selection failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-title">Financing Request</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">Request ID: {requestId}</p>
            {assetId && (
              <p className="mt-1 text-sm font-semibold text-[#0F2A4A]">Asset: {assetId}</p>
            )}
          </div>
          <Badge tone={status === 'OPEN' ? 'blue' : status === 'SELECTED' ? 'green' : 'amber'}>
            {status}
          </Badge>
        </div>

        <dl className="mt-4 grid gap-4 sm:grid-cols-3 text-sm border-t border-slate-100 pt-3">
          {faceValueMinor && (
            <div>
              <dt className="text-slate-500">Total Position Value</dt>
              <dd className="font-semibold text-base text-[#0F2A4A]">{inr(Number(faceValueMinor) / 100)}</dd>
            </div>
          )}
          {totalUnits && (
            <div>
              <dt className="text-slate-500">Total Units</dt>
              <dd className="font-semibold">{totalUnits} units</dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500">Financing Scope</dt>
            <dd className="font-semibold">Direct Institutional</dd>
          </div>
        </dl>
      </Card>

      {/* Buyer (Citi / Bank) Action Card */}
      {!isSeller && status === 'OPEN' && (
        <Card className="p-6 border-teal-200">
          <h3 className="font-semibold text-base text-[#0F2A4A] mb-1">Accept &amp; Finance Asset</h3>
          <p className="text-xs text-slate-600 mb-4">
            Accepting this request signs the purchase instruction on the Drunix blockchain. Once confirmed, unit ownership will transfer to your institution on Drunix.
          </p>
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="label" htmlFor="quote-input">Purchase Amount (minor units / paise)</label>
              <input
                id="quote-input"
                type="number"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Amount in paise"
                className="mt-1 w-64 rounded-md border border-slate-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {quote && (
                <p className="mt-1 text-xs text-teal-700 font-medium">
                  = {inr(Number(quote) / 100)}
                </p>
              )}
            </div>
            <Button onClick={() => respond('ACCEPTED')} disabled={busy || !quote}>
              {busy ? 'Processing...' : 'Accept & Buy Full Position'}
            </Button>
            <Button variant="danger" onClick={() => respond('DECLINED')} disabled={busy}>
              Decline
            </Button>
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          {success && <p className="mt-3 text-sm text-green-700 font-medium">{success}</p>}
        </Card>
      )}

      {/* Responses list / Selection */}
      {items.length > 0 && (
        <Card className="p-6">
          <h3 className="font-semibold mb-3">Institutional Responses</h3>
          <div className="space-y-3">
            {items.map((r: any) => (
              <div key={r.responseId} className="flex items-center justify-between rounded-lg border p-4 text-sm">
                <div>
                  <p className="font-semibold text-[#0F2A4A]">{r.institutionId}</p>
                  <p className="text-slate-500 mt-0.5">
                    Decision: <strong>{r.decision}</strong>
                    {r.quoteTotalMinor ? ` · Quote: ${inr(Number(r.quoteTotalMinor) / 100)}` : ''}
                  </p>
                  {r.status && (
                    <Badge tone={r.status === 'SELECTED' ? 'green' : 'amber'} className="mt-1">
                      {r.status}
                    </Badge>
                  )}
                </div>
                {isSeller && r.allowedActions?.some((a: any) => a.code === 'SELECT') && (
                  <Button size="sm" onClick={() => select(r.responseId)} disabled={busy}>
                    Confirm Settlement &amp; Transfer
                  </Button>
                )}
              </div>
            ))}
          </div>
          {success && <p className="mt-3 text-sm text-green-700 font-medium">{success}</p>}
        </Card>
      )}
    </div>
  );
}
