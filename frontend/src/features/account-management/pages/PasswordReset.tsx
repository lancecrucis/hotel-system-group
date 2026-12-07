import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, CircleHelp } from 'lucide-react';
import { api, send } from '../../../services/client';
import { ErrorBox, PageHeader } from '../../../components/ui/common';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetLink, setResetLink] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setResetLink('');
    try {
      const result = await api<{ message: string; reset_link?: string }>(
        '/auth/forgot-password',
        send('POST', { email }),
      );
      setMessage(result.message);
      if (result.reset_link) setResetLink(result.reset_link);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[720px]">
      <PageHeader title="Forgot password" />
      <details className="mb-4 rounded-lg border border-border-soft bg-white px-4 py-3 text-sm text-muted">
        <summary className="flex cursor-pointer items-center gap-2 font-medium text-navy"><CircleHelp size={16} aria-hidden="true" />How does password reset work?</summary>
        <p className="mb-0 mt-2">Enter your account email. If it matches an account, we’ll send a reset link. Open the link and choose a new password.</p>
      </details>
      <div className="border border-[#d4c4b0] bg-[#ffffff] p-[26px] max-[500px]:p-[22px]">
        <ErrorBox message={error} />
        {message && <p className="text-[#5a6578]">{message}</p>}
        {resetLink && (
          <div className="mb-5 border border-[#d4c4b0] bg-[#f4f1ec] px-[15px] py-[13px] text-[13px]">
            <span>
              Dev link: <a href={resetLink}>Reset your password</a>
            </span>
          </div>
        )}
        <form className="flex flex-col gap-[18px]" onSubmit={submit}>
          <label>
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <Button disabled={busy}>
            {busy ? 'Sending link…' : 'Send reset link'}
          </Button>
        </form>
        <p>
          <Link to="/login">Back to login</Link>
        </p>
      </div>
    </div>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ message: string }>(
        '/auth/reset-password',
        send('POST', { token, password, confirm_password: confirm }),
      );
      setMessage(result.message);
      setDone(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[720px]">
      <PageHeader title="Reset password" />
      <div className="border border-[#d4c4b0] bg-[#ffffff] p-[26px] max-[500px]:p-[22px]">
        <ErrorBox message={error || (!token ? 'Reset link is missing or invalid.' : '')} />
        {done ? (
          <>
            {message && <p className="text-[#5a6578]">{message}</p>}
            <Button asChild><Link to="/login">Log in</Link></Button>
          </>
        ) : (
          <form className="flex flex-col gap-[18px]" onSubmit={submit}>
            <label>
              New password
              <div className="relative w-full">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-11"
                />
                <Button
                  type="button"
                  size="iconSm"
                  variant="ghost"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-muted hover:text-navy"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </Button>
              </div>
            </label>
            <label>
              Confirm password
              <input
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            <Button disabled={busy || !token}>{busy ? 'Updating…' : 'Reset password'}</Button>
          </form>
        )}
      </div>
    </div>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resendLink, setResendLink] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Missing verification token.');
      return;
    }
    setBusy(true);
    api<{ message: string }>(`/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then((r) => setMessage(r.message))
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }, [token]);

  async function resend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setResendMessage('');
    setResendLink('');
    setBusy(true);
    try {
      const result = await api<{ message: string; verify_link?: string }>(
        '/auth/resend-verification',
        send('POST', { email }),
      );
      setResendMessage(result.message);
      if (result.verify_link) setResendLink(result.verify_link);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[720px]">
      <PageHeader title="Verify email" />
      <div className="border border-[#d4c4b0] bg-[#ffffff] p-[26px] max-[500px]:p-[22px]">
        <ErrorBox message={error} />
        {busy && <p className="text-[#5a6578]">Verifying…</p>}
        {message && (
          <div className="flex flex-col gap-[18px]">
            <div className="mb-5 border border-[#d4c4b0] bg-[#f4f1ec] px-[15px] py-[13px] text-[13px]"><span>{message}</span></div>
          <Button asChild><Link to="/login">Log in</Link></Button>
          </div>
        )}
        {resendMessage && <p className="text-[#5a6578]">{resendMessage}</p>}
        {resendLink && (
          <div className="mb-5 border border-[#d4c4b0] bg-[#f4f1ec] px-[15px] py-[13px] text-[13px]">
            <span>
              Dev link: <a href={resendLink}>Verify now</a>
            </span>
          </div>
        )}
        {(error || (!token && !message)) && (
          <form className="flex flex-col gap-[18px]" onSubmit={resend}>
            <p className="text-[#5a6578]">Enter your email to receive a new verification link.</p>
            <label>
              Email address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <Button disabled={busy}>{busy ? 'Sending…' : 'Resend verification'}</Button>
          </form>
        )}
        <p>
          <Link to="/login">Back to login</Link>
        </p>
      </div>
    </div>
  );
}
