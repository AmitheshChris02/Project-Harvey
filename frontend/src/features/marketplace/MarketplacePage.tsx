import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Input, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { inr } from '../../utils/format';

export default function MarketplacePage() {
  const [searchParams] = useSearchParams();
  // Seeds the filter from the header's global search (?q=) — only on first load, so the user
  // can still clear or change it here without the URL param fighting their typing.
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');

  const data = useQuery({
    queryKey: ['marketplace-listings'],
    queryFn: () => api.listings(),
  });

  const rows = useMemo(() => {
    const items = data.data?.items ?? [];
    return items.filter((l) => {
      const text = `${l.assetId} ${l.assetType} ${l.sellerParticipantId}`.toLowerCase();
      const face = Number(l.faceValueMinor);
      return (
        (query.length < 2 || text.includes(query.toLowerCase())) &&
        (!min || face >= Number(min)) &&
        (!max || face <= Number(max))
      );
    });
  }, [data.data, query, min, max]);

  if (data.isLoading) return <Skeleton lines={6} />;
  if (data.isError) return <ErrorState message="Marketplace listings could not be loaded." onRetry={() => data.refetch()} />;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input aria-label="Search listings" placeholder="Search listings" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Input aria-label="Minimum price" type="number" placeholder="Min value (₹)" value={min} onChange={(e) => setMin(e.target.value)} />
        <Input aria-label="Maximum price" type="number" placeholder="Max value (₹)" value={max} onChange={(e) => setMax(e.target.value)} />
      </div>
      {rows.length ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {rows.map((l) => (
            <Link key={l.offeringId} to={`/marketplace/${l.assetId}`}>
              <Card className="h-full p-5 hover:ring-1 hover:ring-teal-500">
                <p className="font-semibold text-[#0F2A4A]">{l.assetId}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {l.assetType} · {l.sellerParticipantId}
                </p>
                <div className="mt-4 flex justify-between">
                  <strong>{inr(Number(l.faceValueMinor))}</strong>
                  <span className="text-xs text-teal-700">
                    {l.availableUnits} / {l.listedUnits} units @ {l.unitPriceMinor ? inr(Number(l.unitPriceMinor)) : '—'}
                  </span>
                </div>
                {l.unitPriceMinor && Number(l.totalUnits) > 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    Per unit: pay {inr(Number(l.unitPriceMinor))} → receive {inr(Number(l.faceValueMinor) / Number(l.totalUnits))} at maturity
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-400">Closes {new Date(l.closesAt).toLocaleDateString('en-IN')}</p>
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState title="No listings match" body="Adjust or clear the active marketplace filters." />
      )}
    </>
  );
}
