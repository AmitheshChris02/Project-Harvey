import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import LoginForm from '../features/auth/LoginForm';
import { useAuth } from '../contexts/AuthContext';

const DEMO_PASSWORD = 'Password123';

/** Seeded accounts from the demo (npm run seed:demo). Choosing one fills the slip. */
const DEMO_IDENTITIES = [
  { org: 'SteelCo Pvt Ltd', role: 'Originator', email: 'steelco@harvey.demo' },
  { org: 'Tata Motors Ltd', role: 'Obligor', email: 'tata@harvey.demo' },
  { org: 'Citibank Operations', role: 'Citi Operations', email: 'citi@harvey.demo' },
  { org: 'Priya Capital', role: 'Investor', email: 'individual@harvey.demo' },
  { org: 'Arjun Capital', role: 'Investor', email: 'investor2@harvey.demo' },
  { org: 'Bharat Textiles Pvt Ltd', role: 'Originator', email: 'bharat@harvey.demo' },
  { org: 'HDFC Bank', role: 'Financier', email: 'hdfc@harvey.demo' },
  { org: 'Chennai Municipal Corporation', role: 'Municipal Issuer', email: 'chennai@harvey.demo' },
  { org: 'Harvey Network Operator', role: 'Network Admin', email: 'admin@harvey.demo' },
  { org: 'Reserve Bank Oversight', role: 'Regulator', email: 'regulator@harvey.demo' },
];

/** One receivable, from registration to settlement. */
const CHAIN = [
  {
    ref: 'INV-2026-0143',
    parties: 'SteelCo to Tata Motors',
    amount: '₹72,50,000',
    date: '04 Nov 2026',
    stamp: 'Registered',
    tone: 'neutral',
    hash: '0x7d4c…9f3a',
  },
  {
    ref: 'Endorsement',
    parties: 'SteelCo to Priya Capital',
    amount: '₹70,00,000',
    date: '12 Nov 2026',
    stamp: 'Verified',
    tone: '',
    hash: '0x2a91…c04e',
  },
  {
    ref: 'Settlement',
    parties: 'Priya Capital holds title',
    amount: '₹70,00,000',
    date: '12 Nov 2026',
    stamp: 'Settled',
    tone: '',
    hash: '0x9e13…7b62',
  },
];

export default function LoginPage() {
  const { user, token, isReady } = useAuth();
  const [prefill, setPrefill] = useState<{ email: string; password: string } | undefined>();

  if (isReady === false) return null;
  if (user && token) return <Navigate to="/dashboard" replace />;

  return (
    <main className="login">
      <section className="login-main">
        <div className="login-brand">
          <span className="login-wordmark">
            <img src="/logo.svg" alt="" width={30} height={30} aria-hidden="true" />
            Harvey
          </span>
          <span className="login-tagline">Trusted asset &amp; settlement rail</span>
        </div>

        <div className="login-hero">
          <h1>
            Who holds what,
            <br />
            and since when.
          </h1>
          <p className="login-lede">
            Harvey records trade receivables and municipal bonds on a permissioned ledger.
            Ownership becomes a matter of record instead of a matter of reconciliation.
          </p>

          <div className="chain" aria-label="Example chain of title">
            {CHAIN.map((entry) => (
              <div className="chain-entry" key={entry.ref}>
                <span className="chain-hash">{entry.hash}</span>
                <div className="chain-body">
                  <div className="chain-top">
                    <span className="chain-ref">{entry.ref}</span>
                    <span className={`stamp ${entry.tone}`}>{entry.stamp}</span>
                  </div>
                  <div className="chain-parties">{entry.parties}</div>
                  <div className="chain-foot">
                    <span className="chain-amount">{entry.amount}</span>
                    <span className="chain-date">{entry.date}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="chain-caption">
            Chain of title for INV-2026-0143, as recorded on the demo network.
          </p>
        </div>
      </section>

      <aside className="login-slip">
        <div className="slip-inner">
          <div className="slip-head">
            <h2>Sign in to your workspace</h2>
            <p>Your role decides which workspace opens and what you can act on.</p>
          </div>

          <nav className="segmented" aria-label="Authentication">
            <Link to="/login" aria-current="page">
              Sign in
            </Link>
            <Link to="/signup">Create account</Link>
          </nav>

          <LoginForm key={prefill?.email ?? 'blank'} prefill={prefill} />

          <div className="slip-demo">
            <span className="eyebrow">Demo identities</span>
            <div className="demo-grid">
              {DEMO_IDENTITIES.map((identity) => (
                <button
                  key={identity.email}
                  type="button"
                  className="demo-chip"
                  onClick={() => setPrefill({ email: identity.email, password: DEMO_PASSWORD })}
                  title={`Fill in ${identity.email}`}
                >
                  <b>{identity.org}</b>
                  <span>{identity.role}</span>
                </button>
              ))}
            </div>
            <p className="slip-foot">
              Click an identity to fill the form. Seeded accounts share the password {DEMO_PASSWORD}.
            </p>
          </div>
        </div>
      </aside>
    </main>
  );
}
