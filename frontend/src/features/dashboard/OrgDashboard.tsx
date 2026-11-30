import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api, type InstitutionFinancingRequest, type PayerInvoice, type Submission } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';

// Buckets used by the originator/issuer view. Every AssetSubmission status maps to exactly one.
const NEEDS_ACTION = new Set([
  'REVIEW_REQUIRED', 'READY_FOR_REVIEW', 'EXTRACTION_FAILED', 'AWAITING_SIGNATURE', 'AWAITING_VALUATION_DECISION',
]);
const WAITING_ON_OTHERS = new Set([
  'UPLOADED', 'EXTRACTING', 'VERIFYING', 'REGISTRATION_PENDING',
  'AWAITING_PAYER_ACKNOWLEDGEMENT', 'AWAITING_CUSTODIAN_VERIFICATION', 'AWAITING_VALUATION',
]);
const FINANCING_READY = new Set(['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING', 'LISTED', 'SETTLED']);
const STOPPED = new Set(['REGISTRATION_REJECTED', 'DISPUTED', 'VALUATION_REJECTED', 'VALUATION_NOT_ACCEPTED']);

function StatCard({ label, value, tone }: { label: string; value: number; tone?: 'amber' | 'green' | 'red' }) {
  const color = tone === 'amber' ? 'text-amber-700' : tone === 'red' ? 'text-red-700' : tone === 'green' ? 'text-green-700' : 'text-[#0F2A4A]';
  return (
    <Card className="p-5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
    </Card>
  );
}

