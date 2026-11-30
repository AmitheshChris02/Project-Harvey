import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';

const STATE_INFO: Record<string, { label: string; tone: 'green' | 'amber' | 'red' | 'blue' }> = {
  REGISTRATION_PENDING: { label: 'Registering on Drunix', tone: 'amber' },
  REGISTERED: { label: 'Registered on Drunix', tone: 'green' },
  REGISTRATION_REJECTED: { label: 'Registration rejected', tone: 'red' },
};

export default function MyBondsPage() {
  const query = useQuery({ queryKey: ['bond-submissions'], queryFn: () => api.listBondSubmissions() });

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Your bonds could not be loaded." onRetry={() => query.refetch()} />;

  const items = query.data?.items ?? [];
  if (!items.length) {
    return (
      <EmptyState
        title="No bonds issued yet"
        body="Issue your first municipal bond to get started."
        action={<Link to="/bonds/new" className="text-sm font-semibold text-teal-700">Issue a bond</Link>}
      />
    );
  }

  return (
    <div className="space-y-3">
      {items.map((sub) => {
        const info = STATE_INFO[sub.status] ?? { label: sub.status.replaceAll('_', ' '), tone: 'blue' as const };
        return (
          <Card key={sub.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-semibold">{sub.draftFields?.issuanceReference ?? sub.id}</p>
                <p className="mt-1 text-xs font-mono text-slate-400">{sub.assetId ?? sub.id}</p>
                {sub.draftFields && (
                  <p className="mt-1 text-sm text-slate-500">
                    Face value ₹{Number(sub.draftFields.faceValueMinor).toLocaleString('en-IN')} ·
                    {' '}{sub.draftFields.issueDate} → {sub.draftFields.maturityDate}
                  </p>
                )}
                {sub.reviewIssues?.length > 0 && (
                  <ul className="mt-1 text-xs text-red-600 list-disc list-inside">
                    {sub.reviewIssues.map((issue, i) => <li key={i}>{issue}</li>)}
                  </ul>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge tone={info.tone}>{info.label}</Badge>
                {sub.assetId && (
                  <Link to={`/marketplace/${sub.assetId}`} className="text-xs font-medium text-teal-700 underline">
                    Manage financing &amp; distribution →
                  </Link>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
