import { useState } from 'react';
import { Link } from 'react-router-dom';
import AccountTypeSelector, { type AccountType } from '../features/auth/AccountTypeSelector';
import IndividualSignup from '../features/auth/IndividualSignup';
import OrgSignup from '../features/auth/OrgSignup';

export default function SignupPage() {
  const [type, setType] = useState<AccountType | null>(null);

  return (
    <main className="signup">
      <div className="signup-brand">
        <span className="login-wordmark">
          <img src="/logo.svg" alt="" width={30} height={30} aria-hidden="true" />
          Harvey
        </span>
        <span className="login-tagline">Trusted asset &amp; settlement rail</span>
      </div>

      <section className="signup-sheet">
        <h1>Create your account</h1>
        <p>Choose who you are signing up as. Both account types can hold and transfer assets.</p>

        <div className="mt-6">
          <AccountTypeSelector value={type} onChange={setType} />
        </div>

        {type && (
          <div className="signup-form">
            {type === 'individual' ? <IndividualSignup /> : <OrgSignup />}
          </div>
        )}

        {!type && (
          <p className="mt-5 text-xs text-slate-500">Choose an account type to continue.</p>
        )}
      </section>

      <p className="signup-foot">
        Already have an account?{' '}
        <Link className="signup-signin font-medium hover:underline" to="/login">
          Sign in
        </Link>
      </p>
    </main>
  );
}
