import { useState } from 'react';
import { Button, Input, Select } from '../../components/ui';
import { api } from '../../services/api-client';

export default function SendOfferForm({ assetId, ledgerVersion }: { assetId: string; ledgerVersion: string }) {
  const [route, setRoute] = useState<'PUBLIC' | 'DIRECT' | 'ALL_INSTITUTIONS'>('ALL_INSTITUTIONS');
  const [totalUnits, setTotalUnits] = useState('1');
  const [offeredUnits, setOfferedUnits] = useState('1');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const expiresAt = new Date(Date.now() + 3 * 24 * 3600_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  const submit = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const body: Record<string, unknown> = { route, expiresAt, expectedLedgerVersion: ledgerVersion };
      if (route === 'PUBLIC') { body.totalUnits = totalUnits; body.offeredUnits = offeredUnits; }
      await api.createFinancingRequest(assetId, body);
      setMessage('Financing request created successfully.');
    } catch (e: any) {
      setError(e.message ?? 'Failed to create financing request');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Select
        label="Route"
        value={route}
        onChange={(e) => setRoute(e.target.value as typeof route)}
        options={[
          { value: 'ALL_INSTITUTIONS', label: 'All institutions (shared board)' },
          { value: 'DIRECT', label: 'Direct (named institution)' },
          { value: 'PUBLIC', label: 'Public marketplace' },
        ]}
      />
      {route === 'PUBLIC' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Total units" type="number" min={1} value={totalUnits} onChange={(e) => setTotalUnits(e.target.value)} />
          <Input label="Offered units" type="number" min={1} value={offeredUnits} onChange={(e) => setOfferedUnits(e.target.value)} />
        </div>
      )}
      {message && <p className="text-sm text-teal-700">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button onClick={submit} disabled={busy}>Create financing request</Button>
    </div>
  );
}
