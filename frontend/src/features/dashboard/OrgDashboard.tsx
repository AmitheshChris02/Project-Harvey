import { useQuery } from '@tanstack/react-query';
import { Card, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';

export default function OrgDashboard() {
  const { user } = useAuth();
  const tx = useQuery({ queryKey: ['transactions'], queryFn: api.transactions });

  if (tx.isLoading) return <Skeleton lines={6} />;
  if (tx.isError) return <ErrorState message="Organization activity could not be loaded." onRetry={() => tx.refetch()} />;

  const txs = tx.data ?? [];
  const completed = txs.filter((t) => t.workflowState === 'COMPLETED').length;
  const pending = txs.filter((t) => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(t.workflowState)).length;

  const counters: [string, number][] = [
    ['Total transactions', txs.length],
    ['Completed', completed],
    ['In progress', pending],
    ['Rejected', txs.filter((t) => t.workflowState === 'REJECTED').length],
  ];

  return (
    <>
      <div className="rounded-lg bg-teal-50 p-4 text-sm text-teal-900">
        <strong>{user?.organization}</strong> · Ledger participant on the Harvey channel.
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {counters.map(([label, value]) => (
          <Card key={label} className="p-5">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-[#0F2A4A]">{value}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
