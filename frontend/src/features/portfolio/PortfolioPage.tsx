import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { inr } from '../../utils/format';

export default function PortfolioPage() {
  const holdings = useQuery({ queryKey: ['my-holdings'], queryFn: () => api.myHoldings() });

  if (holdings.isLoading) return <Skeleton lines={6} />;
  if (holdings.isError) return <ErrorState message="Portfolio data could not be loaded." onRetry={() => holdings.refetch()} />;

  const rows = holdings.data?.items ?? [];

  if (!rows.length) return (
    <EmptyState
      title="No investments yet"
      body="Explore available tokenized assets to start building your portfolio."
      action={<Link to="/marketplace" className="text-sm font-semibold text-teal-700">Explore Marketplace</Link>}
    />
  );

  const totalUnits = rows.reduce((sum, h) => sum + Number(h.ownedUnits), 0);
  const totalReceivable = rows.reduce((sum, h) => sum + (h.maturityPayoutMinor ? Number(h.maturityPayoutMinor) : 0) + (h.totalCouponMinor ? Number(h.totalCouponMinor) : 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-5"><p className="caption">Active holdings</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{rows.length}</p></Card>
        <Card className="p-5"><p className="caption">Total units held</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{totalUnits}</p></Card>
        <Card className="p-5"><p className="caption">Assets</p><p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{new Set(rows.map((h) => h.assetId)).size}</p></Card>
        <Card className="p-5"><p className="caption">Principal + coupon, at maturity</p><p className="mt-1 text-2xl font-bold text-teal-700">{inr(totalReceivable)}</p></Card>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="p-4">Asset</th>
              <th className="p-4">Type</th>
              <th className="p-4">Owned units</th>
              <th className="p-4">Free units</th>
              <th className="p-4">State</th>
              <th className="p-4">Maturity</th>
              <th className="p-4">Coupon (total)</th>
              <th className="p-4">Receivable at maturity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => (
              <tr className="border-t border-slate-100" key={h.assetId}>
                <td className="p-4">
                  <Link className="font-semibold text-teal-700" to={`/marketplace/${h.assetId}`}>{h.assetId}</Link>
                </td>
                <td className="p-4">{h.assetType}</td>
                <td className="p-4">{h.ownedUnits}</td>
                <td className="p-4">{h.freeUnits}</td>
                <td className="p-4">{h.assetState}</td>
                <td className="p-4">{h.maturityDate}</td>
                <td className="p-4">{h.totalCouponMinor && Number(h.totalCouponMinor) > 0 ? inr(Number(h.totalCouponMinor)) : '—'}</td>
                <td className="p-4 font-semibold">{h.maturityPayoutMinor ? inr(Number(h.maturityPayoutMinor)) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
