import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Badge, Button, Card, ErrorState, Modal, ProgressBar, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';
import PurchaseWizard from '../purchase/PurchaseWizard';

const ROUTE_LABEL: Record<string, string> = {
  PUBLIC: 'Public marketplace', DIRECT: 'A specific financial institution',
  ALL_INSTITUTIONS: 'All institutions', CUSTODIAN: 'The custodian (Citi)',
  ALL: 'Every channel (public + custodian + institutions)',
};

type DistributionChoice = 'PUBLIC' | 'DIRECT' | 'CUSTODIAN' | 'ALL';

export default function InvoiceTokenDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { user } = useAuth();

  const assetQ = useQuery({ queryKey: ['asset', id], queryFn: () => api.asset(id) });
  const detailQ = useQuery({ queryKey: ['invoice-details', id], queryFn: () => api.invoiceDetails(id) });
  // Only non-originator/counterparty roles (institutions, investors) need this — it 404s for
  // them on purpose, so its failure is expected and silently ignored below.
  const institutionsQ = useQuery({ queryKey: ['institutions'], queryFn: () => api.listInstitutions(), enabled: false });
  // 404s for anyone who isn't a holder/party yet (e.g. a buyer who hasn't purchased units) —
  // that's expected, so its failure is swallowed and the schedule card is simply omitted.
  const paymentsQ = useQuery({ queryKey: ['asset-payments', id], queryFn: () => api.assetPayments(id), retry: false });

  const [acceptBusy, setAcceptBusy] = useState(false);
  const [acceptError, setAcceptError] = useState('');
  const [showReject, setShowReject] = useState(false);

  // Distribution strategy selection
  const [selectedRoute, setSelectedRoute] = useState<DistributionChoice>('PUBLIC');
  const [selectedInstitution, setSelectedInstitution] = useState('');
  const [distributeBusy, setDistributeBusy] = useState(false);
  const [distributeSuccess, setDistributeSuccess] = useState('');
  const [distributeError, setDistributeError] = useState('');
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeError, setCloseError] = useState('');

  if (assetQ.isLoading || detailQ.isLoading) return <Skeleton lines={5} />;
  if (assetQ.isError || !assetQ.data) return <ErrorState message="Asset could not be loaded." onRetry={() => assetQ.refetch()} />;

  const asset = assetQ.data;
  const detail = detailQ.data;
  // The financing/listing summary comes from the open asset endpoint (not /invoices/:id/details,
  // which 404s for anyone who isn't the originator, the payer, or the custodian) so any eligible
  // buyer can see a non-public listing's units-left and price too.
  const financingRequest = asset.financingRequest;
  // Earlier rounds on this invoice (e.g. closed to switch routes) — shown as their own
  // "already sold" cards so that history doesn't disappear once a new round replaces it.
  const pastRounds = asset.financingHistory?.slice(1) ?? [];
  const listing = financingRequest?.listing ?? null;

  const isOriginator = user?.role === 'ORIGINATOR' || user?.role === 'MUNICIPAL_ISSUER' || user?.role === 'NETWORK_ADMIN';
  // detail?.valuation 404s for anyone who isn't the originator/payer/custodian — asset.valuation
  // is open to any eligible buyer, so a buyer can still see a bond's coupon terms before buying.
  const valuation = detail?.valuation ?? asset.valuation;
  const isAwaitingDecision = asset.ledgerState === 'AWAITING_VALUATION_DECISION';
  const alreadyDecided = valuation?.decision != null;
  const isValuationAccepted = valuation?.decision === 'ACCEPTED' || ['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING'].includes(asset.ledgerState);

  const stateTone = (state: string) => {
    if (['AWAITING_VALUATION_DECISION', 'AWAITING_VALUATION', 'AWAITING_CUSTODIAN_VERIFICATION', 'AWAITING_PAYER_ACKNOWLEDGEMENT'].includes(state)) return 'amber';
    if (['VALUATION_ACCEPTED', 'ELIGIBLE_FOR_OFFERING', 'SETTLED'].includes(state)) return 'green';
    if (state.includes('REJECTED') || state.includes('FAILED')) return 'red';
    return 'blue';
  };

  const acceptValuation = async () => {
    if (!valuation) return;
    setAcceptBusy(true);
    setAcceptError('');
    try {
      await api.valuationDecision(asset.assetId, valuation.valuationId, asset.ledgerVersion, 'ACCEPTED');
      qc.invalidateQueries({ queryKey: ['asset', id] });
      qc.invalidateQueries({ queryKey: ['invoice-details', id] });
    } catch (e: any) {
      setAcceptError(e.message ?? 'Failed to accept valuation');
    } finally {
      setAcceptBusy(false);
    }
  };

  const rejectValuation = async () => {
    if (!valuation) return;
    setAcceptBusy(true);
    setAcceptError('');
    try {
      await api.valuationDecision(asset.assetId, valuation.valuationId, asset.ledgerVersion, 'REJECTED', 'TERMS_UNACCEPTABLE');
      qc.invalidateQueries({ queryKey: ['asset', id] });
      qc.invalidateQueries({ queryKey: ['invoice-details', id] });
      setShowReject(false);
    } catch (e: any) {
      setAcceptError(e.message ?? 'Failed to reject valuation');
    } finally {
      setAcceptBusy(false);
    }
  };

  // Lazily load the institution picker only once the seller actually opens the "DIRECT" option.
  const loadInstitutions = () => { if (!institutionsQ.data && !institutionsQ.isFetching) institutionsQ.refetch(); };

  const handleLaunchDistribution = async () => {
    setDistributeBusy(true);
    setDistributeError('');
    setDistributeSuccess('');
    try {
      const maturityMs = new Date(asset.maturityDate).getTime();
      const expiresDate = new Date(Math.min(Date.now() + 14 * 86400000, maturityMs - 86400000));
      const expiresAt = expiresDate.toISOString();
      const units = valuation?.maxUnits ? String(valuation.maxUnits) : '100';

      if (selectedRoute === 'PUBLIC') {
        await api.createFinancingRequest(asset.assetId, {
          route: 'PUBLIC', expiresAt, expectedLedgerVersion: asset.ledgerVersion, totalUnits: units, offeredUnits: units,
        });
      } else if (selectedRoute === 'DIRECT') {
        if (!selectedInstitution) throw new Error('Choose which financial institution to send this to');
        await api.createFinancingRequest(asset.assetId, {
          route: 'DIRECT', expiresAt, expectedLedgerVersion: asset.ledgerVersion, institutionId: selectedInstitution,
        });
      } else if (selectedRoute === 'CUSTODIAN') {
        await api.createFinancingRequest(asset.assetId, { route: 'CUSTODIAN', expiresAt, expectedLedgerVersion: asset.ledgerVersion });
      } else if (selectedRoute === 'ALL') {
        await api.createFinancingRequest(asset.assetId, { route: 'ALL', expiresAt, expectedLedgerVersion: asset.ledgerVersion });
      }

      qc.invalidateQueries({ queryKey: ['asset', id] });
      qc.invalidateQueries({ queryKey: ['invoice-details', id] });
      qc.invalidateQueries({ queryKey: ['marketplace-listings'] });
      qc.invalidateQueries({ queryKey: ['financing-requests'] });

      setDistributeSuccess(
        selectedRoute === 'PUBLIC'
          ? 'Invoice token units are now listed on the Public Marketplace! Individual investors can purchase units.'
          : selectedRoute === 'DIRECT'
          ? `Listed for ${selectedInstitution} to buy directly.`
          : selectedRoute === 'CUSTODIAN'
          ? 'Listed for Citibank to buy directly.'
          : 'Listed on every channel at once — public investors, Citi and every admitted institution can all buy from it.'
      );
    } catch (e: any) {
      setDistributeError(e.message ?? 'Failed to launch distribution');
    } finally {
      setDistributeBusy(false);
    }
  };

  // Ends the current offering early (releasing unsold units back to the seller) so a brand new
  // financing request — on a different route — can be opened right after. The chaincode only
  // allows one active offering per asset at a time, so this is how to switch routes without
  // waiting for the current one to expire.
  const handleCloseOffering = async () => {
    if (!financingRequest) return;
    setCloseBusy(true);
    setCloseError('');
    try {
      await api.closeOffering(asset.assetId, financingRequest.offeringId);
      qc.invalidateQueries({ queryKey: ['asset', id] });
      qc.invalidateQueries({ queryKey: ['invoice-details', id] });
      qc.invalidateQueries({ queryKey: ['marketplace-listings'] });
      qc.invalidateQueries({ queryKey: ['financing-requests'] });
    } catch (e: any) {
      setCloseError(e.message ?? 'Failed to close the offering');
    } finally {
      setCloseBusy(false);
    }
  };

  // Units calculations when listed
  const listedUnits = Number(listing?.listedUnits || 0);
  const availableUnits = Number(listing?.availableUnits || 0);
  const unitsSold = Math.max(0, listedUnits - availableUnits);
  const percentFunded = listedUnits > 0 ? (unitsSold / listedUnits) * 100 : 0;
  const isFullyFunded = listedUnits > 0 && availableUnits === 0;
  // What one unit redeems for at maturity — divide by the asset's FIXED total position size
  // (financingRequest.totalUnits), not this listing's own listedUnits. Once an invoice has been
  // closed and re-listed for its leftover units, listedUnits is only however many are in THIS
  // batch (e.g. 50 of 100) — dividing by that would make a unit's maturity payout change
  // depending on which round it was bought in, which is wrong: every unit of the same asset
  // redeems for the same fixed share, always faceValueMinor / totalUnits.
  const faceValueMinor = Number(asset.faceValueMinor);
  const totalUnitsForMaturity = Number(financingRequest?.totalUnits || listedUnits);
  const maturityPerUnitMinor = totalUnitsForMaturity > 0 ? faceValueMinor / totalUnitsForMaturity : null;

  return (
    <div className="space-y-5">
      {/* Asset summary card */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold font-mono text-sm">{asset.assetId}</h2>
            <p className="mt-1 text-sm text-slate-500">{asset.assetTypeCode} · {asset.originatorParticipantId}</p>
          </div>
          <Badge tone={stateTone(asset.ledgerState)}>{asset.ledgerState.replaceAll('_', ' ')}</Badge>
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
          <div><dt className="text-slate-500">Face value</dt><dd className="font-semibold">{inr(Number(asset.faceValueMinor))}</dd></div>
          <div><dt className="text-slate-500">Maturity</dt><dd>{asset.maturityDate}</dd></div>
          {asset.totalUnits && <div><dt className="text-slate-500">Total units</dt><dd>{asset.totalUnits}</dd></div>}
          {asset.counterpartyParticipantId && (
            <div><dt className="text-slate-500">Obligor</dt><dd>{asset.counterpartyParticipantId}</dd></div>
          )}
          {asset.assetTypeCode === 'MUNICIPAL_BOND' && detail?.verifiedReference && (
            <div><dt className="text-slate-500">Issuance reference</dt><dd className="font-mono">{detail.verifiedReference}</dd></div>
          )}
        </dl>
      </Card>

      {/* Valuation card — shown if Citi has submitted a valuation */}
      {valuation && (
        <Card className="p-6">
          <h3 className="font-semibold mb-3">Citi Valuation</h3>
          <dl className="grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <dt className="text-slate-500">Valuation amount</dt>
              <dd className="font-semibold">{inr(Number(valuation.amountMinor))}</dd>
            </div>
            {valuation.unitPriceMinor && (
              <div>
                <dt className="text-slate-500">Unit price</dt>
                <dd>{inr(Number(valuation.unitPriceMinor))}</dd>
              </div>
            )}
            {valuation.maxUnits && (
              <div>
                <dt className="text-slate-500">Units (min – max)</dt>
                <dd>{valuation.minUnits} – {valuation.maxUnits}</dd>
              </div>
            )}
            <div>
              <dt className="text-slate-500">Decision</dt>
              <dd>
                {valuation.decision ? (
                  <Badge tone={valuation.decision === 'ACCEPTED' ? 'green' : 'red'}>{valuation.decision}</Badge>
                ) : (
                  <Badge tone="amber">Pending your review</Badge>
                )}
              </dd>
            </div>
          </dl>

          {valuation.couponTerms && (
            <dl className="mt-4 grid gap-4 sm:grid-cols-4 border-t border-slate-100 pt-4 text-sm">
              <div><dt className="text-slate-500">Project value</dt><dd className="font-semibold">{inr(Number(valuation.couponTerms.projectValueMinor))}</dd></div>
              <div><dt className="text-slate-500">Annual coupon</dt><dd>{(valuation.couponTerms.annualCouponBps / 100).toFixed(2)}%</dd></div>
              <div><dt className="text-slate-500">Payments / year</dt><dd>{valuation.couponTerms.paymentsPerYear}</dd></div>
              <div><dt className="text-slate-500">Collection account</dt><dd className="font-mono text-xs">{valuation.couponTerms.collectionAccount}</dd></div>
            </dl>
          )}

          {/* Accept / Reject buttons — only for originator, only when awaiting decision */}
          {isAwaitingDecision && !alreadyDecided && (
            <div className="mt-4 space-y-3">
              {acceptError && <p className="text-sm text-red-600">{acceptError}</p>}
              <div className="flex gap-3">
                <Button onClick={acceptValuation} disabled={acceptBusy}>
                  Accept valuation
                </Button>
                <Button variant="secondary" onClick={() => setShowReject(true)} disabled={acceptBusy}>
                  Reject
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Payment schedule — principal only for an invoice, coupons + principal for a bond. 404s
          silently for anyone who isn't yet a party/holder, so it just doesn't render for them. */}
      {!!paymentsQ.data?.items.length && (
        <Card className="p-6">
          <h3 className="font-semibold mb-3">Payment schedule</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="pb-2 pr-4">Payment</th>
                  <th className="pb-2 pr-4">Due date</th>
                  <th className="pb-2 pr-4">Amount</th>
                  <th className="pb-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {paymentsQ.data.items.map((p) => (
                  <tr key={p.paymentId} className="border-t border-slate-100">
                    <td className="py-2 pr-4">{p.kind === 'PRINCIPAL' ? 'Principal' : 'Coupon'}</td>
                    <td className="py-2 pr-4">{p.dueDate}</td>
                    <td className="py-2 pr-4 font-semibold">{inr(Number(p.amountMinor))}</td>
                    <td className="py-2"><Badge tone={p.status === 'CLOSED' ? 'green' : 'amber'}>{p.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Reject confirmation modal */}
      <Modal open={showReject} onClose={() => setShowReject(false)} title="Reject valuation?">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Rejecting Citi's valuation will prevent tokenization from proceeding. This cannot be undone.
          </p>
          {acceptError && <p className="text-sm text-red-600">{acceptError}</p>}
          <div className="flex gap-3">
            <Button variant="danger" onClick={rejectValuation} disabled={acceptBusy}>Confirm rejection</Button>
            <Button variant="secondary" onClick={() => setShowReject(false)} disabled={acceptBusy}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* ── Notification / Status Alert for SteelCo ── */}
      {isAwaitingDecision && isOriginator && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 p-4 text-sm text-teal-800">
          <p className="font-semibold">Citi Custodian Verification &amp; Valuation Complete</p>
          <p className="mt-1 text-xs text-teal-700">
            Citibank has verified the invoice and submitted a financing valuation offer above. Review the terms and click <strong>Accept valuation</strong> to proceed with distribution.
          </p>
        </div>
      )}

      {/* ── Existing financing request: show its status instead of letting the originator re-submit ── */}
      {financingRequest && isOriginator && (
        <Card className="p-6 border-teal-200 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F2A4A]">Financing request sent</h3>
              <p className="mt-1 text-xs text-slate-500">
                Route: <strong>{ROUTE_LABEL[financingRequest.route] ?? financingRequest.route}</strong>
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Request {financingRequest.requestId} · Offering {financingRequest.offeringId}
                {financingRequest.operationId && <> · Operation {financingRequest.operationId}</>}
              </p>
            </div>
            <Badge tone={listing?.status === 'OPEN' ? 'green' : financingRequest.status === 'LISTED' ? 'blue' : 'amber'}>
              {listing?.status ?? financingRequest.status}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            {!listing
              ? 'Opening the ledger offering…'
              : isFullyFunded
              ? 'All units have been taken up.'
              : `${unitsSold} of ${listedUnits} units taken up so far.`}
          </p>
          {listing?.status === 'OPEN' && !isFullyFunded && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <Button variant="secondary" size="sm" onClick={handleCloseOffering} disabled={closeBusy}>
                {closeBusy ? 'Closing…' : 'Close this offering & choose a new route'}
              </Button>
              <p className="mt-1.5 text-xs text-slate-500">
                Ends this offering early — the {availableUnits} unsold unit(s) return to you, free to
                send out again on a different channel.
              </p>
              {closeError && <p className="mt-1.5 text-sm text-red-600">{closeError}</p>}
            </div>
          )}
        </Card>
      )}

      {/* ── Already-sold history: earlier rounds on this invoice, e.g. ones closed to switch
          routes — each keeps showing how much sold, on which channel, at what price. ── */}
      {pastRounds.map((round) => (
        <Card key={round.requestId} className="p-5 bg-slate-50/60">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0F2A4A]">
                Previous round — {ROUTE_LABEL[round.route] ?? round.route}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Request {round.requestId.slice(0, 8)}… · Offering {round.offeringId}
              </p>
            </div>
            <Badge tone="slate">{round.listing?.status ?? round.status}</Badge>
          </div>
          {round.listing && (
            <p className="mt-2 text-sm text-slate-600">
              {round.listing.soldUnits} of {round.listing.listedUnits} units sold
              {round.listing.unitPriceMinor && ` at ${inr(Number(round.listing.unitPriceMinor))}/unit`}.
            </p>
          )}
          {round.listing && round.listing.buyers.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-slate-500">
              {round.listing.buyers.map((b, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span className="font-medium text-slate-700">{b.participantId}</span>
                  <span>{b.units} units · {inr(Number(b.totalMinor))}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}

      {isValuationAccepted && isOriginator && listing?.status !== 'OPEN' && (
        <Card className="p-6 border-teal-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#0F2A4A]">Determine Financing &amp; Distribution Strategy</h3>
              <p className="mt-1 text-xs text-slate-500">
                Citibank's valuation has been accepted. Select how this valuated invoice will be distributed for financing.
                Whoever buys picks how many units to take — up to however many are left.
              </p>
            </div>
            <Badge tone="green">Valuation Accepted</Badge>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* Option 1: Public Marketplace */}
            <div
              onClick={() => setSelectedRoute('PUBLIC')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'PUBLIC'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">1. Open Public Marketplace</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'PUBLIC'}
                  onChange={() => setSelectedRoute('PUBLIC')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Make token units open to all individual investors in the marketplace to purchase units of this invoice.
              </p>
            </div>

            {/* Option 2: Custodian (Citi) */}
            <div
              onClick={() => setSelectedRoute('CUSTODIAN')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'CUSTODIAN'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">2. The Custodian (Citi)</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'CUSTODIAN'}
                  onChange={() => setSelectedRoute('CUSTODIAN')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Send it directly to Citi — the custodian who verified and valued this invoice.
              </p>
            </div>

            {/* Option 3: A specific financial institution (other than the custodian) */}
            <div
              onClick={() => { setSelectedRoute('DIRECT'); loadInstitutions(); }}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'DIRECT'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">3. A Specific Financial Institution</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'DIRECT'}
                  onChange={() => { setSelectedRoute('DIRECT'); loadInstitutions(); }}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Choose one other admitted financial institution to buy directly, as many units as they want.
              </p>
              {selectedRoute === 'DIRECT' && (
                <div className="mt-3 space-y-1.5" onClick={(e) => e.stopPropagation()}>
                  {institutionsQ.isFetching && <p className="text-xs text-slate-400">Loading institutions…</p>}
                  {(() => {
                    // The custodian (Citi) has its own dedicated option above — don't offer it twice.
                    const others = institutionsQ.data?.items.filter((inst) => inst.participantId !== 'citi') ?? [];
                    if (!institutionsQ.isFetching && others.length === 0) {
                      return <p className="text-xs text-slate-400">No other admitted institutions yet.</p>;
                    }
                    return others.map((inst) => (
                      <label key={inst.participantId} className="flex items-center gap-2 text-xs">
                        <input
                          type="radio"
                          name="institutionPicker"
                          checked={selectedInstitution === inst.participantId}
                          onChange={() => setSelectedInstitution(inst.participantId)}
                        />
                        {inst.participantId}
                      </label>
                    ));
                  })()}
                </div>
              )}
            </div>

            {/* Option 4: Every channel at once */}
            <div
              onClick={() => setSelectedRoute('ALL')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'ALL'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">4. Every Channel (Multi-Channel)</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'ALL'}
                  onChange={() => setSelectedRoute('ALL')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Opens it everywhere at once: it appears in Citi's and every financial institution's
                Direct Offers inbox, and on the public marketplace for individual investors — all
                drawing from the same pool of units, first come first served.
              </p>
            </div>
          </div>

          {distributeError && <p className="mt-3 text-sm text-red-600">{distributeError}</p>}
          {distributeSuccess && <p className="mt-3 text-sm text-green-700 font-medium">{distributeSuccess}</p>}

          <div className="mt-5 flex justify-end">
            <Button onClick={handleLaunchDistribution} disabled={distributeBusy}>
              {distributeBusy ? 'Initiating...' : 'Confirm & Launch Distribution'}
            </Button>
          </div>
        </Card>
      )}

      {/* ── Live Lifecycle & Unit Purchase Tracker (when offering is active) ── */}
      {listing && (
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-semibold text-[#0F2A4A]">Live Token Unit Financing Lifecycle</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Offering ID: <span className="font-mono">{listing.offeringId}</span>
              </p>
            </div>
            {isFullyFunded ? (
              <Badge tone="green">Fully Funded ✓</Badge>
            ) : unitsSold > 0 ? (
              <Badge tone="amber">In Progress · {unitsSold} Units Acquired</Badge>
            ) : (
              <Badge tone="blue">Offering Open · Awaiting Purchases</Badge>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <ProgressBar
              value={percentFunded}
              label={`Funding Progress: ${unitsSold} / ${listedUnits} units sold`}
            />

            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center text-xs">
              <div>
                <span className="text-slate-500">Total Units</span>
                <p className="mt-0.5 font-bold text-sm text-slate-800">{listedUnits}</p>
              </div>
              <div>
                <span className="text-slate-500">Units Purchased</span>
                <p className="mt-0.5 font-bold text-sm text-teal-700">{unitsSold}</p>
              </div>
              <div>
                <span className="text-slate-500">Remaining Units</span>
                <p className="mt-0.5 font-bold text-sm text-slate-800">{availableUnits}</p>
              </div>
            </div>

            {listing.unitPriceMinor && maturityPerUnitMinor != null && (
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-center text-xs">
                <div>
                  <span className="text-slate-500">Price per unit</span>
                  <p className="mt-0.5 font-bold text-sm text-slate-800">{inr(Number(listing.unitPriceMinor))}</p>
                </div>
                <div>
                  <span className="text-slate-500">Receivable per unit at maturity</span>
                  <p className="mt-0.5 font-bold text-sm text-teal-700">{inr(maturityPerUnitMinor)}</p>
                </div>
              </div>
            )}

            <p className="text-xs text-slate-500">
              {isFullyFunded
                ? '✓ All units have been subscribed.'
                : unitsSold > 0
                ? `${unitsSold} of ${listedUnits} units purchased so far. Remaining units stay open to buyers.`
                : 'Token units are currently open for purchase. As buyers take units, progress will update here in real time.'}
            </p>

            {listing.buyers.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-600 mb-2">Bought by</p>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {listing.buyers.map((b, i) => (
                    <li key={i} className="flex justify-between gap-4">
                      <span className="font-medium text-slate-800">{b.participantId}</span>
                      <span>{b.units} units · {inr(Number(b.totalMinor))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* ── Buy units panel for an eligible buyer ── */}
      {listing && !isOriginator && !isFullyFunded && (
        <Card className="p-6">
          <h3 className="font-semibold mb-1">Purchase Token Units</h3>
          <p className="text-sm text-slate-500 mb-1">
            {listing.availableUnits} units available
            {listing.unitPriceMinor ? ` · ${inr(Number(listing.unitPriceMinor))} per unit` : ''}
          </p>
          {listing.unitPriceMinor && maturityPerUnitMinor != null && (
            <p className="text-xs text-slate-400 mb-4">
              Each unit redeems for {inr(maturityPerUnitMinor)} at maturity ({asset.maturityDate}).
              {valuation?.couponTerms && ` Plus a ${(valuation.couponTerms.annualCouponBps / 100).toFixed(2)}% annual coupon, paid ${valuation.couponTerms.paymentsPerYear}×/year.`}
            </p>
          )}
          <PurchaseWizard
            offeringId={listing.offeringId}
            availableUnits={listing.availableUnits}
            unitPriceMinor={listing.unitPriceMinor ?? '0'}
            maturityPerUnitMinor={maturityPerUnitMinor}
            coupon={valuation?.couponTerms ? { annualCouponBps: valuation.couponTerms.annualCouponBps, paymentsPerYear: valuation.couponTerms.paymentsPerYear } : null}
          />
        </Card>
      )}

      {/* Default placeholder if no active state */}
      {!listing && !isValuationAccepted && (
        <Card className="p-5">
          <p className="text-sm text-slate-500">
            {asset.ledgerState === 'AWAITING_VALUATION_DECISION'
              ? '⬆ Review and accept the Citi valuation above to proceed.'
              : asset.ledgerState === 'AWAITING_VALUATION'
              ? 'Waiting for Citi to submit their financing valuation offer.'
              : asset.ledgerState === 'AWAITING_CUSTODIAN_VERIFICATION'
              ? 'Citi Operations is reviewing this invoice for custody eligibility.'
              : asset.ledgerState === 'AWAITING_PAYER_ACKNOWLEDGEMENT'
              ? 'Waiting for the obligor (Tata Motors) to acknowledge.'
              : 'This asset is not currently listed on the public marketplace.'}
          </p>
        </Card>
      )}
    </div>
  );
}
