import { PrivacyNotice } from '../../hotel-reservations/components/ContactFields';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Mail, LockKeyhole, CircleHelp } from 'lucide-react';
import { api, send, resetSessionTo } from '../../../services/client';
import { notify } from '../../../lib/toast';
import type { User } from '../../../types/models';
import { ErrorBox, Modal } from '../../../components/ui/common';
import { DemoVerificationEmail } from '../components/DemoVerificationEmail';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const birthdayControl = '!min-h-[44px] !w-full !rounded-lg !border !border-[#d4c4b0] !bg-white !px-3 !py-2 !font-sans !text-sm !text-[#1e2d4a] focus:!border-[#1e2d4a] focus:!outline-none focus:!ring-2 focus:!ring-[#1e2d4a]/20';
function birthdayDays(month: number, year: number) {
  if (!month) return 31;
  if (month !== 2) return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return year > 0 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
}
function isFutureBirthday(birthday: string) {
  return birthday > new Date().toISOString().slice(0, 10);
}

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

export function AuthPage({ register = false }: { register?: boolean }) {
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [verificationLink, setVerificationLink] = useState(''),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState(''),
    [showPassword, setShowPassword] = useState(false),
    [remember, setRemember] = useState(true),
    [demoOpen, setDemoOpen] = useState(false),
    [pendingRegistration, setPendingRegistration] = useState<Record<string, FormDataEntryValue> | null>(null),
    [consentChecked, setConsentChecked] = useState(false),
    [birthMonth, setBirthMonth] = useState(''),
    [birthDay, setBirthDay] = useState(''),
    [birthYear, setBirthYear] = useState(''),
    [demoEmail, setDemoEmail] = useState(false);

  const yearNumber = Number(birthYear);
  const monthNumber = Number(birthMonth);
  const daysInMonth = birthdayDays(monthNumber, yearNumber);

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
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (register) {
      if (String(fields.password ?? password) !== String(fields.confirm_password ?? confirm)) {
        setError('Passwords do not match.');
        return;
      }
      if (birthMonth || birthDay || birthYear) {
        if (!birthMonth || !birthDay || !/^\d{4}$/.test(birthYear) || yearNumber < 1900 || Number(birthDay) > daysInMonth) {
          setError('Complete your birthday with a valid month, day, and four-digit year, or leave it blank.');
          return;
        }
        const birthday = `${birthYear}-${birthMonth.padStart(2, '0')}-${birthDay.padStart(2, '0')}`;
        if (isFutureBirthday(birthday)) {
          setError('Date of birth cannot be in the future.');
          return;
        }
        fields.date_of_birth = birthday;
      }
      setError('');
      setConsentChecked(false);
      setPendingRegistration(fields);
      return;
    }
    await createOrSignIn(fields);
  }

  async function createOrSignIn(fields: Record<string, FormDataEntryValue>, accepted = false) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const submittedEmail = String(fields.email ?? email);
      const submittedPassword = String(fields.password ?? password);
      const submittedConfirm = String(fields.confirm_password ?? confirm);
      const submittedPhone = register
        ? `+63${String(fields.phone_number ?? '').replace(/\s/g, '').replace(/^0/, '')}`
        : undefined;
      if (register && submittedPassword !== submittedConfirm) {
        setError('Passwords do not match.');
        return;
      }
      notify.loading(register ? 'Creating account…' : 'Signing in…', 'auth');
      const result = await api<{ user?: User; message?: string; verify_link?: string; email_delivery?: string }>(
        `/auth/${register ? 'register' : 'login'}`,
        send('POST', {
          ...fields,
          email: submittedEmail,
          ...(register ? { password: submittedPassword, confirm_password: submittedConfirm, phone_number: submittedPhone, privacy_agreement: accepted } : { password: submittedPassword, remember_me: remember }),
        }),
      );
      if (register) {
        setPendingRegistration(null);
        setEmail(submittedEmail);
        setSuccess(result.message ?? 'Account created. Check your email to verify it.');
        setVerificationLink(result.verify_link ?? '');
        setDemoEmail(result.email_delivery === 'console');
        notify.success(result.message ?? 'Account created. Check your email to verify it.', 'auth');
      } else if (result.user) {
        notify.dismiss('auth');
        // Full reload: drop any prior session state before the new role's UI mounts.
        localStorage.removeItem('booking-return');
        resetSessionTo(result.user.role === 'admin' ? '/admin' : result.user.role === 'customer' ? '/rooms' : '/overview');
      }
    } catch (e) {
      if (register) {
        notify.dismiss('auth');
        setError((e as Error).message);
      } else {
        notify.error((e as Error).message, 'auth');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`relative z-[1] ${register ? 'w-[min(100%,400px)]' : 'w-[min(100%,390px)]'}`}>
      {register && pendingRegistration && <Modal title="Privacy and account consent" className="!max-w-[560px] !p-5 sm:!p-7" onClose={() => setPendingRegistration(null)}>
        <ErrorBox message={error} />
        <p className="mb-5 font-sans text-sm leading-6 text-[#40506b]">Review the notice, then choose whether to create your account.</p>
        <PrivacyNotice consent />
        <label className={`mt-5 flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-sans text-sm leading-6 text-[#1e2d4a] transition-colors focus-within:ring-2 focus-within:ring-[#1e2d4a]/25 ${consentChecked ? 'border-[#1e2d4a] bg-[#f4f1ec]' : 'border-[#d4c4b0] bg-white'}`}>
          <input type="checkbox" checked={consentChecked} onChange={(event) => setConsentChecked(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1e2d4a]" />
          <span>I have read the privacy notice and agree to the use of my information to create and manage my account.</span>
        </label>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11 sm:min-w-24" onClick={() => setPendingRegistration(null)} disabled={busy}>Cancel</Button>
          <Button type="button" className="min-h-11" disabled={!consentChecked || busy} onClick={() => void createOrSignIn(pendingRegistration, true)}>{busy ? 'Creating account…' : 'Agree and create account'}</Button>
        </div>
      </Modal>}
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
            <h1 className="mt-1 font-sans text-[27px] font-normal leading-tight text-[#1e2d4a]">Welcome back!</h1>
            <p className="mt-2 font-sans text-xs text-[#5a6578]">Sign in to manage stays, dining, and bookings.</p>
          </>}
        </div>
      </>
      <div>
        <ErrorBox message={error} />
        {register && success && demoEmail && verificationLink && <DemoVerificationEmail recipient={email} link={verificationLink} />}
        {register && success && !demoEmail && <p className="mt-2 text-center text-sm text-[#1e2d4a]">Didn’t receive the email? <Link className="underline underline-offset-2" to="/verify-email">Resend verification</Link></p>}
        {register && success && !demoEmail && verificationLink && <p className="text-center text-sm"><a className="underline" href={verificationLink}>Open the local verification link</a></p>}
        {!success && (
          <form onSubmit={submit} className={`flex flex-col ${register ? 'gap-1.5' : 'gap-3'}`}>
            {register && (
              <div className={`grid ${register ? 'grid-cols-2 gap-x-2 gap-y-1.5' : 'grid-cols-2 gap-[18px] max-[500px]:grid-cols-1'}`}>
                <label className="flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a]">
                  First name
                  <input className={`${register ? '!min-h-[44px] !rounded-lg !border-[#d4c4b0] !bg-white' : '!min-h-[52px] !rounded-none !border-[#b08d57] !bg-[#f4f1ec]'} !border !px-3 !py-1 !font-sans !font-normal !text-[#1e2d4a]`} name="first_name" required maxLength={80} autoComplete="given-name" placeholder={register ? 'First Name' : undefined} />
                </label>
                <label className="flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a]">
                  Last name
                  <input className="!min-h-[44px] !rounded-lg !border !border-[#d4c4b0] !bg-white !px-3 !py-1 !font-sans !font-normal !text-[#1e2d4a]" name="last_name" required maxLength={80} autoComplete="family-name" placeholder="Last name" />
                </label>
                <label className="col-span-full flex flex-col gap-[7px] font-sans text-sm font-normal text-[#1e2d4a] max-[500px]:col-span-auto">
                  Phone number
                  <div className={`flex h-11 min-w-0 items-center overflow-hidden border ${register ? 'rounded-lg border-[#d4c4b0] bg-white' : 'border-[#b08d57] bg-[#f4f1ec]'} text-[#1e2d4a]`}><input
                    className="min-w-0 flex-1 !w-auto !min-h-0 !border-0 !bg-transparent !p-[10px_14px] !font-sans !font-normal !text-[#1e2d4a] focus:!outline-none [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:!text-[#1e2d4a] [&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#ffffff_inset]"
                    name="phone_number"
                    type="tel"
                    required

                    placeholder="0917 123 4567"
                    pattern="0[0-9 ]{9,14}"
                    title="Start with 0, e.g. 0917 123 4567"
                    minLength={11}
                    maxLength={15}
                    autoComplete="tel"
                  /></div>
                </label>
              </div>
            )}
            {register && <fieldset className="min-w-0 text-[#1e2d4a]">
              <legend className="mb-1.5 font-sans text-sm">Date of birth <span className="text-[#5a6578]">(optional)</span></legend>
              <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,.75fr)_minmax(0,1fr)] gap-2">
                <label className="min-w-0 text-xs text-[#5a6578]">Month
                  <select className={birthdayControl} value={birthMonth} onChange={(event) => { setBirthMonth(event.target.value); setBirthDay(''); }}>
                    <option value="">Month</option>
                    {months.map((month, index) => <option key={month} value={String(index + 1)}>{month}</option>)}
                  </select>
                </label>
                <label className="min-w-0 text-xs text-[#5a6578]">Day
                  <select className={birthdayControl} value={birthDay} onChange={(event) => setBirthDay(event.target.value)}>
                    <option value="">Day</option>
                    {Array.from({ length: daysInMonth }, (_, index) => <option key={index + 1} value={String(index + 1)}>{index + 1}</option>)}
                  </select>
                </label>
                <label className="min-w-0 text-xs text-[#5a6578]">Year
                  <input className={birthdayControl} value={birthYear} onChange={(event) => { setBirthYear(event.target.value.replace(/\D/g, '').slice(0, 4)); setBirthDay(''); }} inputMode="numeric" autoComplete="bday-year" placeholder="YYYY" maxLength={4} />
                </label>
              </div>
            </fieldset>}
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
                  placeholder={register ? 'Create a password' : 'Password'}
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
                      placeholder="Confirm password"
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
                <Link className="inline-flex items-center gap-1 text-xs text-[#1e2d4a] underline underline-offset-2" to="/forgot-password"><CircleHelp size={14} aria-hidden="true" />Forgot password?</Link>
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
                      setEmail({ guest: 'lance.crucis@laillustrada.test', hotel: 'hotel@laillustrada.test', restaurant: 'restaurant@laillustrada.test', admin: 'admin@laillustrada.test' }[role]);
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
