import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, Mail, Phone, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { api, send } from '../../../services/client';
import type { User } from '../../../types/models';
import { ErrorBox, Success } from '../../../components/ui/common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

function PasswordStrength({ password }: { password: string }) {
  const tests = [
    { label: '8+ characters', pass: password.length >= 8 },
    { label: 'Uppercase', pass: /[A-Z]/.test(password) },
    { label: 'Lowercase', pass: /[a-z]/.test(password) },
    { label: 'One digit', pass: /[0-9]/.test(password) },
    { label: 'Special', pass: /[^A-Za-z0-9]/.test(password) },
  ];
  const passed = tests.filter((t) => t.pass).length;
  if (!password) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        {tests.map((t) => (
          <span key={t.label} className={`h-1.5 flex-1 rounded-full transition-colors ${t.pass ? 'bg-gold' : 'bg-border'}`} />
        ))}
      </div>
      <p className={`text-xs ${passed === tests.length ? 'text-success' : 'text-muted'}`}>
        {passed === tests.length
          ? 'Strong password'
          : tests.filter((t) => !t.pass).map((t) => t.label).join(' · ')}
      </p>
    </div>
  );
}

function FieldWithIcon({
  label,
  icon,
  children,
  htmlFor,
}: {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gold">{icon}</span>
        {children}
      </div>
    </div>
  );
}

