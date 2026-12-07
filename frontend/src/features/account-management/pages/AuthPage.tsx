import { PrivacyNotice } from '../../hotel-reservations/components/ContactFields';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Mail, LockKeyhole } from 'lucide-react';
import { api, send, resetSessionTo } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success } from '../../../components/ui/common';

function PasswordStrength({ password }: { password: string }) {
  const tests = [
    { label: '8+ characters', pass: password.length >= 8 },
    { label: 'Uppercase letter', pass: /[A-Z]/.test(password) },
    { label: 'Lowercase letter', pass: /[a-z]/.test(password) },
    { label: 'One digit', pass: /[0-9]/.test(password) },
    { label: 'Special character', pass: /[^A-Za-z0-9]/.test(password) },
  ];
  const passed = tests.filter((t) => t.pass).length;
  if (!password) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
              className={`h-1 flex-1 rounded-sm ${passed === tests.length ? 'bg-success' : n <= passed ? 'bg-danger' : 'bg-border'}`}
          />
        ))}
      </div>
      <small className={passed === tests.length ? 'text-success' : 'text-danger'}>{tests.filter((t) => !t.pass).map((t) => t.label).join(' · ') || 'Strong password'}</small>
    </div>
  );
}

const STAFF_ONLY_PATH = /^\/(overview|walk-in|manage|staff|admin)(\/|$)/;

/** Guests never inherit a prior staff `from` after logout; staff still return to it when allowed. */
function postLoginPath(role: string, from: unknown): string {
  // Admin always lands on the command panel unless returning inside /admin.
  if (role === 'admin') {
    if (typeof from === 'string' && from.startsWith('/admin')) return from;
    return '/admin';
  }
  const home = role === 'customer' ? '/rooms' : '/overview';
  if (typeof from !== 'string' || !/^\/(rooms|dining|payment|reservations|profile|overview|walk-in|staff|admin)([/?]|$)/.test(from) || from.includes('\\')) return home;
  if (role === 'customer' && (STAFF_ONLY_PATH.test(from) || from.startsWith('/admin'))) return home;
  if (from.startsWith('/admin')) return home;
  return from;
}

