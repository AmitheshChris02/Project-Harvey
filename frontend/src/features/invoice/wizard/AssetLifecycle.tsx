import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Timeline, type TimelineEvent, type TimelineStatus } from '../../../components/ui';
import { api } from '../../../services/api-client';

// Order of the ledger states that lead up to a valuation decision. What happens after that
// (financing route, institution response, selection, settlement) is driven by the asset's
// FinancingRequest instead — the ledger state itself does not advance for every route (a
// DIRECT/ALL_INSTITUTIONS request never moves the asset off VALUATION_ACCEPTED until a
// response is selected and the ledger offering actually opens).
// Invoices wait on the payer (Tata) to acknowledge the invoice before custodian verification;
// a municipal bond has no separate obligor, so it skips straight to verification.
const ORDER_WITH_PAYER = [
  'AWAITING_PAYER_ACKNOWLEDGEMENT',
  'AWAITING_CUSTODIAN_VERIFICATION',
  'AWAITING_VALUATION',
  'AWAITING_VALUATION_DECISION',
  'VALUATION_ACCEPTED',
];
const ORDER_NO_PAYER = ORDER_WITH_PAYER.slice(1);
const FAILED = new Set(['DISPUTED', 'REJECTED', 'VALUATION_REJECTED', 'VALUATION_NOT_ACCEPTED']);
const ROUTE_LABEL: Record<string, string> = {
  PUBLIC: 'public marketplace', DIRECT: 'a specific financial institution',
  ALL_INSTITUTIONS: 'all admitted institutions', CUSTODIAN: 'the custodian (Citi)',
  ALL: 'every channel at once',
};

type Step = { id: string; title: string; waitingOn: string; doneAt: number; description: string };

// doneAt: the step is complete once the ledger state index in ORDER reaches this value.
const PAYER_STEP: Step = { id: 'payer', title: 'Payer acknowledgement', waitingOn: 'Tata Motors (payer)', doneAt: 1,
  description: 'The payer confirms the invoice is genuine, under "Invoices to Review".' };
const STEPS_AFTER_PAYER: Step[] = [
  { id: 'verify', title: 'Custodian verification', waitingOn: 'Citi Operations', doneAt: 2,
    description: 'Citi checks the invoice and its documents in the Validation Queue.' },
  { id: 'valuation', title: 'Valuation offer', waitingOn: 'Citi Operations', doneAt: 3,
    description: 'Citi proposes the financing amount and unit terms.' },
  { id: 'decision', title: 'Your valuation decision', waitingOn: 'you', doneAt: 4,
    description: 'Accept or reject the Citi offer.' },
];
const STEPS_WITH_PAYER: Step[] = [PAYER_STEP, ...STEPS_AFTER_PAYER];
const STEPS_NO_PAYER: Step[] = STEPS_AFTER_PAYER.map((s, i) => ({ ...s, doneAt: i + 1,
  description: s.id === 'verify' ? 'Citi checks the bond issuance documents in the Validation Queue.' : s.description }));

