import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Card, ErrorState, Select, Skeleton, Tooltip } from '../../components/ui';
import { api } from '../../services/api-client';
import { dateIN, inr } from '../../utils/format';

const tone = (state: string) =>
  state === 'VALID' || state === 'COMMITTED' ? ('green' as const)
  : state === 'INVALID' || state === 'FAILED' ? ('red' as const)
  : state === 'IN_FLIGHT' || state === 'PENDING_COMMIT' ? ('amber' as const)
  : ('blue' as const);

export default function TransactionsPage() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ['transactions'], queryFn: api.transactions });

  if (query.isLoading) return <Skeleton lines={7} />;
  if (query.isError) return <ErrorState message="Transactions could not be loaded." onRetry={() => query.refetch()} />;

  const rows = (query.data ?? []).filter((row) => !type || row.type === type);
  const pageRows = rows.slice(page * 50, page * 50 + 50);

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <Select
          label="Transaction type"
          value={type}
          onChange={(e) => { setType(e.target.value); setPage(0); }}
          options={[
            { value: '', label: 'All types' },
            ...Array.from(new Set(rows.map((r) => r.type))).map((v) => ({ value: v, label: v.replaceAll('_', ' ') })),
          ]}
        />
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="p-4">Reference</th>
              <th className="p-4">Type</th>
              <th className="p-4">Amount</th>
              <th className="p-4">Ledger</th>
              <th className="p-4">Date</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => {
              const ledgerState = (row as any).ledger?.state ?? (row as any).workflowState ?? '';
              const amountMinor = (row as any).amountMinor;
              const amount = amountMinor ? inr(Number(amountMinor) / 100) : '—';
              return (
                <tr className="border-t border-slate-100" key={row.id}>
                  <td className="p-4 font-semibold">{row.reference}</td>
                  <td className="p-4">{row.type.replaceAll('_', ' ')}</td>
                  <td className="p-4">{amount}</td>
                  <td className="p-4">
                    {ledgerState === 'IN_FLIGHT' ? (
                      <Tooltip content="Awaiting ledger commitment"><span><Badge tone={tone(ledgerState)}>{ledgerState}</Badge></span></Tooltip>
                    ) : (
                      <Badge tone={tone(ledgerState)}>{ledgerState || '—'}</Badge>
                    )}
                  </td>
                  <td className="p-4">{dateIN(row.events?.[0]?.at ?? (row as any).createdAt ?? new Date().toISOString())}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {rows.length > 50 && (
        <div className="flex justify-end gap-2">
          <button className="text-sm text-teal-700 disabled:text-slate-400" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="text-sm text-teal-700 disabled:text-slate-400" disabled={(page + 1) * 50 >= rows.length} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
