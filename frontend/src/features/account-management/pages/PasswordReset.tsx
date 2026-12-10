import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, MailCheck, MailQuestion } from 'lucide-react';
import { api, send } from '../../../services/client';
import { ErrorBox, PageHeader } from '../../../components/ui/common';
import { DemoPasswordResetEmail, DemoVerificationEmail } from '../components/DemoVerificationEmail';
import { TurnstileWidget, turnstileReady } from '@/components/ui/turnstile';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetLink, setResetLink] = useState('');
  const [demoEmail, setDemoEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const verified = turnstileReady(turnstileToken);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verified) {
      setError('Complete the verification check before requesting a reset link.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    setResetLink('');
    try {
      const result = await api<{ message: string; reset_link?: string; email_delivery?: string }>(
        '/auth/forgot-password',
        send('POST', { email, turnstile_token: turnstileToken }),
      );
      setMessage(result.message);
      if (result.reset_link) setResetLink(result.reset_link);
      setDemoEmail(result.email_delivery === 'console');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      // Tokens are single-use: the next request needs a fresh check.
      setTurnstileToken(null);
      setTurnstileKey((key) => key + 1);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[600px] py-4 sm:py-8">
      <PageHeader title="Forgot your password?" />
      <div className="rounded-xl border border-[#d4c4b0] bg-white p-5 text-[#1e2d4a] sm:p-8">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f4f1ec] text-[#1e2d4a]">
          <KeyRound size={24} aria-hidden="true" />
        </div>
        <ErrorBox message={error} />
        {!message ? <>
          <p className="mb-6 text-sm leading-6 text-[#40506b]">Enter the email address for your account. We’ll help you choose a new password.</p>
          <form className="space-y-5" onSubmit={submit}>
            <label className="block text-sm font-medium text-[#1e2d4a]">Email address
              <input className="mt-1.5 !min-h-11 !w-full !rounded-lg !border !border-[#d4c4b0] !bg-white !px-3 !py-2 !text-sm focus:!border-[#1e2d4a] focus:!outline-none focus:!ring-2 focus:!ring-[#1e2d4a]/20" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <TurnstileWidget key={turnstileKey} onToken={setTurnstileToken} />
            <Button type="submit" className="w-full sm:w-auto" disabled={busy || !verified}>{busy ? 'Preparing link…' : 'Request reset link'}</Button>
          </form>
        </> : <>
          <p role="status" className="text-sm leading-6 text-[#40506b]">{message}</p>
          {resetLink && demoEmail && <DemoPasswordResetEmail recipient={email} link={resetLink} />}
          <Button type="button" variant="outline" className="mt-5" onClick={() => { setMessage(''); setResetLink(''); }}>Use another email</Button>
        </>}
        <div className="mt-7 border-t border-[#e8ded1] pt-5 text-sm"><Link className="text-[#1e2d4a] underline underline-offset-2" to="/login">Back to login</Link></div>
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
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token');
  const requestedToken = useRef<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(Boolean(token));
  const [email, setEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resendLink, setResendLink] = useState('');
  const [demoEmail, setDemoEmail] = useState(false);

  useEffect(() => {
    if (!token || requestedToken.current === token) return;
    requestedToken.current = token;
    api<{ message: string }>(`/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then((r) => setMessage(r.message))
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }, [token]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => navigate('/login', { replace: true }), 2000);
    return () => window.clearTimeout(timer);
  }, [message, navigate]);

  async function resend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setResendMessage('');
    setResendLink('');
    setBusy(true);
    try {
      const result = await api<{ message: string; verify_link?: string; email_delivery?: string }>(
        '/auth/resend-verification',
        send('POST', { email }),
      );
      setResendMessage(result.message);
      if (result.verify_link) setResendLink(result.verify_link);
      setDemoEmail(result.email_delivery === 'console');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[600px] py-4 sm:py-8">
      <PageHeader title={message ? 'Email verified' : 'Verify your email'} />
      <div className="rounded-xl border border-[#d4c4b0] bg-white p-5 text-[#1e2d4a] sm:p-8">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f4f1ec] text-[#1e2d4a]">
          {message ? <MailCheck size={24} aria-hidden="true" /> : <MailQuestion size={24} aria-hidden="true" />}
        </div>
        <ErrorBox message={error} />
        {busy && <p role="status" className="text-sm text-[#40506b]">Checking your verification link…</p>}
        {message && <div className="space-y-5">
          <p role="status" className="text-base leading-relaxed">{message}</p>
          <p className="text-sm leading-relaxed text-[#40506b]">Your account is ready. Redirecting to login…</p>
          <Button asChild><Link to="/login">Continue to login</Link></Button>
        </div>}
        {!message && !busy && <>
          <p className="mb-5 text-sm leading-relaxed text-[#40506b]">{token ? 'That link could not be verified. Enter your email to request a fresh link.' : 'Enter the email you used to register to request a new verification link.'}</p>
          <form className="space-y-4" onSubmit={resend}>
            <label className="block text-sm font-medium text-[#1e2d4a]">Email address
              <input className="mt-1.5 !min-h-11 !w-full !rounded-lg !border !border-[#d4c4b0] !bg-white !px-3 !py-2 !text-sm focus:!border-[#1e2d4a] focus:!outline-none focus:!ring-2 focus:!ring-[#1e2d4a]/20" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <Button type="submit" disabled={busy} className="w-full sm:w-auto">Request verification link</Button>
          </form>
        </>}
        {resendMessage && <p role="status" className="mt-5 text-sm leading-relaxed text-[#40506b]">{resendMessage}</p>}
        {resendLink && demoEmail && <DemoVerificationEmail recipient={email} link={resendLink} />}
        {resendLink && !demoEmail && <p className="mt-4 text-sm"><a className="underline underline-offset-2" href={resendLink}>Open the local verification link</a></p>}
        <div className="mt-7 border-t border-[#e8ded1] pt-5 text-sm"><Link className="text-[#1e2d4a] underline underline-offset-2" to="/login">Back to login</Link></div>
      </div>
    </div>
  );
}
