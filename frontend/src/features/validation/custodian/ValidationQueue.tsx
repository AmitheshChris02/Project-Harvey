import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton } from '../../../components/ui';
import { api } from '../../../services/api-client';
import { inr } from '../../../utils/format';

type QueueItem = {
  assetId: string;
  assetTypeCode: string;
  ledgerState: string;
  ledgerVersion: string;
  faceValueMinor: string;
  currency: string;
  originatorParticipantId: string;
};

type ValuationFields = {
  amountMinor: string;
  minUnits: string;
  maxUnits: string;
  unitPriceMinor: string;
};

const DEFAULT_VALUATION: ValuationFields = {
  amountMinor: '',
  minUnits: '1',
  maxUnits: '100',
  unitPriceMinor: '',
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

  const openValuate = (asset: QueueItem) => {
    const face = Number(asset.faceValueMinor);
    // Default: valuate at 90% of face, 100 units, unit price = amount / units
    const amount = Math.floor(face * 0.9);
    const units = 100;
    const unitPrice = Math.floor(amount / units);
    setValFields({
      amountMinor: String(amount),
      minUnits: '1',
      maxUnits: String(units),
      unitPriceMinor: String(unitPrice),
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
    // Validate inputs
    if (!valFields.amountMinor || !valFields.unitPriceMinor) {
      setError('Enter amount and unit price.');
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
                  {asset.originatorParticipantId} · {inr(Number(asset.faceValueMinor) / 100)}
                </p>
                <div className="mt-3">
                  <Badge tone={tone}>{asset.ledgerState.replaceAll('_', ' ')}</Badge>
                </div>
              </div>
              {needsValuation ? (
                <Button size="sm" onClick={() => openValuate(asset)}>Valuate</Button>
              ) : (
                <Button size="sm" onClick={() => setVerifying(asset)}>Verify</Button>
              )}
            </div>
          </Card>
        );
      })}

      {/* ── Verification modal ── */}
      <Modal open={!!verifying} onClose={closeVerify} title="Custodian verification">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Confirm all three checks pass for <strong>{verifying?.assetId}</strong>.
          </p>
          <ul className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
            <li className="flex items-center gap-2">
              <span className="text-teal-600">✓</span>
              <span>Invoice details match the submitted document</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="text-teal-600">✓</span>
              <span>Payer (Tata Motors) acknowledgement confirmed on ledger</span>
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
            Face value: <strong>{inr(Number(valuating?.faceValueMinor ?? 0) / 100)}</strong>
          </p>
          <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-500">
            <strong>Asset state:</strong> {valuating?.ledgerState ? valuating.ledgerState.replaceAll('_', ' ') : '—'} &nbsp;·&nbsp;
            <strong>Ledger version:</strong> {valuating?.ledgerVersion ?? '—'}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label="Valuation amount (paise)"
                type="text"
                value={valFields.amountMinor}
                onChange={(e) => setValFields({ ...valFields, amountMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                Must be less than face value. e.g. 65250000 = ₹6,52,500.00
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
                label="Unit price (paise)"
                type="text"
                value={valFields.unitPriceMinor}
                onChange={(e) => setValFields({ ...valFields, unitPriceMinor: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-400">
                maxUnits × unitPrice must ≤ amountMinor
              </p>
            </div>
          </div>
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