export function AuthPage({ register = false }: { register?: boolean }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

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
      const submittedPhone = register
        ? '+63 ' + String(fields.phone_number ?? '').replace(/^\+63\s*/, '').trim()
        : undefined;
      if (register && submittedPassword !== submittedConfirm) {
        setError('Passwords do not match.');
        setBusy(false);
        return;
      }
      const result = await api<{ user?: User; message?: string }>(
        `/auth/${register ? 'register' : 'login'}`,
        send('POST', {
          ...fields,
          email: submittedEmail,
          ...(register
            ? { password: submittedPassword, confirm_password: submittedConfirm, phone_number: submittedPhone }
            : { password: submittedPassword, remember_me: remember }),
        }),
      );
      if (register) {
        setSuccess(result.message ?? 'Account created. You can sign in now.');
      } else if (result.user) {
        setUser(result.user);
        navigate(location.state?.from ?? (result.user.role === 'customer' ? '/rooms' : '/overview'), {
          replace: true,
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-[1040px] overflow-hidden rounded-3xl border border-border-soft bg-white shadow-[0_24px_60px_rgba(30,45,74,0.12)] max-[820px]:rounded-2xl">
      {/* Brand panel */}
      <aside className="relative hidden min-h-[560px] flex-col justify-between bg-navy p-10 text-cream max-[820px]:hidden">
        <img
          className="absolute inset-0 h-full w-full object-cover opacity-25"
          src="/images/landing/hero-1280.webp"
          alt=""
          aria-hidden="true"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-navy-deep/90 via-navy/85 to-navy/70" aria-hidden="true" />
        <div className="relative">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-soft">La Illustrada</p>
          <p className="mt-1 text-sm font-medium text-cream/80">Hotel & Restaurant</p>
        </div>
        <div className="relative space-y-3">
          <h2 className="text-3xl font-semibold leading-tight text-white">
            {register ? 'Join us for stays and dining' : 'Welcome back to your stay'}
          </h2>
          <p className="max-w-[280px] text-sm leading-relaxed text-cream/85">
            {register
              ? 'Create one account for room bookings, table reservations, and your reservation history.'
              : 'Manage bookings, tables, and profile details in one place.'}
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-cream/90">
            <li className="flex items-center gap-2"><Sparkles size={15} className="text-gold-soft" /> Instant confirmation</li>
            <li className="flex items-center gap-2"><ShieldCheck size={15} className="text-gold-soft" /> Secure account access</li>
            <li className="flex items-center gap-2"><KeyRound size={15} className="text-gold-soft" /> Rooms and tables, one login</li>
          </ul>
        </div>
        <p className="relative text-xs text-cream/60">Tagaytay · Boutique hotel & restaurant</p>
      </aside>

      {/* Form panel */}
      <div className="flex flex-col justify-center p-8 max-[640px]:p-5">
        <div className="mx-auto w-full max-w-[400px]">
          <div className="mb-6 text-center">
            <img
              className="mx-auto mb-4 w-16"
              src="/images/login%20elements/logo%20title%20white%20navbar.png"
              alt="La Illustrada Hotel"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            {register ? (
              <>
                <h1 className="text-2xl font-semibold tracking-tight text-navy">Create your account</h1>
                <p className="mt-1.5 text-sm text-muted">Takes less than a minute.</p>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-semibold tracking-tight text-navy">Welcome back</h1>
                <p className="mt-1.5 text-sm text-muted">Sign in to manage stays and dining.</p>
              </>
            )}
          </div>

          <Card className="border-border-soft shadow-none">
            <CardContent className="p-6 pt-6">
              <ErrorBox message={error} />
              {success && <Success message={success} />}

              {!success && (
                <form onSubmit={submit} className="space-y-4">
                  {register && (
                    <div className="grid grid-cols-2 gap-3">
                      <FieldWithIcon label="First name" icon={<UserRound size={15} />} htmlFor="first_name">
                        <Input
                          id="first_name"
                          name="first_name"
                          required
                          maxLength={80}
                          autoComplete="given-name"
                          placeholder="Kath"
                          className="pl-10"
                        />
                      </FieldWithIcon>
                      <FieldWithIcon label="Last name" icon={<UserRound size={15} />} htmlFor="last_name">
                        <Input
                          id="last_name"
                          name="last_name"
                          required
                          maxLength={80}
                          autoComplete="family-name"
                          placeholder="Batioco"
                          className="pl-10"
                        />
                      </FieldWithIcon>
                      <div className="col-span-full">
                        <FieldWithIcon label="Phone number" icon={<Phone size={15} />} htmlFor="phone_number">
                          <div className="flex min-h-11 items-center overflow-hidden rounded-lg border border-input bg-white focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/15">
                            <span className="ml-3 select-none text-sm font-medium text-muted">+63</span>
                            <input
                              id="phone_number"
                              className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm text-ink outline-none"
                              name="phone_number"
                              type="tel"
                              required
                              defaultValue="917 123 4567"
                              placeholder="917 123 4567"
                              pattern="[0-9 ]{9,14}"
                              minLength={9}
                              maxLength={15}
                              autoComplete="tel"
                            />
                          </div>
                        </FieldWithIcon>
                      </div>
                    </div>
                  )}

                  {register && (
                    <FieldWithIcon label="Date of birth" icon={<UserRound size={15} />} htmlFor="date_of_birth">
                      <Input id="date_of_birth" type="date" name="date_of_birth" className="pl-10" />
                    </FieldWithIcon>
                  )}

                  <FieldWithIcon label="Email address" icon={<Mail size={15} />} htmlFor="email">
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => updateEmail(e.target.value)}
                      autoComplete="email"
                      className="pl-10"
                    />
                  </FieldWithIcon>

                  <FieldWithIcon label="Password" icon={<KeyRound size={15} />} htmlFor="password">
                    <div className="relative">
                      <Input
                        id="password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        value={password}
                        onChange={(e) => updatePassword(e.target.value)}
                        autoComplete={register ? 'new-password' : 'current-password'}
                        placeholder={register ? 'Create a password' : 'Enter your password'}
                        className="pl-10 pr-11"
                      />
                      <button
                        type="button"
                        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-2 text-muted hover:bg-cream hover:text-navy"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </FieldWithIcon>

                  {register && <PasswordStrength password={password} />}

                  {register && (
                    <FieldWithIcon label="Confirm password" icon={<KeyRound size={15} />} htmlFor="confirm_password">
                      <div className="relative">
                        <Input
                          id="confirm_password"
                          name="confirm_password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          maxLength={128}
                          value={confirm}
                          onChange={(e) => setConfirm(e.target.value)}
                          autoComplete="new-password"
                          placeholder="Repeat password"
                          className="pl-10 pr-11"
                        />
                        <button
                          type="button"
                          className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-2 text-muted hover:bg-cream hover:text-navy"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </FieldWithIcon>
                  )}

                  {!register && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <label className="flex cursor-pointer items-center gap-2 text-ink">
                        <input
                          className="h-4 w-4 accent-gold"
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                        />
                        Remember me
                      </label>
                      <Link className="font-medium text-navy underline-offset-2 hover:underline" to="/forgot-password">
                        Forgot password?
                      </Link>
                    </div>
                  )}

                  <Button type="submit" className="w-full bg-gold text-white hover:bg-gold-hover" disabled={busy}>
                    {busy
                      ? register
                        ? 'Creating account…'
                        : 'Signing in…'
                      : register
                        ? 'Create account'
                        : 'Sign in'}
                    {!busy && <ArrowRight size={16} />}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {!register && !success && (
            <div className="mt-5 rounded-xl border border-border-soft bg-surface p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Badge variant="gold">Demo</Badge>
                One-click sign-in
              </div>
              <div className="flex flex-wrap gap-2">
                {(['guest', 'staff', 'admin'] as const).map((role) => (
                  <Button
                    key={role}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9"
                    onClick={() => {
                      setEmail(`${role}@example.com`);
                      setPassword('Prototype123!');
                      setError('');
                    }}
                  >
                    {role === 'guest' ? 'Guest' : role === 'staff' ? 'Staff' : 'Admin'}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-5 text-center text-sm text-muted">
            {success ? (
              <Link className="font-medium text-navy underline-offset-2 hover:underline" to="/login">
                Go to sign in
              </Link>
            ) : (
              <>
                {register ? 'Already have an account?' : 'New here?'}{' '}
                <Link
                  className="font-medium text-navy underline-offset-2 hover:underline"
                  to={register ? '/login' : '/register'}
                >
                  {register ? 'Sign in' : 'Create an account'}
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
