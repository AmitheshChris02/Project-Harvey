import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';

export default function IndividualDashboard() {
  const { user } = useAuth();
  const holdings = useQuery({ queryKey: ['my-holdings'], queryFn: () => api.myHoldings(), enabled: !!user });
  const transactions = useQuery({ queryKey: ['transactions'], queryFn: api.transactions });

  if (holdings.isLoading && transactions.isLoading) return <Skeleton lines={6} />;

  const rows = holdings.data?.items ?? [];
  const txs = transactions.data ?? [];
  const totalUnits = rows.reduce((n, h) => n + Number(h.ownedUnits), 0);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {([['Active investments', rows.length], ['Units held', totalUnits], ['Transactions', txs.length]] as [string, number][]).map(([label, value]) => (
          <Card className="p-5" key={label}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{value}</p>
          </Card>
        ))}
      </div>

      <h2 className="section-title mt-8">Recent activity</h2>
      {txs.length ? (
        <div className="mt-3 space-y-2">
          {txs.slice(0, 5).map((t) => (
            <Card className="p-4 flex justify-between" key={t.id}>
              <span>{t.reference}</span>
              <span className="text-sm text-slate-500">{t.type.replaceAll('_', ' ')}</span>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No investments yet"
          body="Explore available tokenized assets to start building your portfolio."
          action={<Link to="/marketplace" className="text-sm text-teal-700 font-semibold">Explore Marketplace</Link>}
        />
      )}
    </>
  );
}
