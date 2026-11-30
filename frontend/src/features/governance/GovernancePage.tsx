import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { dateIN } from '../../utils/format';

type Tab = 'overview' | 'organizations' | 'transactions' | 'audit' | 'compliance';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Network overview' },
  { id: 'organizations', label: 'Organizations' },
  { id: 'transactions', label: 'Ledger transactions' },
  { id: 'audit', label: 'Audit log' },
  { id: 'compliance', label: 'Compliance exceptions' },
];

function StatCard({ label, value, tone }: { label: string; value: number | string; tone?: 'amber' | 'red' | 'green' }) {
  const color = tone === 'amber' ? 'text-amber-700' : tone === 'red' ? 'text-red-700' : tone === 'green' ? 'text-green-700' : 'text-[#0F2A4A]';
  return (
    <Card className="p-5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
    </Card>
  );
}

function statusTone(s?: string | null): 'ok' | 'bad' | 'warn' | undefined {
  if (!s) return undefined;
  if (['VALID', 'COMPLETED', 'PASSED', 'ACCEPTED', 'ACCEPTED'].includes(s)) return 'ok';
  if (['REJECTED', 'FAILED', 'DISPUTED', 'CANCELLED'].some((t) => s.includes(t))) return 'bad';
  return 'warn';
}
const toneBadge: Record<'ok' | 'bad' | 'warn', 'green' | 'red' | 'amber'> = { ok: 'green', bad: 'red', warn: 'amber' };

