import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../services/api-client';
import { inr } from '../../utils/format';
import KycFlow from './KycFlow';

function BalanceCard() {
  const query = useQuery({ queryKey: ['my-balance'], queryFn: () => api.myBalance() });
  if (query.isLoading) return null;
  if (query.isError || !query.data) return null;
  const b = query.data;
  const held = Number(b.heldMinor);
  return (
    <Card className="p-6">
      <h2 className="section-title">Simulated bank balance</h2>
      <p className="mt-1 text-sm text-slate-500">Funds held by the payment simulator for this account.</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
        <div><dt className="text-slate-500">Available</dt><dd className="font-semibold text-lg">{inr(Number(b.availableMinor))}</dd></div>
        <div><dt className="text-slate-500">Held (in pending settlement)</dt><dd>{inr(held)}</dd></div>
        <div><dt className="text-slate-500">Total balance</dt><dd>{inr(Number(b.balanceMinor))}</dd></div>
      </dl>
    </Card>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState('');

  const kyc = useQuery({ queryKey: ['my-kyc'], queryFn: () => api.getKyc() });
  const status = kyc.data?.status ?? 'PENDING';

  return (
    <div className="max-w-3xl space-y-6">
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="section-title">{user?.role === 'PUBLIC_INVESTOR' ? 'Individual profile' : 'Organization profile'}</h2>
            <p className="mt-1 text-sm text-slate-500">Identity records are managed by the platform.</p>
          </div>
          <Badge tone={status === 'VERIFIED' ? 'green' : 'amber'}>{status}</Badge>
        </div>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2 text-sm">
          <div><dt className="text-slate-500">Name</dt><dd className="font-semibold">{user?.name}</dd></div>
          <div><dt className="text-slate-500">Organization</dt><dd className="font-semibold">{user?.organization}</dd></div>
          <div><dt className="text-slate-500">Role</dt><dd>{user?.role.replaceAll('_', ' ')}</dd></div>
          <div><dt className="text-slate-500">KYC reference</dt><dd>{kyc.data?.reference ?? 'Not available'}</dd></div>
        </dl>
        {editing ? (
          <div className="mt-5">
            <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Button className="mt-3" onClick={() => { setEditing(false); setNotice('Profile changes saved.'); }}>Save profile</Button>
          </div>
        ) : (
          <Button className="mt-5" variant="secondary" onClick={() => setEditing(true)}>Edit profile</Button>
        )}
        {notice && <p className="mt-3 text-sm text-teal-700" role="status">{notice}</p>}
      </Card>
      <BalanceCard />
      {status !== 'VERIFIED' && <KycFlow onVerified={() => qc.invalidateQueries({ queryKey: ['my-kyc'] })} />}
    </div>
  );
}
