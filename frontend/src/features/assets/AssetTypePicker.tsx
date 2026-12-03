import { useNavigate } from 'react-router-dom';
import { Receipt, Landmark } from 'lucide-react';
import { Card } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';

type AssetTypeOption = {
  id: 'INVOICE' | 'MUNICIPAL_BOND';
  title: string;
  description: string;
  icon: React.ReactNode;
  to: string;
  roles: string[];
};

const OPTIONS: AssetTypeOption[] = [
  {
    id: 'INVOICE', title: 'Invoice', icon: <Receipt size={28} />,
    description: 'Tokenize a trade receivable — upload the invoice PDF, get it verified against GST IRP, and register it on Drunix.',
    to: '/invoices/new', roles: ['ORIGINATOR', 'NETWORK_ADMIN'],
  },
  {
    id: 'MUNICIPAL_BOND', title: 'Municipal Bond', icon: <Landmark size={28} />,
    description: 'Issue a municipal bond — register the issuance, get a custodian valuation with coupon terms, and distribute units.',
    to: '/bonds/new', roles: ['MUNICIPAL_ISSUER', 'NETWORK_ADMIN'],
  },
];

export default function AssetTypePicker() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const options = OPTIONS.filter((o) => !user?.role || o.roles.includes(user.role));

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">What type of asset do you want to tokenize?</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {options.map((o) => (
          <div key={o.id} role="button" tabIndex={0} onClick={() => navigate(o.to)}
            onKeyDown={(e) => { if (e.key === 'Enter') navigate(o.to); }}>
            <Card className="p-6 cursor-pointer hover:ring-1 hover:ring-teal-500 transition">
              <div className="flex items-start gap-4">
                <div className="rounded-lg bg-teal-50 p-3 text-teal-700">{o.icon}</div>
                <div>
                  <h3 className="font-semibold text-[#0F2A4A]">{o.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{o.description}</p>
                </div>
              </div>
            </Card>
          </div>
        ))}
      </div>
    </div>
  );
}
