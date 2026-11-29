import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Badge, Button, Card, ErrorState, Modal, ProgressBar, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
import { inr } from '../../utils/format';
import PurchaseWizard from '../purchase/PurchaseWizard';

type DistributionChoice = 'PUBLIC' | 'DIRECT_CITI' | 'ALL_INSTITUTIONS' | 'ALL_THREE';

export default function InvoiceTokenDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { user } = useAuth();

  const assetQ = useQuery({ queryKey: ['asset', id], queryFn: () => api.asset(id) });
  const detailQ = useQuery({ queryKey: ['invoice-details', id], queryFn: () => api.invoiceDetails(id) });
  const listingsQ = useQuery({
    queryKey: ['marketplace-listings'],
    queryFn: () => api.listings(),
    select: (d) => d.items.find((l) => l.assetId === id) ?? null,
  });

  const [acceptBusy, setAcceptBusy] = useState(false);
  const [acceptError, setAcceptError] = useState('');
  const [showReject, setShowReject] = useState(false);

  // Distribution strategy selection
  const [selectedRoute, setSelectedRoute] = useState<DistributionChoice>('PUBLIC');
  const [distributeBusy, setDistributeBusy] = useState(false);
  const [distributeSuccess, setDistributeSuccess] = useState('');
  const [distributeError, setDistributeError] = useState('');

  if (assetQ.isLoading || detailQ.isLoading || listingsQ.isLoading) return <Skeleton lines={5} />;
  if (assetQ.isError || !assetQ.data) return <ErrorState message="Asset could not be loaded." onRetry={() => assetQ.refetch()} />;

  const asset = assetQ.data;
  const detail = detailQ.data;
  const listing = listingsQ.data;

  const isOriginator = user?.role === 'ORIGINATOR' || user?.participantId === asset.originatorParticipantId;
  const valuation = detail?.valuation;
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

  const handleLaunchDistribution = async () => {
    setDistributeBusy(true);
    setDistributeError('');
    setDistributeSuccess('');
    try {
      const maturityMs = new Date(asset.maturityDate).getTime();
      const expiresDate = new Date(Math.min(Date.now() + 14 * 86400000, maturityMs - 86400000));
      const expiresAt = expiresDate.toISOString();
      const units = valuation?.maxUnits ? String(valuation.maxUnits) : '100';

      if (selectedRoute === 'PUBLIC' || selectedRoute === 'ALL_THREE') {
        await api.createFinancingRequest(asset.assetId, {
          route: 'PUBLIC',
          expiresAt,
          expectedLedgerVersion: asset.ledgerVersion,
          totalUnits: units,
          offeredUnits: units,
        });
      } else if (selectedRoute === 'DIRECT_CITI') {
        await api.createFinancingRequest(asset.assetId, {
          route: 'DIRECT',
          expiresAt,
          expectedLedgerVersion: asset.ledgerVersion,
          institutionId: 'citi',
        });
      } else if (selectedRoute === 'ALL_INSTITUTIONS') {
        await api.createFinancingRequest(asset.assetId, {
          route: 'ALL_INSTITUTIONS',
          expiresAt,
          expectedLedgerVersion: asset.ledgerVersion,
        });
      }

      qc.invalidateQueries({ queryKey: ['asset', id] });
      qc.invalidateQueries({ queryKey: ['invoice-details', id] });
      qc.invalidateQueries({ queryKey: ['marketplace-listings'] });
      qc.invalidateQueries({ queryKey: ['financing-requests'] });

      setDistributeSuccess(
        selectedRoute === 'PUBLIC'
          ? 'Invoice token units are now listed on the Public Marketplace! Individual investors can purchase units.'
          : selectedRoute === 'DIRECT_CITI'
          ? 'Financing request directly dispatched to Citibank! Citi Operations has been notified.'
          : selectedRoute === 'ALL_INSTITUTIONS'
          ? 'Financing request syndicated to all admitted financial institutions!'
          : 'Invoice is listed on Public Marketplace and notifications sent to Citi and partner institutions!'
      );
    } catch (e: any) {
      setDistributeError(e.message ?? 'Failed to launch distribution');
    } finally {
      setDistributeBusy(false);
    }
  };

  // Units calculations when listed
  const totalUnits = Number(listing?.listedUnits || 0);
  const availableUnits = Number(listing?.availableUnits || 0);
  const unitsSold = Math.max(0, totalUnits - availableUnits);
  const percentFunded = totalUnits > 0 ? (unitsSold / totalUnits) * 100 : 0;
  const isFullyFunded = totalUnits > 0 && availableUnits === 0;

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
          <div><dt className="text-slate-500">Face value</dt><dd className="font-semibold">{inr(Number(asset.faceValueMinor) / 100)}</dd></div>
          <div><dt className="text-slate-500">Maturity</dt><dd>{asset.maturityDate}</dd></div>
          {asset.totalUnits && <div><dt className="text-slate-500">Total units</dt><dd>{asset.totalUnits}</dd></div>}
          {asset.counterpartyParticipantId && (
            <div><dt className="text-slate-500">Obligor</dt><dd>{asset.counterpartyParticipantId}</dd></div>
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
              <dd className="font-semibold">{inr(Number(valuation.amountMinor) / 100)}</dd>
            </div>
            {valuation.unitPriceMinor && (
              <div>
                <dt className="text-slate-500">Unit price</dt>
                <dd>{inr(Number(valuation.unitPriceMinor) / 100)}</dd>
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

      {/* ── Distribution Strategy Selection (Originator: SteelCo) ── */}
      {isValuationAccepted && !listing && isOriginator && (
        <Card className="p-6 border-teal-200 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#0F2A4A]">Determine Financing &amp; Distribution Strategy</h3>
              <p className="mt-1 text-xs text-slate-500">
                Citibank's valuation has been accepted. Select how this valuated invoice will be distributed for financing:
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

            {/* Option 2: Request Citibank to Buy Fully */}
            <div
              onClick={() => setSelectedRoute('DIRECT_CITI')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'DIRECT_CITI'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">2. Request Citibank Directly</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'DIRECT_CITI'}
                  onChange={() => setSelectedRoute('DIRECT_CITI')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Request Citibank to purchase the full position. Notification will be sent directly to Citi under Incoming Offers.
              </p>
            </div>

            {/* Option 3: Any Other Financial Organization */}
            <div
              onClick={() => setSelectedRoute('ALL_INSTITUTIONS')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'ALL_INSTITUTIONS'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">3. All Financial Organizations</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'ALL_INSTITUTIONS'}
                  onChange={() => setSelectedRoute('ALL_INSTITUTIONS')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Invite all admitted financial institutions to view and submit financing quotes for this asset.
              </p>
            </div>

            {/* Option 4: Pick All 3 Channels */}
            <div
              onClick={() => setSelectedRoute('ALL_THREE')}
              className={`cursor-pointer rounded-lg border p-4 transition ${
                selectedRoute === 'ALL_THREE'
                  ? 'border-teal-600 bg-teal-50/50 ring-2 ring-teal-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#0F2A4A]">4. Multi-Channel (All 3 Channels)</span>
                <input
                  type="radio"
                  name="distributionRoute"
                  checked={selectedRoute === 'ALL_THREE'}
                  onChange={() => setSelectedRoute('ALL_THREE')}
                  className="text-teal-600 focus:ring-teal-500"
                />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Open to individual investors on marketplace AND notify Citibank and all partner institutions respectively.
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
              <Badge tone="green">Fully Funded &amp; Settled ✓</Badge>
            ) : unitsSold > 0 ? (
              <Badge tone="amber">In Progress · {unitsSold} Units Acquired</Badge>
            ) : (
              <Badge tone="blue">Offering Open · Awaiting Purchases</Badge>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <ProgressBar
              value={percentFunded}
              label={`Funding Progress: ${unitsSold} / ${totalUnits} units sold`}
            />

            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center text-xs">
              <div>
                <span className="text-slate-500">Total Units</span>
                <p className="mt-0.5 font-bold text-sm text-slate-800">{totalUnits}</p>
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

            <p className="text-xs text-slate-500">
              {isFullyFunded
                ? '✓ All units have been subscribed and settled! Full proceeds disbursed to SteelCo.'
                : unitsSold > 0
                ? `${unitsSold} of ${totalUnits} units purchased by investors. Lifecycle will show Settled once all units are acquired.`
                : 'Token units are currently live on the marketplace. As investors purchase units, progress will update here in real time.'}
            </p>
          </div>
        </Card>
      )}

      {/* ── Buy units panel for investors ── */}
      {listing && !isOriginator && !isFullyFunded && (
        <Card className="p-6">
          <h3 className="font-semibold mb-1">Purchase Token Units</h3>
          <p className="text-sm text-slate-500 mb-4">
            {listing.availableUnits} units available
            {listing.unitPriceMinor ? ` · ${inr(Number(listing.unitPriceMinor) / 100)} per unit` : ''}
          </p>
          <PurchaseWizard
            offeringId={listing.offeringId}
            availableUnits={listing.availableUnits}
            unitPriceMinor={listing.unitPriceMinor ?? '0'}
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
