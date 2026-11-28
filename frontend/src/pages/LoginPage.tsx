import { Navigate, Link } from 'react-router-dom';
import { Landmark } from 'lucide-react';
import LoginForm from '../features/auth/LoginForm';
import { useAuth } from '../contexts/AuthContext';
export default function LoginPage() { const { user, token, isReady } = useAuth(); if (isReady === false) return null; if (user && token) return <Navigate to="/dashboard" replace />; return <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><section className="w-full max-w-md card p-6"><div className="text-center mb-6"><Landmark className="mx-auto text-[#0F2A4A]" /><h1 className="mt-2 text-xl font-bold text-[#0F2A4A]">Welcome back</h1><p className="text-sm text-slate-500">Sign in to your workspace</p></div><LoginForm /><p className="mt-5 text-center text-xs text-slate-500">New here? <Link className="text-teal-700 font-semibold" to="/signup">Create an account</Link></p></section></main>; }