function OverviewTab() {
  const q = useQuery({ queryKey: ['gov-network'], queryFn: () => api.governanceNetwork() });
  if (q.isLoading) return <Skeleton lines={6} />;
  if (q.isError || !q.data) return <ErrorState message="Network overview could not be loaded." onRetry={() => q.refetch()} />;
  const d = q.data;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Admitted participants" value={`${d.participants.admitted} / ${d.participants.total}`} />
        <StatCard label="Financial institutions" value={d.participants.financialInstitutions} />
        <StatCard label="Channel" value={d.channelId} />
      </div>
      <Card className="p-5">
        <h3 className="text-sm font-semibold mb-3">Assets by type</h3>
        {Object.keys(d.assetsByType).length ? (
          <div className="flex flex-wrap gap-3">
            {Object.entries(d.assetsByType).map(([type, count]) => (
              <div key={type} className="rounded-lg bg-slate-50 px-4 py-2 text-sm">
                <span className="font-semibold">{count}</span> <span className="text-slate-500">{type}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">No assets registered yet.</p>}
      </Card>
      <Card className="p-5">
        <h3 className="text-sm font-semibold mb-3">Ledger transactions by commit status</h3>
        {Object.keys(d.transactionsByStatus).length ? (
          <div className="flex flex-wrap gap-3">
            {Object.entries(d.transactionsByStatus).map(([status, count]) => (
              <Badge key={status} tone={toneBadge[statusTone(status) ?? 'warn']}>{count} {status}</Badge>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">No ledger transactions yet.</p>}
      </Card>
    </div>
  );
}

function OrganizationsTab() {
  const q = useQuery({ queryKey: ['gov-orgs'], queryFn: () => api.governanceOrganizations() });
  if (q.isLoading) return <Skeleton lines={6} />;
  if (q.isError || !q.data) return <ErrorState message="Organizations could not be loaded." onRetry={() => q.refetch()} />;
  if (!q.data.length) return <EmptyState title="No organizations" body="Organizations will appear here once onboarded." />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {q.data.map((o) => (
        <Card key={o.organizationId} className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-[#0F2A4A]">{o.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">{o.mspId} · {o.userCount} user{o.userCount === 1 ? '' : 's'}</p>
            </div>
          </div>
          {o.participants.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {o.participants.map((p) => (
                <li key={p.participantId} className="flex items-center justify-between text-sm">
                  <span className="font-mono text-xs">{p.participantId}</span>
                  <div className="flex items-center gap-2">
                    {p.financialInstitution && <Badge tone="blue">Financial institution</Badge>}
                    <Badge tone={p.admitted ? 'green' : 'amber'}>{p.admitted ? 'Admitted' : 'Pending'}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}

function TransactionsTab() {
  const q = useQuery({ queryKey: ['gov-tx'], queryFn: () => api.governanceTransactions() });
  if (q.isLoading) return <Skeleton lines={6} />;
  if (q.isError || !q.data) return <ErrorState message="Ledger transactions could not be loaded." onRetry={() => q.refetch()} />;
  if (!q.data.length) return <EmptyState title="No ledger transactions" body="Transaction attempts will appear here as the network is used." />;
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr><th className="p-3">Function</th><th className="p-3">Asset</th><th className="p-3">Submitted by</th><th className="p-3">Status</th><th className="p-3">When</th></tr>
        </thead>
        <tbody>
          {q.data.map((t) => (
            <tr key={`${t.businessTransactionId}`} className="border-t border-slate-100">
              <td className="p-3 font-mono text-xs">{t.transactionFunction}</td>
              <td className="p-3 font-mono text-xs text-slate-500">{t.assetId}</td>
              <td className="p-3">{t.submittingOrg}</td>
              <td className="p-3"><Badge tone={toneBadge[statusTone(t.commitStatus ?? t.submissionStatus) ?? 'warn']}>{t.commitStatus ?? t.submissionStatus}</Badge></td>
              <td className="p-3 text-xs text-slate-500">{t.submittedAt ? dateIN(t.submittedAt) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function AuditTab() {
  const q = useQuery({ queryKey: ['gov-audit'], queryFn: () => api.governanceAudit() });
  if (q.isLoading) return <Skeleton lines={6} />;
  if (q.isError || !q.data) return <ErrorState message="Audit log could not be loaded." onRetry={() => q.refetch()} />;
  if (!q.data.length) return <EmptyState title="No audit events" body="Actions taken across the network will be logged here." />;
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr><th className="p-3">Action</th><th className="p-3">Actor</th><th className="p-3">Resource</th><th className="p-3">Outcome</th><th className="p-3">When</th></tr>
        </thead>
        <tbody>
          {q.data.map((e) => (
            <tr key={e.id} className="border-t border-slate-100">
              <td className="p-3">{e.action.replaceAll('_', ' ')}</td>
              <td className="p-3 font-mono text-xs">{e.actor}</td>
              <td className="p-3 text-xs text-slate-500">{e.resourceType} · {e.resourceId.slice(0, 8)}…</td>
              <td className="p-3"><Badge tone={toneBadge[statusTone(e.outcome) ?? 'warn']}>{e.outcome}</Badge></td>
              <td className="p-3 text-xs text-slate-500">{dateIN(e.at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ComplianceTab() {
  const q = useQuery({ queryKey: ['gov-compliance'], queryFn: () => api.governanceCompliance() });
  if (q.isLoading) return <Skeleton lines={6} />;
  if (q.isError || !q.data) return <ErrorState message="Compliance exceptions could not be loaded." onRetry={() => q.refetch()} />;
  const d = q.data;
  if (d.exceptionCount === 0) return <EmptyState title="No exceptions" body="Rejected assets, failed settlements, stuck transactions, and unadmitted participants will appear here." />;
  return (
    <div className="space-y-5">
      {d.rejectedAssets.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Rejected or disputed assets <Badge tone="red">{d.rejectedAssets.length}</Badge></h3>
          <ul className="space-y-2">
            {d.rejectedAssets.map((a) => (
              <li key={a.assetId} className="flex items-center justify-between text-sm">
                <span className="font-mono text-xs">{a.assetId}</span>
                <span className="text-xs text-slate-500">{a.originatorParticipantId}</span>
                <Badge tone="red">{a.ledgerState.replaceAll('_', ' ')}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {d.failedSettlements.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Failed settlements <Badge tone="red">{d.failedSettlements.length}</Badge></h3>
          <ul className="space-y-2">
            {d.failedSettlements.map((s) => (
              <li key={s.id} className="flex items-center justify-between text-sm">
                <span className="font-mono text-xs">{s.id.slice(0, 8)}…</span>
                <span className="text-xs text-slate-500">{s.failureCode ?? s.state}</span>
                <span className="text-xs text-slate-400">{dateIN(s.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {d.staleTransactions.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Transactions stuck in flight <Badge tone="amber">{d.staleTransactions.length}</Badge></h3>
          <ul className="space-y-2">
            {d.staleTransactions.map((t) => (
              <li key={t.businessTransactionId} className="flex items-center justify-between text-sm">
                <span className="font-mono text-xs">{t.transactionFunction}</span>
                <span className="text-xs text-slate-500">{t.assetId}</span>
                <span className="text-xs text-slate-400">{t.submittedAt ? dateIN(t.submittedAt) : '—'}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {d.unverifiedParticipants.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Participants not yet admitted <Badge tone="amber">{d.unverifiedParticipants.length}</Badge></h3>
          <ul className="space-y-2">
            {d.unverifiedParticipants.map((p) => (
              <li key={p.participantId} className="flex items-center justify-between text-sm">
                <span className="font-mono text-xs">{p.participantId}</span>
                <span className="text-xs text-slate-400">{dateIN(p.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function GovernancePage() {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'organizations' && <OrganizationsTab />}
      {tab === 'transactions' && <TransactionsTab />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'compliance' && <ComplianceTab />}
    </div>
  );
}
