import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { loginSchema, type LoginInput } from './schemas';

const WINDOW = 15 * 60_000;

interface LoginFormProps {
  /** Prefills the slip when a demo identity is chosen. Remount to apply. */
  prefill?: LoginInput;
}

export default function LoginForm({ prefill }: LoginFormProps) {
  const { loginWithCredentials } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [failures, setFailures] = useState<number[]>([]);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const recent = failures.filter((x) => now - x < WINDOW);
  const locked = recent.length >= 5;
  const seconds = locked ? Math.max(0, Math.ceil((WINDOW - (now - recent[0])) / 1000)) : 0;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: prefill });

  const submit = async (v: LoginInput) => {
    setError('');
    try {
      const user = await loginWithCredentials(v.email, v.password);
      navigate(
        (location.state as { from?: string } | null)?.from ||
          (user.defaultWorkspace === 'marketplace' ? '/dashboard' : `/${user.defaultWorkspace}`),
        { replace: true },
      );
    } catch (e) {
      setFailures([...recent, Date.now()]);
      const message = e instanceof Error ? e.message : '';
      setError(
        /invalid|credential|password|unauthor/i.test(message)
          ? "That email and password don't match an account on this network. Check the details, or pick a demo identity below."
          : message || 'Unable to sign in. Check the details and try again.',
      );
    }
  };

  return (
    <form className="slip-form" onSubmit={handleSubmit(submit)}>
      <Input
        label="Work email"
        type="email"
        variant="ruled"
        autoComplete="email"
        placeholder="you@company.in"
        error={errors.email?.message}
        {...register('email')}
      />
      <Input
        label="Password"
        type="password"
        variant="ruled"
        passwordToggle
        autoComplete="current-password"
        placeholder="Your password"
        error={errors.password?.message}
        {...register('password')}
      />

      <div className="-mt-2 flex justify-end">
        <Link className="text-xs text-passbook hover:underline" to="/forgot-password">
          Forgot password?
        </Link>
      </div>

      {error && (
        <p role="alert" className="slip-error">
          {error}
        </p>
      )}

      {locked && (
        <p role="alert" className="slip-error">
          Too many failed attempts. Try again in {seconds}s.
        </p>
      )}

      <Button className="w-full" type="submit" loading={isSubmitting} disabled={locked}>
        Sign in
      </Button>
    </form>
  );
}
