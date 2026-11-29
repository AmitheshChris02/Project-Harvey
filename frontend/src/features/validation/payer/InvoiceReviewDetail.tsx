import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Card, ErrorState, Skeleton } from '../../../components/ui';
import { api } from '../../../services/api-client';
import { inr } from '../../../utils/format';

export default function InvoiceReviewDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [disputing, setDisputing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ['invoice-details', id],
    queryFn: () => api.invoiceDetails(id),
  });

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError || !query.data) return <ErrorState message="Invoice could not be loaded." onRetry={() => query.refetch()} />;

  const invoice = query.data;
  const fields = invoice.invoiceDetails as Record<string, any> | null;

  const acknowledge = async () => {
    setBusy(true);
    setError('');
    try {
      await api.payerDecision(id, 'ACKNOWLEDGED', invoice.ledgerVersion);
      qc.invalidateQueries({ queryKey: ['payer-review'] });
      navigate('/invoices/review');
    } catch (e: any) {
      setError(e.message ?? 'Acknowledgement failed. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const dispute = async () => {
    if (!reason.trim() || reason.length > 1000) {
      setError('Enter a dispute reason between 1 and 1,000 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.payerDecision(id, 'DISPUTED', invoice.ledgerVersion, 'DISPUTE_RAISED');
      qc.invalidateQueries({ queryKey: ['payer-review'] });
      navigate('/invoices/review');
    } catch (e: any) {
      setError(e.message ?? 'Dispute submission failed. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <h2 className="section-title">{id}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
          <div><dt className="text-slate-500">Supplier</dt><dd>{invoice.attestations[0]?.gateCode ?? invoice.assetId}</dd></div>
          {fields?.amountMinor && (
            <div><dt className="text-slate-500">Invoice value</dt><dd>{inr(Number(fields.amountMinor) / 100)}</dd></div>
          )}
          {fields?.dueDate && <div><dt className="text-slate-500">Due date</dt><dd>{fields.dueDate}</dd></div>}
          {fields?.invoiceNumber && <div><dt className="text-slate-500">Invoice number</dt><dd>{fields.invoiceNumber}</dd></div>}
          <div><dt className="text-slate-500">Ledger state</dt><dd>{invoice.ledgerState}</dd></div>
        </dl>
      </Card>

      {/* Allow acknowledgement when awaiting payer or in registered/submitted state */}
      {invoice.ledgerState.includes('PAYER') || invoice.ledgerState === 'REGISTERED' || !invoice.attestations?.some(a => a.gateCode === 'PAYER_ACKNOWLEDGEMENT') ? (
        <>
          <div className="flex flex-wrap gap-3">
            <Button onClick={acknowledge} disabled={busy}>Acknowledge invoice</Button>
            <Button variant="danger" onClick={() => setDisputing(!disputing)} disabled={busy}>Dispute invoice</Button>
          </div>
          {disputing && (
            <Card className="p-5">
              <label className="label" htmlFor="dispute-reason">Dispute reason</label>
              <textarea
                id="dispute-reason"
                className="mt-1 min-h-28 w-full rounded-md border border-slate-300 p-3 focus:outline-none focus:ring-2 focus:ring-teal-600"
                value={reason}
                maxLength={1000}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button className="mt-3" variant="danger" onClick={dispute} disabled={busy}>Submit dispute</Button>
            </Card>
          )}
        </>
      ) : (
        <div className="rounded-lg bg-teal-50 p-4 text-sm text-teal-800">
          This invoice has already been acknowledged by {invoice.counterpartyParticipantId ?? 'the obligor'}.
        </div>
      )}

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}
