import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Input, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { inr } from '../../utils/format';

export default function MarketplacePage() {
  const [query, setQuery] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const data = useQuery({ queryKey: ['marketplace'], queryFn: () => api.assets() });
  const rows = useMemo(() => (data.data ?? []).filter((asset) => {
    const text = `${asset.title} ${asset.invoice?.invoiceNumber ?? ''} ${asset.obligor.name}`.toLowerCase();
    return (query.length < 2 || text.includes(query.toLowerCase())) && (!min || asset.faceValue >= Number(min)) && (!max || asset.faceValue <= Number(max));
  }), [data.data, query, min, max]);
  if (data.isLoading) return <Skeleton lines={6} />;
  if (data.isError) return <ErrorState message="Marketplace listings could not be loaded." onRetry={() => data.refetch()} />;
  return <><div className="grid gap-3 sm:grid-cols-3"><Input aria-label="Search listings" placeholder="Search listings" value={query} onChange={(event) => setQuery(event.target.value)} /><Input aria-label="Minimum price" type="number" placeholder="Min value" value={min} onChange={(event) => setMin(event.target.value)} /><Input aria-label="Maximum price" type="number" placeholder="Max value" value={max} onChange={(event) => setMax(event.target.value)} /></div>{rows.length ? <div className="mt-5 grid gap-3 md:grid-cols-2">{rows.map((asset) => <Link key={asset.assetId} to={`/marketplace/${asset.assetId}`}><Card className="h-full p-5 hover:ring-1 hover:ring-teal-500"><p className="font-semibold text-[#0F2A4A]">{asset.title}</p><p className="mt-1 text-xs text-slate-500">{asset.invoice?.invoiceNumber ?? asset.bond?.projectReference ?? 'Tokenized asset'} · {asset.obligor.name}</p><div className="mt-4 flex justify-between"><strong>{inr(asset.faceValue)}</strong><span className="text-xs text-teal-700">{asset.verificationStatus}</span></div></Card></Link>)}</div> : <EmptyState title="No listings match" body="Adjust or clear the active marketplace filters." />}</>;
}
