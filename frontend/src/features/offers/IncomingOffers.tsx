import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';

export default function IncomingOffers() {
  const { user } = useAuth();

  // CITI_BUYER and CITI_OPERATIONS see direct requests, BANK_FINANCIER sees all-institutions
  const isCiti = user?.role === 'CITI_BUYER' || user?.role === 'CITI_OPERATIONS';
  const scope = isCiti ? 'direct' : 'all-institutions';

  const data = useQuery({
    queryKey: ['financing-requests', scope],
    queryFn: () => api.listFinancingRequests(scope),
    enabled: !!user && ['CITI_BUYER', 'CITI_OPERATIONS', 'BANK_FINANCIER'].includes(user.role),
  });

  if (!user || !['CITI_BUYER', 'CITI_OPERATIONS', 'BANK_FINANCIER'].includes(user.role)) {
    return <EmptyState title="No direct offers" body="Incoming financing requests will appear here." />;
  }
  if (data.isLoading) return <Skeleton lines={4} />;
  if (data.isError) return <ErrorState message="Financing requests could not be loaded." onRetry={() => data.refetch()} />;

  const items = (data.data as any)?.items ?? [];
  if (!items.length) return <EmptyState title="No financing requests" body="Incoming financing requests will appear here." />;

  return (
    <div className="space-y-3">
      {items.map((r: any) => (
        <Card key={r.requestId} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#0F2A4A]">{r.assetId}</p>
              <p className="mt-1 text-sm text-slate-500">
                {r.route} · {r.totalUnits} units · expires {new Date(r.expiresAt).toLocaleDateString('en-IN')}
              </p>
              {r.asset && (
                <p className="mt-1 text-sm font-semibold">{inr(Number(r.asset.faceValueMinor) / 100)}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={r.status === 'OPEN' ? 'green' : r.status === 'EXPIRED' ? 'red' : 'amber'}>{r.status}</Badge>
              {r.allowedActions?.some((a: any) => a.code === 'RESPOND') && (
                <Link
                  to={`/offers/${r.requestId}`}
                  className="rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Respond
                </Link>
              )}
            </div>
          </div>
          {r.responseState && (
            <p className="mt-2 text-xs text-slate-500">
              Your response: <strong>{r.responseState.decision}</strong>
              {r.responseState.quoteTotalMinor && ` · ${inr(Number(r.responseState.quoteTotalMinor) / 100)}`}
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}
