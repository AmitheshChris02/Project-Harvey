import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Input, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { dateIN, inr } from '../../utils/format';

type Listing = NonNullable<Awaited<ReturnType<typeof api.listings>>['items']>[number];

const titleCase = (s: string) => s.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function ListingCard({ listing: l }: { listing: Listing }) {
  const isBond = l.assetType === 'BOND';
  const price = l.unitPriceMinor ? Number(l.unitPriceMinor) : null;
  const totalUnits = Number(l.totalUnits);
  const payout = totalUnits > 0 ? Number(l.faceValueMinor) / totalUnits : null;
  const available = Number(l.availableUnits);
  const listed = Number(l.listedUnits);
  const soldPct = listed > 0 ? Math.round(((listed - available) / listed) * 100) : 0;
  const gainPct = price && payout ? ((payout - price) / price) * 100 : null;

  // An invoice's whole return is its discount; a bond sold at par earns via coupons instead.
  let returnLabel = '—';
  if (gainPct !== null && gainPct > 0.05) returnLabel = `+${gainPct.toFixed(1)}%`;
  else if (gainPct !== null) returnLabel = isBond ? 'Par + coupons' : 'At par';

  return (
    <Card className="h-full p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            {titleCase(l.sellerParticipantId)} · {isBond ? 'Municipal bond' : 'Trade invoice'}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500" title={l.assetId}>
            {l.assetId}
          </p>
        </div>
        <span className={`listing-type ${isBond ? 'bond' : 'invoice'}`}>{isBond ? 'Bond' : 'Invoice'}</span>
      </div>

      <dl className="listing-stats">
        <div>
          <dt>Price per unit</dt>
          <dd>{price !== null ? inr(price) : '—'}</dd>
        </div>
        <div>
          <dt>Pays at maturity</dt>
          <dd>{payout !== null ? inr(payout) : '—'}</dd>
        </div>
        <div>
          <dt>Return</dt>
          <dd className={gainPct !== null && gainPct > 0.05 ? 'gain' : undefined}>{returnLabel}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-slate-600">
            <b className="text-ink">{available}</b> of {listed} units available
          </span>
          <span className="text-slate-400">{soldPct}% sold</span>
        </div>
        <div className="listing-bar" aria-hidden="true">
          <i style={{ width: `${soldPct}%` }} />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>
          Face value <b className="font-semibold text-ink">{inr(Number(l.faceValueMinor))}</b>
        </span>
        <span>Closes {dateIN(l.closesAt)}</span>
      </div>
    </Card>
  );
}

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
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {rows.map((l) => (
            <Link key={l.offeringId} to={`/marketplace/${l.assetId}`} className="block">
              <ListingCard listing={l} />
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState title="No listings match" body="Adjust or clear the active marketplace filters." />
      )}
    </>
  );
}