function OriginatorOverview() {
  const query = useQuery({ queryKey: ['my-submissions'], queryFn: () => api.listSubmissions() });
  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Your invoices could not be loaded." onRetry={() => query.refetch()} />;

  const items: Submission[] = query.data?.items ?? [];
  const needsAction = items.filter((s) => NEEDS_ACTION.has(s.status));
  const waiting = items.filter((s) => WAITING_ON_OTHERS.has(s.status));
  const ready = items.filter((s) => FINANCING_READY.has(s.status));
  const stopped = items.filter((s) => STOPPED.has(s.status));

  if (!items.length) {
    return (
      <EmptyState
        title="No invoices yet"
        body="Upload your first invoice to start tokenizing it."
        action={<Link to="/invoices/new" className="text-sm font-semibold text-teal-700">Upload invoice</Link>}
      />
    );
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Needs your action" value={needsAction.length} tone={needsAction.length ? 'amber' : undefined} />
        <StatCard label="Waiting on others" value={waiting.length} />
        <StatCard label="Ready for financing" value={ready.length} tone="green" />
        <StatCard label="Rejected or disputed" value={stopped.length} tone={stopped.length ? 'red' : undefined} />
      </div>

      {needsAction.length > 0 && (
        <Card className="mt-5 p-5">
          <h3 className="text-sm font-semibold">Needs your action</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {needsAction.slice(0, 5).map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                <span className="font-mono text-xs text-slate-500">{s.id.slice(0, 8)}…</span>
                <span>{s.status.replaceAll('_', ' ')}</span>
                <Link to="/invoices" className="text-xs font-semibold text-teal-700 hover:underline">Open →</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function IssuerBondOverview() {
  const query = useQuery({ queryKey: ['bond-submissions'], queryFn: () => api.listBondSubmissions() });
  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Your bonds could not be loaded." onRetry={() => query.refetch()} />;

  const items = query.data?.items ?? [];
  const pending = items.filter((s) => s.status === 'REGISTRATION_PENDING');
  const registered = items.filter((s) => s.status === 'REGISTERED');
  const rejected = items.filter((s) => s.status === 'REGISTRATION_REJECTED');

  if (!items.length) {
    return (
      <EmptyState
        title="No bonds issued yet"
        body="Issue your first municipal bond to start tokenizing it."
        action={<Link to="/bonds/new" className="text-sm font-semibold text-teal-700">Issue a bond</Link>}
      />
    );
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Registering" value={pending.length} tone={pending.length ? 'amber' : undefined} />
        <StatCard label="Registered" value={registered.length} tone="green" />
        <StatCard label="Rejected" value={rejected.length} tone={rejected.length ? 'red' : undefined} />
      </div>

      <Card className="mt-5 p-5">
        <h3 className="text-sm font-semibold">Recent bonds</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {items.slice(0, 5).map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2 text-sm">
              <span className="font-mono text-xs text-slate-500">{s.draftFields?.issuanceReference ?? s.id.slice(0, 8)}</span>
              <span>{s.status.replaceAll('_', ' ')}</span>
              <Link to="/bonds" className="text-xs font-semibold text-teal-700 hover:underline">Open →</Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function ObligorOverview() {
  const query = useQuery({ queryKey: ['payer-invoices'], queryFn: () => api.payerInvoices() });
  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Invoices awaiting your review could not be loaded." onRetry={() => query.refetch()} />;

  const items: PayerInvoice[] = query.data?.items ?? [];
  const pending = items.filter((i) => i.ledgerState === 'AWAITING_PAYER_ACKNOWLEDGEMENT' || i.ledgerState === 'REGISTERED');
  const resolved = items.length - pending.length;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Awaiting your acknowledgement" value={pending.length} tone={pending.length ? 'amber' : undefined} />
        <StatCard label="Already reviewed" value={resolved} tone="green" />
      </div>

      {pending.length > 0 ? (
        <Card className="mt-5 p-5">
          <h3 className="text-sm font-semibold">Invoices waiting on you</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {pending.slice(0, 5).map((i) => (
              <li key={i.assetId} className="flex items-center justify-between py-2 text-sm">
                <span>{i.originatorParticipantId}</span>
                <strong>{inr(Number(i.faceValueMinor))}</strong>
                <Link to="/invoices/review" className="text-xs font-semibold text-teal-700 hover:underline">Review →</Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState title="Nothing waiting on you" body="New invoices will show up here as soon as they're registered." />
      )}
    </>
  );
}

function CustodianOverview() {
  const query = useQuery({ queryKey: ['verification-queue'], queryFn: () => api.verificationQueue() });
  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="The verification queue could not be loaded." onRetry={() => query.refetch()} />;

  const items = query.data?.items ?? [];
  const verification = items.filter((a) => a.ledgerState === 'AWAITING_CUSTODIAN_VERIFICATION');
  const valuation = items.filter((a) => a.ledgerState === 'AWAITING_VALUATION');

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Awaiting verification" value={verification.length} tone={verification.length ? 'amber' : undefined} />
        <StatCard label="Awaiting your valuation" value={valuation.length} tone={valuation.length ? 'amber' : undefined} />
      </div>

      {items.length > 0 ? (
        <Card className="mt-5 p-5">
          <h3 className="text-sm font-semibold">In the queue</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {items.slice(0, 6).map((a) => (
              <li key={a.assetId} className="flex items-center justify-between py-2 text-sm">
                <span className="font-mono text-xs text-slate-500">{a.assetId}</span>
                <Badge tone="amber">{a.ledgerState.replaceAll('_', ' ')}</Badge>
                <Link to="/operations/validation" className="text-xs font-semibold text-teal-700 hover:underline">Open →</Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState title="Queue is empty" body="Invoices awaiting verification or valuation will appear here." />
      )}
    </>
  );
}

function FinancierOverview() {
  const query = useQuery({ queryKey: ['financing-requests', 'direct'], queryFn: () => api.listFinancingRequests('direct') });
  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Financing requests could not be loaded." onRetry={() => query.refetch()} />;

  const items: InstitutionFinancingRequest[] = query.data?.items ?? [];
  const open = items.filter((r) => r.status === 'OPEN' && Number(r.availableUnits) > 0);
  const soldOut = items.filter((r) => r.status !== 'OPEN' || Number(r.availableUnits) === 0);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Open to buy from" value={open.length} tone={open.length ? 'amber' : undefined} />
        <StatCard label="Closed / fully sold" value={soldOut.length} tone="green" />
      </div>

      {open.length > 0 ? (
        <Card className="mt-5 p-5">
          <h3 className="text-sm font-semibold">Open to buy from</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {open.slice(0, 5).map((r) => (
              <li key={r.offeringId} className="flex items-center justify-between py-2 text-sm">
                <span className="font-mono text-xs text-slate-500">{r.asset.assetId}</span>
                <span className="text-xs text-slate-500">{r.availableUnits} of {r.listedUnits} units left</span>
                <Link to={`/marketplace/${r.asset.assetId}`} className="text-xs font-semibold text-teal-700 hover:underline">Buy →</Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState title="Nothing open to buy from" body="Invoices seeking financing will show up here." />
      )}
    </>
  );
}

export default function OrgDashboard() {
  const { user } = useAuth();

  const overview = (() => {
    switch (user?.role) {
      case 'ORIGINATOR':
        return <OriginatorOverview />;
      case 'MUNICIPAL_ISSUER':
        return <IssuerBondOverview />;
      case 'OBLIGOR':
        return <ObligorOverview />;
      case 'CITI_OPERATIONS':
        return <CustodianOverview />;
      case 'BANK_FINANCIER':
      case 'CITI_BUYER':
        return <FinancierOverview />;
      default:
        return (
          <EmptyState
            title="Welcome to Harvey"
            body="Use the sidebar to get to your workspace."
          />
        );
    }
  })();

  return (
    <>
      <div className="rounded-lg bg-teal-50 p-4 text-sm text-teal-900">
        <strong>{user?.organization}</strong> · Ledger participant on the Harvey channel.
      </div>
      <div className="mt-5">{overview}</div>
    </>
  );
}