const fmt = (amount?: string | null, currency = 'INR') =>
  amount == null ? '-' : `${currency} ${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function AssetLifecycle({ assetId }: { assetId: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'ACCEPTED' | 'REJECTED' | null>(null);
  const [error, setError] = useState('');

  const query = useQuery({
    queryKey: ['asset-lifecycle', assetId],
    queryFn: () => api.invoiceDetails(assetId),
    refetchInterval: (q) => {
      const d = q.state.data;
      if (!d) return 3000;
      if (FAILED.has(d.ledgerState)) return false;
      const fr = d.financingRequest;
      if (!fr) return 3000;
      // Stop polling once every unit has sold (or the request was declined/expired/failed).
      const done = (fr.listing && Number(fr.listing.availableUnits) === 0) || ['DECLINED', 'EXPIRED', 'FAILED'].includes(fr.status);
      return done ? false : 3000;
    },
  });

  if (query.isLoading) return <Card className="p-6 text-sm text-slate-500">Loading next steps...</Card>;
  if (query.isError || !query.data) {
    return <Card className="p-6 text-sm text-slate-500">Next steps will appear once the ledger has indexed this invoice.</Card>;
  }

  const asset = query.data;
  const state = asset.ledgerState;
  const financingRequest = asset.financingRequest;
  const hasPayer = asset.assetTypeCode !== 'MUNICIPAL_BOND';
  const ORDER = hasPayer ? ORDER_WITH_PAYER : ORDER_NO_PAYER;
  const STEPS = hasPayer ? STEPS_WITH_PAYER : STEPS_NO_PAYER;
  // Any of these states (or an existing financing request) means the pre-valuation steps are done.
  const position = ['ELIGIBLE_FOR_OFFERING', 'LISTED', 'SETTLED'].includes(state) || financingRequest
    ? ORDER.length
    : ORDER.indexOf(state);
  const failed = FAILED.has(state);
  const valuation = asset.valuation;
  const canDecide = !!valuation && asset.allowedActions?.some((a) => a.code === 'DECIDE_VALUATION');

  const decide = async (decision: 'ACCEPTED' | 'REJECTED') => {
    if (!valuation) return;
    setBusy(decision);
    setError('');
    try {
      await api.valuationDecision(asset.assetId, valuation.valuationId, asset.ledgerVersion, decision,
        decision === 'REJECTED' ? 'TERMS_UNACCEPTABLE' : undefined);
      await qc.invalidateQueries({ queryKey: ['asset-lifecycle', assetId] });
    } catch (e: any) {
      setError(e.message ?? 'Could not record your decision');
    } finally {
      setBusy(null);
    }
  };

  // For a failed state the step that was in progress is the one that failed.
  const failedStepIndex = state === 'VALUATION_REJECTED' || state === 'VALUATION_NOT_ACCEPTED' ? STEPS.length - 1
    : state === 'DISPUTED' ? 0 : hasPayer ? 1 : 0;

  const preValuationEvents: TimelineEvent[] = STEPS.map((step, i) => {
    let status: TimelineStatus;
    if (failed) status = i < failedStepIndex ? 'complete' : i === failedStepIndex ? 'failed' : 'pending';
    else if (position >= step.doneAt) status = 'complete';
    else if (position === step.doneAt - 1) status = 'waiting';
    else status = 'pending';
    return {
      id: step.id, title: step.title, status,
      description: status === 'waiting' && step.waitingOn
        ? `${step.description} Waiting for ${step.waitingOn}.`
        : status === 'failed' ? `Stopped here (${state.replaceAll('_', ' ').toLowerCase()}).` : step.description,
    };
  });

  // Post-valuation: driven entirely by the FinancingRequest's listing, not the ledger state —
  // every route opens the same kind of ledger offering immediately, and buyers (one or many)
  // take units from it until none are left, exactly like the public marketplace always worked.
  const listing = financingRequest?.listing ?? null;
  // Earlier rounds on this invoice (e.g. closed early to switch routes) — kept visible as their
  // own "already sold" history instead of disappearing once a new round replaces them.
  const pastRounds = asset.financingHistory?.slice(1) ?? [];
  const soldUnits = listing ? Number(listing.soldUnits) : 0;
  const listedUnits = listing ? Number(listing.listedUnits) : 0;
  const fullySold = !!listing && Number(listing.availableUnits) === 0;
  const postValuationEvents: TimelineEvent[] = position < ORDER.length ? [] : !financingRequest ? [
    { id: 'route', title: 'Choose a financing route', status: 'waiting',
      description: 'The invoice can now be offered to financiers — open it to choose how to distribute it.' },
  ] : [
    { id: 'route', title: `Offered via ${ROUTE_LABEL[financingRequest.route] ?? financingRequest.route}`,
      status: listing ? 'complete' : 'waiting',
      description: listing ? 'The ledger offering is open on Drunix.' : 'Opening the offering on Drunix.' },
    { id: 'units', title: 'Units taken up', status: !listing ? 'pending' : fullySold ? 'complete' : 'waiting',
      description: !listing ? 'Starts once the offering is open.'
        : `${soldUnits} of ${listedUnits} units sold${listing.unitPriceMinor ? ` at ${fmt(listing.unitPriceMinor)}/unit` : ''}.` },
  ];

  const events: TimelineEvent[] = [
    { id: 'registered', title: 'Registered on Drunix', status: 'complete', description: 'The invoice is now on the shared ledger.' },
    ...preValuationEvents,
    ...postValuationEvents,
  ];

  return (
    <Card className="p-6 space-y-5">
      <div>
        <h3 className="text-sm font-semibold">What happens next</h3>
        <p className="mt-1 text-xs text-slate-500">
          Ledger state: <span className="font-mono">{state}</span>
          {!failed && !fullySold && ' - refreshing automatically'}
        </p>
      </div>

      <Timeline events={events} />

      {valuation && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm space-y-1">
          <p className="font-semibold">Citi valuation offer</p>
          <p>Financing amount: <strong>{fmt(valuation.amountMinor, valuation.currency)}</strong></p>
          {valuation.unitPriceMinor && <p>Unit price: {fmt(valuation.unitPriceMinor, valuation.currency)}</p>}
          {valuation.minUnits && <p>Units: {valuation.minUnits} to {valuation.maxUnits ?? valuation.minUnits}</p>}
          {valuation.decision && <p>Your decision: <strong>{valuation.decision}</strong></p>}
        </div>
      )}

      {canDecide && (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => decide('ACCEPTED')} loading={busy === 'ACCEPTED'} disabled={busy !== null}>
            Accept valuation
          </Button>
          <Button variant="secondary" onClick={() => decide('REJECTED')} loading={busy === 'REJECTED'} disabled={busy !== null}>
            Reject
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* Drunix / off-chain reference IDs, so they're always findable from here */}
      {(financingRequest || asset.ledgerTxId) && (
        <div className="rounded-md border border-slate-200 p-4 text-xs text-slate-500 space-y-1">
          <p className="font-semibold text-slate-600">Reference IDs</p>
          <p>Asset ID: <span className="font-mono">{asset.assetId}</span></p>
          {asset.ledgerTxId && <p>Registration tx: <span className="font-mono">{asset.ledgerTxId}</span></p>}
          {financingRequest && (
            <>
              <p>Financing request ID: <span className="font-mono">{financingRequest.requestId}</span></p>
              <p>Offering ID: <span className="font-mono">{financingRequest.offeringId}</span></p>
              {financingRequest.operationId && <p>Operation ID: <span className="font-mono">{financingRequest.operationId}</span></p>}
            </>
          )}
        </div>
      )}

      {pastRounds.length > 0 && (
        <div className="rounded-md border border-slate-200 p-4 text-sm space-y-2">
          <p className="font-semibold text-slate-600">Earlier rounds</p>
          {pastRounds.map((round) => (
            <div key={round.requestId} className="flex items-center justify-between text-xs text-slate-500">
              <span>{ROUTE_LABEL[round.route] ?? round.route}</span>
              <span>
                {round.listing ? `${round.listing.soldUnits} of ${round.listing.listedUnits} units sold` : round.status}
                {round.listing?.unitPriceMinor && ` @ ${fmt(round.listing.unitPriceMinor)}/unit`}
              </span>
            </div>
          ))}
        </div>
      )}

      {listing && Number(listing.availableUnits) > 0 && (
        <Link to={`/marketplace/${asset.assetId}`} className="text-sm font-medium text-teal-700 underline">
          View the open listing →
        </Link>
      )}
      {!financingRequest && position >= ORDER.length && (
        <Link to={`/marketplace/${asset.assetId}`} className="text-sm font-medium text-teal-700 underline">
          Open this invoice to request financing
        </Link>
      )}
    </Card>
  );
}
