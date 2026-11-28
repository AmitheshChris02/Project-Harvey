import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { loginSchema, type LoginInput } from './schemas';

const WINDOW = 15 * 60_000;
export default function LoginForm() {
  const { loginWithCredentials } = useAuth(); const navigate = useNavigate(); const location = useLocation();
  const [failures, setFailures] = useState<number[]>([]); const [now, setNow] = useState(Date.now()); const [error, setError] = useState('');
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const recent = failures.filter(x => now - x < WINDOW); const locked = recent.length >= 5; const seconds = locked ? Math.max(0, Math.ceil((WINDOW - (now - recent[0])) / 1000)) : 0;
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const submit = async (v: LoginInput) => { setError(''); try { const user = await loginWithCredentials(v.email, v.password); navigate((location.state as { from?: string } | null)?.from || (user.defaultWorkspace === 'marketplace' ? '/dashboard' : `/${user.defaultWorkspace}`), { replace: true }); } catch (e) { setFailures([...recent, Date.now()]); setError(e instanceof Error ? e.message : 'Unable to sign in'); } };
  return <form className="space-y-4" onSubmit={handleSubmit(submit)}><Input label="Email" type="email" error={errors.email?.message} {...register('email')} /><Input label="Password" type="password" passwordToggle error={errors.password?.message} {...register('password')} />{error && <p role="alert" className="text-xs text-red-600">{error}</p>}{locked && <p role="alert" className="text-xs text-red-600">Too many failed attempts. Try again in {seconds}s.</p>}<Button className="w-full" type="submit" loading={isSubmitting} disabled={locked}>Sign in</Button><Link className="block text-center text-xs text-teal-700" to="/forgot-password">Forgot password?</Link></form>;
}
