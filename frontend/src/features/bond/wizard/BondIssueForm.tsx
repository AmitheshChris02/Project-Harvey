import { useState } from 'react';
import { Button, Card, Input } from '../../../components/ui';
import { api } from '../../../services/api-client';

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const todayPlus = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function BondIssueForm({ onIssued }: { onIssued: (submissionId: string, assetId: string) => void }) {
  const [issuanceReference, setIssuanceReference] = useState('CITY-2026-01');
  const [description, setDescription] = useState('Chennai water supply upgrade project — municipal bond issuance.');
  const [faceValue, setFaceValue] = useState('100000000');
  const [issueDate, setIssueDate] = useState(todayPlus(0));
  const [maturityDate, setMaturityDate] = useState(todayPlus(365));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const ref = issuanceReference.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-');
      const documentHash = await sha256Hex(`${ref}:${description}`);
      const result = await api.issueBond({
        issuanceReference: ref, documentHash, faceValueMinor: faceValue,
        currency: 'INR', issueDate, maturityDate, definitionVersion: 1,
      });
      onIssued(result.submissionId, result.assetId);
    } catch (e: any) {
      setError(e.message ?? 'Bond issuance failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 space-y-4">
      <div>
        <h3 className="font-semibold">Issue a municipal bond</h3>
        <p className="mt-1 text-sm text-slate-500">
          Register the bond issuance on Drunix. Once registered, it follows the same custodian
          verification, Citi valuation, and distribution flow as an invoice.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Issuance reference"
          value={issuanceReference}
          onChange={(e) => setIssuanceReference(e.target.value)}
        />
        <Input
          label="Face value (₹)"
          type="text"
          value={faceValue}
          onChange={(e) => setFaceValue(e.target.value)}
        />
        <Input
          label="Issue date"
          type="date"
          value={issueDate}
          onChange={(e) => setIssueDate(e.target.value)}
        />
        <Input
          label="Maturity date"
          type="date"
          value={maturityDate}
          onChange={(e) => setMaturityDate(e.target.value)}
        />
        <div className="sm:col-span-2">
          <Input
            label="Project / issuance description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-400">
            Hashed and anchored on Drunix as the issuance document reference.
          </p>
        </div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={submit} loading={busy}>Issue bond on Drunix</Button>
      </div>
    </Card>
  );
}
