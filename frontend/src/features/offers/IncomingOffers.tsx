import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';

const ROUTE_LABEL: Record<string, string> = {
  PUBLIC: 'Public marketplace', DIRECT: 'Direct to a financial institution',
  ALL_INSTITUTIONS: 'All institutions', CUSTODIAN: 'Custodian (Citi)', ALL: 'Every channel',
};

function SellerRequests() {
  const data = useQuery({ queryKey: ['financing-requests', 'mine'], queryFn: () => api.myFinancingRequests() });

  if (data.isLoading) return <Skeleton lines={4} />;
  if (data.isError) return <ErrorState message="Your financing requests could not be loaded." onRetry={() => data.refetch()} />;

  const items = data.data?.items ?? [];
  if (!items.length) {
    return <EmptyState title="No financing requests yet" body="Once an invoice's valuation is accepted, choose a distribution route for it and it will show up here." />;
  }

  return (
    <div className="space-y-3">
      {items.map((r) => (
        <Card key={r.requestId} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#0F2A4A]">{r.assetId}</p>
              <p className="mt-1 text-sm text-slate-500">
                {ROUTE_LABEL[r.route] ?? r.route} · {inr(Number(r.asset.faceValueMinor))} · expires {new Date(r.expiresAt).toLocaleDateString('en-IN')}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Request {r.requestId.slice(0, 8)}… {r.listing && <>· Offering {r.listing.offeringId}</>}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge tone={r.listing?.status === 'OPEN' ? 'green' : r.status === 'LISTED' ? 'blue' : 'red'}>
                {r.listing?.status ?? r.status}
              </Badge>
              <Link to={`/marketplace/${r.assetId}`} className="text-xs font-semibold text-teal-700 hover:underline">
                View →
              </Link>
            </div>
          </div>
          {r.listing && (
            <p className="mt-2 text-xs text-slate-500">
              {r.listing.availableUnits} of {r.listing.listedUnits} units left
              {r.listing.unitPriceMinor && ` · ${inr(Number(r.listing.unitPriceMinor))}/unit`}
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}

function InstitutionInbox() {
  const { user } = useAuth();
  const isCiti = user?.role === 'CITI_BUYER' || user?.role === 'CITI_OPERATIONS';
  const scope = isCiti ? 'direct' : 'all-institutions';

  const data = useQuery({
    queryKey: ['financing-requests', scope],
    queryFn: () => api.listFinancingRequests(scope),
  });

  if (data.isLoading) return <Skeleton lines={4} />;
  if (data.isError) return <ErrorState message="Financing requests could not be loaded." onRetry={() => data.refetch()} />;

  const items = data.data?.items ?? [];
  if (!items.length) return <EmptyState title="No financing requests" body="Incoming financing requests will appear here." />;

  return (
    <div className="space-y-3">
      {items.map((r) => (
        <Card key={r.offeringId} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#0F2A4A]">{r.asset.assetId}</p>
              <p className="mt-1 text-sm text-slate-500">
                {ROUTE_LABEL[r.route] ?? r.route} · {inr(Number(r.asset.faceValueMinor))} · expires {new Date(r.expiresAt).toLocaleDateString('en-IN')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {r.availableUnits} of {r.listedUnits} units left
                {r.unitPriceMinor && ` · ${inr(Number(r.unitPriceMinor))}/unit`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={r.status === 'OPEN' && Number(r.availableUnits) > 0 ? 'green' : 'amber'}>
                {Number(r.availableUnits) === 0 ? 'SOLD OUT' : r.status}
              </Badge>
              {r.status === 'OPEN' && Number(r.availableUnits) > 0 && (
                <Link
                  to={`/marketplace/${r.asset.assetId}`}
                  className="rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Buy units
                </Link>
              )}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export default function IncomingOffers() {
  const { user } = useAuth();
  const isSeller = user?.role === 'ORIGINATOR' || user?.role === 'MUNICIPAL_ISSUER';
  const isInstitution = user && ['CITI_BUYER', 'CITI_OPERATIONS', 'BANK_FINANCIER'].includes(user.role);

  if (isSeller) return <SellerRequests />;
  if (isInstitution) return <InstitutionInbox />;
  return <EmptyState title="No direct offers" body="Incoming financing requests will appear here." />;
}
