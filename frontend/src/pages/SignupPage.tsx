import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark } from 'lucide-react';
import AccountTypeSelector, { type AccountType } from '../features/auth/AccountTypeSelector';
import IndividualSignup from '../features/auth/IndividualSignup';
import OrgSignup from '../features/auth/OrgSignup';
export default function SignupPage() { const [type, setType] = useState<AccountType | null>(null); return <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><section className="w-full max-w-2xl card p-6"><div className="text-center mb-6"><Landmark className="mx-auto text-[#0F2A4A]" /><h1 className="mt-2 text-xl font-bold text-[#0F2A4A]">Create your account</h1></div><AccountTypeSelector value={type} onChange={setType} />{type && <div className="mt-6 max-w-md mx-auto">{type === 'individual' ? <IndividualSignup /> : <OrgSignup />}</div>}{!type && <p className="text-center text-xs text-slate-500 mt-5">Choose an account type to continue.</p>}<p className="mt-5 text-center text-xs text-slate-500">Already have an account? <Link className="text-teal-700 font-semibold" to="/login">Sign in</Link></p></section></main>; }