export function AuthPage({ register = false }: { register?: boolean }) {
  const location = useLocation();
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [verificationLink, setVerificationLink] = useState(''),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState(''),
    [showPassword, setShowPassword] = useState(false),
    [remember, setRemember] = useState(true),
    [demoOpen, setDemoOpen] = useState(false);

  function updateEmail(value: string) {
    setEmail(value);
    if (error) setError('');
  }

  function updatePassword(value: string) {
    setPassword(value);
    if (error) setError('');
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      const submittedEmail = String(fields.email ?? email);
      const submittedPassword = String(fields.password ?? password);
      const submittedConfirm = String(fields.confirm_password ?? confirm);
      const submittedPhone = register ? String(fields.phone_number ?? '').trim() : undefined;
      if (register && submittedPassword !== submittedConfirm) {
        setError('Passwords do not match.');
        setBusy(false);
        return;
      }
      const result = await api<{ user?: User; message?: string; verify_link?: string }>(
        `/auth/${register ? 'register' : 'login'}`,
        send('POST', {
          ...fields,
          email: submittedEmail,
          ...(register ? { password: submittedPassword, confirm_password: submittedConfirm, phone_number: submittedPhone } : { password: submittedPassword, remember_me: remember }),
        }),
      );
      if (register) {
        setSuccess(result.message ?? 'Account created. Check your email to verify it.');
        setVerificationLink(result.verify_link ?? '');
      } else if (result.user) {
        // Full reload: drop any prior session state before the new role's UI mounts.
        const destination = postLoginPath(result.user.role, location.state?.from ?? localStorage.getItem('booking-return'));
        localStorage.removeItem('booking-return');
        resetSessionTo(destination);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`relative z-[1] ${register ? 'w-[min(100%,400px)]' : 'w-[min(100%,390px)]'}`}>
      <>
        <div className={`${register ? 'mb-3' : 'mb-2'} text-center`}>

          <img className={`mx-auto block ${register ? 'w-[68px]' : 'w-[76px]'}`}
          src="/images/login%20elements/logo%20girl%20image.png"
          alt="" />

          <img className="mx-auto block w-[min(100%,280px)]"
          src="/images/login%20elements/logo%20title%20page.png"
          alt="La Illustrada Hotel" />

          {register ? <h1 className="mt-1 font-sans text-[19px] font-normal uppercase tracking-[.04em] text-[#1e2d4a]">Create your account</h1> : <>
            <div className="mt-1 flex items-center justify-center gap-2 font-sans text-base text-[#1e2d4a]"><i className="h-px w-10 bg-border" />HOTEL<i className="h-px w-10 bg-border" /></div>
            <h1 className="mt-1 font-sans text-[27px] font-normal leading-tight text-[#1e2d4a]">Welcome back</h1>
            <p className="mt-2 font-sans text-xs text-[#5a6578]">Sign in to manage stays, dining, and bookings.</p>
          </>}
        </div>
      </>
      <div>
        <ErrorBox message={error} />
        {success && <Success message={success} />}
        {verificationLink && <p className="text-center text-sm"><a className="underline" href={verificationLink}>Open the local verification link</a></p>}
        {!success && (
          <form onSubmit={submit} className={`flex flex-col ${register ? 'gap-1.5' : 'gap-3'}`}>
            {register && <PrivacyNotice />}
            {register && (
              <div className={`grid ${register ? 'grid-cols-2 gap-x-2 gap-y-1.5' : 'grid-cols-2 gap-[18px] max-[500px]:grid-cols-1'}`}>
                <label className="flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a]">
                  First name
                  <input className={`${register ? '!min-h-[36px] !rounded-lg !border-[#d4c4b0] !bg-white' : '!min-h-[52px] !rounded-none !border-[#b08d57] !bg-[#f4f1ec]'} !border !px-3 !py-1 !font-sans !font-normal !text-[#1e2d4a]`} name="first_name" required maxLength={80} autoComplete="given-name" placeholder={register ? 'First Name' : undefined} />
                </label>
                <label className="flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a]">
                  Last name
                  <input className={`${register ? '!min-h-[36px] !rounded-lg !border-[#d4c4b0] !bg-white' : '!min-h-[52px] !rounded-none !border-[#b08d57] !bg-[#f4f1ec]'} !border !px-3 !py-1 !font-sans !font-normal !text-[#1e2d4a]`} name="last_name" required maxLength={80} autoComplete="family-name" placeholder={register ? 'Last Name' : undefined} />
                </label>
                <label className="col-span-full flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a] max-[500px]:col-span-auto">
                  Phone number
                  <div className={`flex h-11 min-w-0 items-center overflow-hidden border ${register ? 'rounded-lg border-[#d4c4b0] bg-white' : 'border-[#b08d57] bg-[#f4f1ec]'} text-[#1e2d4a]`}><input
                    className="min-w-0 flex-1 !w-auto !min-h-0 !border-0 !bg-transparent !p-[10px_14px] !font-sans !font-normal !text-[#1e2d4a] focus:!outline-none [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:!text-[#1e2d4a] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#ffffff_inset]"
                    name="phone_number"
                    type="tel"
                    required

                    placeholder="+63 917 123 4567"
                    pattern="\+[1-9][0-9 ]{6,18}"
                    title="Include the country calling code"
                    minLength={8}
                    maxLength={20}
                    autoComplete="tel"
                  /></div>
                </label>
              </div>
            )}
            {register && <label className="flex flex-col gap-[7px] font-sans text-sm text-[#1e2d4a]">Date of birth<input className="!min-h-[44px] !rounded-lg !border !border-[#d4c4b0] !bg-white !px-4 !py-2 !font-sans !text-sm" type="date" name="date_of_birth" /></label>}
            <label className={`flex flex-col ${register ? 'gap-[5px]' : 'gap-2'} font-sans ${register ? 'text-sm' : 'text-base'} font-normal text-[#1e2d4a]`}>
              Email address
              <div className="flex h-11 min-w-0 items-center overflow-hidden rounded-lg border border-[#d4c4b0] bg-white text-[#b08d57]"><Mail className="ml-3 shrink-0" size={18} /><input
                className="min-w-0 flex-1 !w-auto !min-h-0 !border-0 !bg-transparent !p-[10px_14px] !font-sans !font-normal !text-[#1e2d4a] focus:!outline-none [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:!text-[#1e2d4a] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#ffffff_inset]"
                type="email"
                name="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => updateEmail(e.target.value)}
                autoComplete="email"
              /></div>
            </label>
            <label className={`flex flex-col ${register ? 'gap-[5px]' : 'gap-2'} font-sans ${register ? 'text-sm' : 'text-base'} font-normal text-[#1e2d4a]`}>
              Password
              <div className="relative h-11 w-full overflow-hidden rounded-lg border border-[#d4c4b0] bg-white">
                {!register && <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 text-[#b08d57]" size={18} aria-hidden="true" />}
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => updatePassword(e.target.value)}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  placeholder={register ? undefined : 'Password'}
                  className={`!min-h-0 !w-full !border-0 !bg-transparent !p-[10px_42px_10px_14px] !font-sans !font-normal !text-[#1e2d4a] focus:!outline-none ${register ? '' : '!pl-[44px]'} [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:!text-[#1e2d4a] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#ffffff_inset]`}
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
            {register && (
              <>
                <PasswordStrength password={password} />
                <label className="flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a]">
                  Confirm password
                  <div className={`relative h-11 w-full overflow-hidden border ${register ? 'rounded-lg border-[#d4c4b0] bg-white' : 'border-[#b08d57] bg-[#f4f1ec]'}`}>
                    {!register && <LockKeyhole className="absolute left-[15px] top-[13px] text-[#b08d57]" size={24} />}
                    <input
                      className="!min-h-0 !w-full !border-0 !bg-transparent !p-[10px_42px_10px_14px] !font-sans !font-normal !text-[#1e2d4a] focus:!outline-none [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:!text-[#1e2d4a] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#ffffff_inset]"
                      type={showPassword ? 'text' : 'password'}
                      name="confirm_password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password"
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
              </>
            )}
            {!register && (
              <div className="flex flex-wrap items-center justify-between gap-3 font-sans text-sm font-normal text-[#1e2d4a]">
                <label className="!m-0 !flex !flex-row !items-center !gap-2 !whitespace-nowrap !font-sans !text-sm !font-normal">
                  <input className="!m-0 !h-5 !min-h-0 !w-5 shrink-0 accent-[#b08d57]" type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
                </label>
                <Link className="text-xs text-[#1e2d4a] underline underline-offset-2" to="/forgot-password">Forgot password</Link>
              </div>
            )}
            <Button className="w-full font-sans text-lg" type="submit" disabled={busy}>
              {busy ? (register ? 'Creating account…' : 'Logging in…') : register ? 'Create account' : 'Login'}
            </Button>
          </form>
        )}
        {!register && !success && (
          <div className="fixed bottom-4 right-4 z-10 font-sans max-[600px]:bottom-3 max-[600px]:right-3">
            {demoOpen && (
              <div className="absolute bottom-14 right-0 grid w-40 gap-1 border border-[#d4c4b0] bg-white p-2 shadow-[0_12px_28px_rgba(30,45,74,.16)]" role="menu" aria-label="Choose a demo account">
                <span className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#8c8174]">Demo account</span>
                {(['guest', 'hotel', 'restaurant', 'admin'] as const).map((role) => (
                  <Button
                    key={role}
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-8 justify-start rounded px-2 text-left text-navy"
                    role="menuitem"
                    onClick={() => {
                      setEmail(`${role}@example.com`);
                      setPassword('Prototype123!');
                      setError('');
                      setDemoOpen(false);
                    }}
                  >
                    {role === 'guest' ? 'Guest' : role === 'hotel' ? 'Hotel desk' : role === 'restaurant' ? 'Restaurant desk' : 'Admin'}
                  </Button>
                ))}
              </div>
            )}
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="rounded-full bg-white/80 text-[11px] font-semibold text-[#6f665d] shadow-[0_8px_20px_rgba(30,45,74,.12)] hover:bg-white"
              aria-expanded={demoOpen}
              aria-haspopup="menu"
              aria-label="Choose a demo account"
              onClick={() => setDemoOpen((open) => !open)}
            >
              Demo
            </Button>
          </div>
        )}
        <p className="mt-3 text-center font-sans text-sm text-[#1e2d4a]">
          {success ? (
            <Link to="/login">Go to login</Link>
          ) : (
            <Link to={register ? '/login' : '/register'}>{register ? <>Already have an account? <span className="text-[#b08d57] underline underline-offset-2">Login</span></> : <>Don’t have an account? <span className="text-[#b08d57] underline underline-offset-2">Create an account</span></>}</Link>
          )}
        </p>
      </div>
    </div>
  );
};
