import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui';
import { api } from '../../../services/api-client';
import { inr } from '../../../utils/format';

export default function InvoicesToReview() {
  const query = useQuery({
    queryKey: ['payer-review'],
    queryFn: () => api.payerInvoices(),
  });

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Invoices awaiting review could not be loaded." onRetry={() => query.refetch()} />;

  // Show invoices that are REGISTERED (just minted) OR explicitly awaiting Tata's ack.
  // Both states require Tata to click Acknowledge before the lifecycle can proceed.
  const invoices = (query.data?.items ?? []).filter(
    (a) =>
      a.ledgerState === 'AWAITING_PAYER_ACKNOWLEDGEMENT' ||
      a.ledgerState === 'REGISTERED',
  );

  if (!invoices.length) return <EmptyState title="No invoices to review" body="Invoices that require your acknowledgement appear here." />;

  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="p-4">Asset ID</th>
            <th className="p-4">Supplier</th>
            <th className="p-4">Amount</th>
            <th className="p-4">Status</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((asset) => (
            <tr key={asset.assetId} className="border-t border-slate-100">
              <td className="p-4">
                <Link className="font-semibold text-teal-700" to={`/invoices/review/${asset.assetId}`}>
                  {asset.assetId}
                </Link>
              </td>
              <td className="p-4">{asset.originatorParticipantId}</td>
              <td className="p-4">{inr(Number(asset.faceValueMinor) / 100)}</td>
              <td className="p-4">
                <Badge tone={asset.ledgerState === 'REGISTERED' ? 'blue' : 'amber'}>
                  {asset.ledgerState === 'REGISTERED' ? 'Registered — awaiting ack' : 'Pending acknowledgement'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
