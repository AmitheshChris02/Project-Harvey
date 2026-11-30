import { useQuery } from '@tanstack/react-query';
import { Badge, Card, Skeleton } from '../../../components/ui';
import { api } from '../../../services/api-client';
import AssetLifecycle from '../../invoice/wizard/AssetLifecycle';

const STATUS_LABEL: Record<string, string> = {
  REGISTRATION_PENDING: 'Registering on Drunix ledger…',
  REGISTERED: 'Registered on Drunix ✓',
  REGISTRATION_REJECTED: 'Registration rejected by ledger',
};
const POLL_STATUSES = new Set(['REGISTRATION_PENDING']);

export default function BondSubmissionTracker({ submissionId, assetId }: { submissionId: string; assetId: string }) {
  const query = useQuery({
    queryKey: ['bond-submission', submissionId],
    queryFn: () => api.getBondSubmission(submissionId),
    refetchInterval: (q) => (POLL_STATUSES.has(q.state.data?.status ?? '') ? 2000 : false),
  });

  if (query.isLoading) return <Skeleton lines={4} />;
  if (query.isError || !query.data) return <Card className="p-6 text-sm text-red-600">Could not load the bond submission.</Card>;

  const sub = query.data;
  const label = STATUS_LABEL[sub.status] ?? sub.status;
  const tone = sub.status === 'REGISTERED' ? 'green' as const : sub.status.includes('REJECTED') ? 'red' as const : 'amber' as const;

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 font-mono">{submissionId}</p>
            <p className="mt-1 text-sm font-semibold">{label}</p>
          </div>
          <Badge tone={tone}>{sub.status.replaceAll('_', ' ')}</Badge>
        </div>
        {POLL_STATUSES.has(sub.status) && (
          <p className="text-xs text-slate-400">Processing… auto-refreshing</p>
        )}
        {sub.status === 'REGISTRATION_REJECTED' && (
          <p className="text-sm text-red-600">
            The Drunix ledger rejected this registration. Check the issuance reference and dates, and try again.
          </p>
        )}
        <p className="text-sm text-green-700">Asset ID: <strong>{assetId}</strong></p>
      </Card>

      {sub.status === 'REGISTERED' && <AssetLifecycle assetId={assetId} />}
    </div>
  );
}
