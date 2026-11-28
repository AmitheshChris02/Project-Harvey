import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';

export default function PortfolioPage() {
  const { user } = useAuth();
  const holdings = useQuery({ queryKey: ['portfolio', user?.id], queryFn: () => api.portfolio(user!), enabled: !!user });
  const assets = useQuery({ queryKey: ['portfolio-assets'], queryFn: () => api.assets(), enabled: !!user });
  if (holdings.isLoading || assets.isLoading) return <Skeleton lines={6} />;
  if (holdings.isError || assets.isError) return <ErrorState message="Portfolio data could not be loaded." onRetry={() => { holdings.refetch(); assets.refetch(); }} />;
  const rows = holdings.data ?? [];
  const assetById = new Map((assets.data ?? []).map(asset => [asset.assetId, asset]));
  const totalValue = rows.reduce((sum, holding) => sum + holding.units * (assetById.get(holding.assetId)?.bond?.unitValue ?? 0), 0);
  if (!rows.length) return <EmptyState title="No investments yet" body="Explore available tokenized assets to start building your portfolio." action={<Link to="/marketplace" className="text-sm font-semibold text-teal-700">Explore Marketplace</Link>} />;
  return <div className="space-y-6"><div className="grid gap-4 sm:grid-cols-3"><Card className="p-5"><p className="caption">Portfolio value</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{inr(totalValue)}</p></Card><Card className="p-5"><p className="caption">Active holdings</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{rows.length}</p></Card><Card className="p-5"><p className="caption">Units held</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{rows.reduce((sum, row) => sum + row.units, 0)}</p></Card></div><Card className="overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-4">Asset</th><th className="p-4">Units</th><th className="p-4">Unit value</th><th className="p-4">Current value</th></tr></thead><tbody>{rows.map(row => { const asset = assetById.get(row.assetId); const price = asset?.bond?.unitValue ?? 0; return <tr className="border-t border-slate-100" key={`${row.assetId}-${row.holderId}`}><td className="p-4"><Link className="font-semibold text-teal-700" to={`/marketplace/${row.assetId}`}>{asset?.title ?? row.assetId}</Link></td><td className="p-4">{row.units}</td><td className="p-4">{inr(price)}</td><td className="p-4 font-semibold">{inr(row.units * price)}</td></tr>; })}</tbody></table></Card></div>;
}
