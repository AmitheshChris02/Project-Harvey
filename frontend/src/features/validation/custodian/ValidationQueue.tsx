import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton } from '../../../components/ui';
import { api, type SubmissionDocumentRef } from '../../../services/api-client';
import { inr } from '../../../utils/format';

type QueueItem = {
  assetId: string;
  assetTypeCode: string;
  ledgerState: string;
  ledgerVersion: string;
  faceValueMinor: string;
  currency: string;
  originatorParticipantId: string;
  documents?: SubmissionDocumentRef[];
};

type ValuationFields = {
  amountMinor: string;
  minUnits: string;
  maxUnits: string;
  unitPriceMinor: string;
  // Only sent (and required) for municipal bonds — invoices don't take coupon terms.
  projectValueMinor: string;
  annualCouponBps: string;
  paymentsPerYear: string;
  collectionAccount: string;
};

const DEFAULT_VALUATION: ValuationFields = {
  amountMinor: '',
  minUnits: '1',
  maxUnits: '100',
  unitPriceMinor: '',
  projectValueMinor: '',
  annualCouponBps: '800',
  paymentsPerYear: '2',
  collectionAccount: 'citi-collections',
};

export default function ValidationQueue() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['custodian-queue'], queryFn: () => api.verificationQueue() });

  // Verification modal
  const [verifying, setVerifying] = useState<QueueItem | null>(null);
  // Valuation modal
  const [valuating, setValuating] = useState<QueueItem | null>(null);
  const [valFields, setValFields] = useState<ValuationFields>(DEFAULT_VALUATION);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const closeVerify = () => { setVerifying(null); setError(''); };
  const closeValuate = () => { setValuating(null); setError(''); };

  const openPdf = async (docId: string) => {
    setError('');
    try {
      await api.openDocument(docId);
    } catch (e: any) {
      setError(e.message ?? 'Could not open submitted PDF');
    }
  };

  const openValuate = (asset: QueueItem) => {
    const face = Number(asset.faceValueMinor);
    const isBond = asset.assetTypeCode === 'MUNICIPAL_BOND';
    // Default: a bond's position valuation is independent of face value, so start at face;
    // an invoice must value below face value, so default to 90% of it.
    const amount = isBond ? face : Math.floor(face * 0.9);
    const units = 100;
    const unitPrice = Math.floor(amount / units);
    setValFields({
      ...DEFAULT_VALUATION,
      amountMinor: String(amount),
      minUnits: '1',
      maxUnits: String(units),
      unitPriceMinor: String(unitPrice),
      projectValueMinor: String(face),
    });
    setValuating(asset);
    setError('');
  };

  const verify = async (passed: boolean) => {
    if (!verifying) return;
    setBusy(true);
    setError('');
    try {
      await api.citiVerify(
        verifying.assetId,
        verifying.ledgerVersion,
        { invoiceDetailsMatch: passed, payerAcknowledgementConfirmed: passed, eligibleForCustody: passed },
        passed ? undefined : 'ELIGIBILITY_FAILED',
      );
      qc.invalidateQueries({ queryKey: ['custodian-queue'] });
      closeVerify();
    } catch (e: any) {
      setError(e.message ?? 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const valuate = async () => {
    if (!valuating) return;
    const isBond = valuating.assetTypeCode === 'MUNICIPAL_BOND';
    // Validate inputs
    if (!valFields.amountMinor || !valFields.unitPriceMinor) {
      setError('Enter amount and unit price.');
      return;
    }
    if (isBond && (!valFields.projectValueMinor || !valFields.annualCouponBps || !valFields.paymentsPerYear || !valFields.collectionAccount)) {
      setError('Enter the coupon terms — a bond valuation requires them.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.citiValuate(valuating.assetId, {
        expectedLedgerVersion: valuating.ledgerVersion,
        amountMinor: valFields.amountMinor,
        minUnits: valFields.minUnits,
        maxUnits: valFields.maxUnits,
        unitPriceMinor: valFields.unitPriceMinor,
        ...(isBond ? { couponTerms: {
          projectValueMinor: valFields.projectValueMinor,
          annualCouponBps: Number(valFields.annualCouponBps),
          paymentsPerYear: Number(valFields.paymentsPerYear),
          collectionAccount: valFields.collectionAccount,
        } } : {}),
      });
      qc.invalidateQueries({ queryKey: ['custodian-queue'] });
      closeValuate();
    } catch (e: any) {
      setError(e.message ?? 'Valuation failed');
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorState message="Validation queue could not be loaded." onRetry={() => query.refetch()} />;

  const rows = query.data?.items ?? [];

  if (!rows.length) return (
    <EmptyState title="Validation queue is clear" body="Assets awaiting custodian verification or valuation will appear here." />
  );

  return (
    <div className="space-y-3">
      {rows.map((asset) => {
        const needsValuation = asset.ledgerState === 'AWAITING_VALUATION';
        const tone = needsValuation ? 'blue' : 'amber';
        return (
          <Card key={asset.assetId} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-semibold font-mono text-sm">{asset.assetId}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {asset.originatorParticipantId} · {inr(Number(asset.faceValueMinor))}
                </p>
                <div className="mt-3">
                  <Badge tone={tone}>{asset.ledgerState.replaceAll('_', ' ')}</Badge>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {asset.documents?.[0] && (
                  <Button size="sm" variant="secondary" onClick={() => openPdf(asset.documents![0].id)}>
                    View PDF
                  </Button>
                )}
                {needsValuation ? (
                  <Button size="sm" onClick={() => openValuate(asset)}>Valuate</Button>
                ) : (
                  <Button size="sm" onClick={() => setVerifying(asset)}>Verify</Button>
                )}
              </div>
            </div>
          </Card>
        );
      })}

      {/* ── Verification modal ── */}
      <Modal open={!!verifying} onClose={closeVerify} title="Custodian verification">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Confirm all three checks pass for <strong>{verifying?.assetId}</strong>.
            </p>
            {verifying?.documents?.[0] && (
              <Button size="sm" variant="secondary" onClick={() => openPdf(verifying.documents![0].id)}>
                View submitted PDF
              </Button>
            )}
          </div>
          <ul className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
            <li className="flex items-center gap-2">
              <span className="text-teal-600">✓</span>
              <span>Invoice details match the submitted document</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="text-teal-600">✓</span>
              <span>
                {verifying?.assetTypeCode === 'MUNICIPAL_BOND'
                  ? 'Issuance documents match the submitted claim'
                  : 'Payer (Tata Motors) acknowledgement confirmed on ledger'}
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className="text-teal-600">✓</span>
              <span>Asset is eligible for Citi custody &amp; financing</span>
            </li>
          </ul>
          <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-500">
            <strong>Asset state:</strong> {verifying?.ledgerState ? verifying.ledgerState.replaceAll('_', ' ') : '—'} &nbsp;·&nbsp;
            <strong>Ledger version:</strong> {verifying?.ledgerVersion ?? '—'}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-3">
            <Button onClick={() => verify(true)} disabled={busy}>All checks passed</Button>
            <Button variant="danger" onClick={() => verify(false)} disabled={busy}>Fail verification</Button>
          </div>
        </div>
      </Modal>

      {/* ── Valuation modal ── */}
      <Modal open={!!valuating} onClose={closeValuate} title="Submit valuation offer">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Submit Citi's financing valuation for <strong>{valuating?.assetId}</strong>.
            Face value: <strong>{inr(Number(valuating?.faceValueMinor ?? 0))}</strong>
          </p>
          <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-500">
            <strong>Asset state:</strong> {valuating?.ledgerState ? valuating.ledgerState.replaceAll('_', ' ') : '—'} &nbsp;·&nbsp;
            <strong>Ledger version:</strong> {valuating?.ledgerVersion ?? '—'}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label="Valuation amount (₹)"
                type="text"
                value={valFields.amountMinor}
                onChange={(e) => setValFields({ ...valFields, amountMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                {valuating?.assetTypeCode === 'MUNICIPAL_BOND'
                  ? 'A bond valuation is independent of face value.'
                  : 'Must be less than face value.'}
              </p>
            </div>
            <Input
              label="Min units"
              type="text"
              value={valFields.minUnits}
              onChange={(e) => setValFields({ ...valFields, minUnits: e.target.value })}
            />
            <Input
              label="Max units"
              type="text"
              value={valFields.maxUnits}
              onChange={(e) => setValFields({ ...valFields, maxUnits: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Unit price (₹)"
                type="text"
                value={valFields.unitPriceMinor}
                onChange={(e) => setValFields({ ...valFields, unitPriceMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                maxUnits × unitPrice must ≤ amountMinor
              </p>
            </div>
          </div>

          {valuating?.assetTypeCode === 'MUNICIPAL_BOND' && (
            <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-600">Coupon terms (required for a bond)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Project value (₹)"
                  type="text"
                  value={valFields.projectValueMinor}
                  onChange={(e) => setValFields({ ...valFields, projectValueMinor: e.target.value })}
                />
                <Input
                  label="Annual coupon rate (bps)"
                  type="text"
                  value={valFields.annualCouponBps}
                  onChange={(e) => setValFields({ ...valFields, annualCouponBps: e.target.value })}
                />
                <Input
                  label="Payments per year"
                  type="text"
                  value={valFields.paymentsPerYear}
                  onChange={(e) => setValFields({ ...valFields, paymentsPerYear: e.target.value })}
                />
                <Input
                  label="Collection account"
                  type="text"
                  value={valFields.collectionAccount}
                  onChange={(e) => setValFields({ ...valFields, collectionAccount: e.target.value })}
                />
              </div>
              <p className="text-xs text-slate-400">800 bps = 8% annual coupon, paid semi-annually by default.</p>
            </div>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={closeValuate} disabled={busy}>Cancel</Button>
            <Button onClick={valuate} disabled={busy}>Submit valuation</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
