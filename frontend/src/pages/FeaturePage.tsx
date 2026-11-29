import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bell, FileText, Wallet } from 'lucide-react';
import { Card, EmptyState, ErrorState, Skeleton, Badge } from '../components/ui';
import { PageWrapper } from '../components/layout/Shell';
import { api } from '../services/api-client';
import { useAuth } from '../contexts/AuthContext';
import { inr, dateIN } from '../utils/format';

type Kind = 'transactions' | 'notifications' | 'profile';

export default function FeaturePage({ title, kind, publicPage = false }: { title: string; kind?: Kind; publicPage?: boolean }) {
  const { user } = useAuth();
  const [_query, _setQuery] = useState('');

  const endpoint =
    kind === 'transactions' ? api.transactions :
    kind === 'notifications' ? api.notifications :
    undefined;

  const data = useQuery<any[]>({
    queryKey: [kind, user?.id],
    queryFn: endpoint as () => Promise<any[]>,
    enabled: Boolean(endpoint && user),
  });

  if (publicPage) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md text-center">
          <h1 className="text-xl font-bold text-[#0F2A4A]">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">Password reset is available through your organization administrator.</p>
          <Link className="mt-5 inline-block text-sm text-teal-700" to="/login">Back to sign in</Link>
        </Card>
      </main>
    );
  }

  if (kind === 'profile') {
    return (
      <PageWrapper>
        <h1 className="page-title">{title}</h1>
        <Card className="mt-6 p-6">
          <h2 className="font-semibold">{user?.organization}</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
            <div><dt className="text-slate-500">Name</dt><dd>{user?.name}</dd></div>
            <div><dt className="text-slate-500">Role</dt><dd>{user?.role.replaceAll('_', ' ')}</dd></div>
            <div>
              <dt className="text-slate-500">KYC status</dt>
              <dd>
                <Badge tone={(user as any)?.eligibility?.status === 'VERIFIED' ? 'green' : 'amber'}>
                  {(user as any)?.eligibility?.status ?? 'PENDING'}
                </Badge>
              </dd>
            </div>
          </dl>
        </Card>
      </PageWrapper>
    );
  }

  const rows = (data.data ?? []) as any[];
  const filtered = useMemo(() => rows, [rows]);

  return (
    <PageWrapper>
      <div className="flex flex-wrap gap-4 items-end justify-between">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">Live workspace data and actions for your current role.</p>
        </div>
      </div>
      {data.isLoading ? (
        <div className="mt-6"><Skeleton lines={5} /></div>
      ) : data.isError ? (
        <div className="mt-6"><ErrorState message="We could not load this section." onRetry={() => data.refetch()} /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<FileText />} title={`No ${title.toLowerCase()} found`} body="There is nothing to display yet." />
      ) : (
        <div className="mt-6 grid gap-3">
          {filtered.map((row: any, i: number) => (
            <Card key={row.id ?? row.assetId ?? i} className="p-4">
              <div className="flex gap-4 items-start">
                <div className="rounded-lg bg-slate-100 p-2">
                  {kind === 'notifications' ? <Bell size={18} /> : kind === 'profile' ? <Wallet size={18} /> : <FileText size={18} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-[#0F2A4A]">
                    {row.title ?? row.reference ?? row.assetId ?? row.name}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {row.body ?? row.status ?? row.workflowState ?? 'Available in this workspace'}
                  </div>
                </div>
                {typeof row.amount === 'number' && <strong className="text-sm">{inr(row.amount)}</strong>}
                {row.createdAt && <span className="text-xs text-slate-500">{dateIN(row.createdAt)}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </PageWrapper>
  );
}
