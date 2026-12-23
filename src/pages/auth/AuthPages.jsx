import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import LogoMark from '../../components/brand/LogoMark';
import Field, { inputClass } from '../../components/ui/Field';
import Button from '../../components/ui/Button';
import { api } from '../../lib/api';
import { destinationFor } from '../../lib/session';
import { useApp } from '../../context/AppContext';
import { PLANS, formatPkr } from '../../../shared/plans.js';

const TYPES = ['Retail shop', 'Wholesale', 'Supermarket', 'Grocery', 'Restaurant', 'Pharmacy', 'Distribution', 'Electronics', 'Services', 'Other'];
const COUNTRIES = ['Pakistan', 'United Arab Emirates', 'Saudi Arabia', 'United Kingdom', 'United States', 'Canada', 'Other'];

function AuthShell({ title, subtitle, children, wide = false }) {
  return (
    <div className="min-h-screen bg-[#F4F1EA] lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <aside className="hidden flex-col justify-between bg-[#0B1324] px-10 py-12 text-white lg:flex">
        <LogoMark light />
        <div>
          <p className="font-display text-4xl font-bold leading-tight">Complete control of your business.</p>
          <p className="mt-4 max-w-sm text-sm leading-6 text-slate-300">One account. One workspace. Sales, stock, and payments stay with the business that created them.</p>
        </div>
        <p className="text-xs text-slate-500">DukaanOS</p>
      </aside>
      <div className="flex items-center justify-center px-4 py-10">
        <div className={`w-full ${wide ? 'max-w-xl' : 'max-w-md'}`}>
          <div className="mb-6 lg:hidden"><LogoMark /></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h1 className="font-display text-2xl font-bold text-slate-950">{title}</h1>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FormNote({ tone = 'error', children }) {
  if (!children) return null;
  const toneClass = tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700';
  return <p className={`rounded-lg border px-3 py-2 text-sm ${toneClass}`}>{children}</p>;
}

export function SignInPage() {
  const { auth, refreshSession, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const requireSignIn = Boolean(location.state?.requireSignIn);
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const next = destinationFor(auth);
  if (!auth.checked) {
    return <AuthShell title="Sign in" subtitle="Checking whether this browser already has a session."><p className="text-sm text-slate-500">Checking your session…</p></AuthShell>;
  }
  if (auth.user && next && !requireSignIn) return <Navigate to={next} replace />;

  const onSubmit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const view = await api('/api/auth/login', { method: 'POST', body: form });
      const submitted = form.email.trim().toLowerCase();
      if (!view.user || view.user.email !== submitted) {
        await signOut();
        setError('Sign-in did not match the email you entered.');
        return;
      }
      const session = await refreshSession();
      if (session.user?.id !== view.user.id || session.organization?.id !== view.organization?.id) {
        await signOut();
        setError('The workspace did not match this account.');
        return;
      }
      const destination = destinationFor(session);
      if (!destination) {
        setError('Sign-in did not create a verified session.');
        return;
      }
      navigate(destination);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Use the business email you verified.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Business email" required>
          <input type="email" autoComplete="email" required className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password" required>
          <input type="password" autoComplete="current-password" required className={inputClass} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <FormNote>{error}</FormNote>
        <Button type="submit" className="w-full" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/forgot-password" className="text-slate-600 hover:text-slate-950">Forgot password</Link>
        <Link to="/signup" className="font-semibold text-emerald-700">Get Started</Link>
      </div>
    </AuthShell>
  );
}

export function SignUpPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signOut } = useApp();
  const requestedPlan = params.get('plan') || '';
  const [form, setForm] = useState({
    fullName: '', email: '', password: '', confirm: '', businessName: '', businessType: 'Retail shop', country: 'Pakistan',
    planId: PLANS.some((plan) => plan.id === requestedPlan) ? requestedPlan : '',
  });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setError('Password and confirmation do not match.');
      return;
    }
    if (!PLANS.some((plan) => plan.id === form.planId)) {
      setError('Choose the plan from the pricing page. A plan is not assigned automatically.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: form });
      await signOut();
      navigate('/verify-email', { state: { email: result.email, devVerificationUrl: result.devVerificationUrl } });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell wide title="Create your account" subtitle="We will not mark this account verified until the email link is used.">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required><input required className={inputClass} autoComplete="name" value={form.fullName} onChange={set('fullName')} /></Field>
          <Field label="Business email" required><input type="email" required autoComplete="email" className={inputClass} value={form.email} onChange={set('email')} /></Field>
          <Field label="Password" required hint="At least 8 characters, with a letter and a number.">
            <input type="password" required minLength={8} autoComplete="new-password" className={inputClass} value={form.password} onChange={set('password')} />
          </Field>
          <Field label="Confirm password" required><input type="password" required minLength={8} autoComplete="new-password" className={inputClass} value={form.confirm} onChange={set('confirm')} /></Field>
          <Field label="Plan" required hint="This is the plan saved on the new workspace. Paid plans stay inactive until payment is confirmed.">
            <select required className={inputClass} value={form.planId} onChange={set('planId')}>
              <option value="">Choose a plan</option>
              {PLANS.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {formatPkr(plan.pricePkr)}{plan.trialDays ? ` / ${plan.trialDays} days` : '/month'}</option>)}
            </select>
          </Field>
          <Field label="Business name" required><input required className={inputClass} value={form.businessName} onChange={set('businessName')} /></Field>
          <Field label="Business type">
            <select className={inputClass} value={form.businessType} onChange={set('businessType')}>
              {TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Country">
              <select className={inputClass} value={form.country} onChange={set('country')}>
                {COUNTRIES.map((country) => <option key={country}>{country}</option>)}
              </select>
            </Field>
          </div>
        </div>
        <FormNote>{error}</FormNote>
        <Button type="submit" className="w-full" disabled={pending}>{pending ? 'Creating account…' : 'Create account'}</Button>
      </form>
      <p className="mt-4 text-sm text-slate-600">Already registered? <Link to="/signin" className="font-semibold text-emerald-700">Sign in</Link></p>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { signOut } = useApp();
  const location = useLocation();
  const locationState = location.state || {};
  const token = params.get('token') || '';
  const [status, setStatus] = useState(token ? 'checking' : 'missing');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [email, setEmail] = useState(locationState.email || '');
  const [devUrl, setDevUrl] = useState(locationState.devVerificationUrl || '');

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    api('/api/auth/verify', { method: 'POST', body: { token } })
      .then(async (result) => {
        if (cancelled) return;
        await signOut();
        if (cancelled) return;
        setVerifiedEmail(result.email || '');
        setStatus('verified');
        setMessage('Email verified successfully.');
      })
      .catch((err) => {
        if (cancelled) return;
        const code = err.code;
        setStatus(code === 'EXPIRED_TOKEN' ? 'expired' : code === 'USED_TOKEN' ? 'used' : 'invalid');
        setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (status !== 'verified') return undefined;
    const timer = setTimeout(() => navigate('/signin', { replace: true, state: { requireSignIn: true } }), 2500);
    return () => clearTimeout(timer);
  }, [status, navigate]);

  const resend = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const result = await api('/api/auth/resend', { method: 'POST', body: { email } });
      setMessage(result.message);
      if (result.devVerificationUrl) setDevUrl(result.devVerificationUrl);
    } catch (err) {
      setError(err.message);
    }
  };

  const subtitle = {
    checking: 'Checking this verification link.',
    verified: 'This account can now sign in.',
    expired: 'This link has expired. Request another one for the same account.',
    used: 'This link was already used. Sign in if the account is verified, or request a new link.',
    invalid: 'This link does not match an account.',
    missing: 'Open the link from your email, or request a new one.',
  }[status];

  return (
    <AuthShell title={status === 'verified' ? 'Email verified successfully' : 'Verify your email'} subtitle={subtitle}>
      {status === 'checking' && <p className="text-sm text-slate-500">Checking this verification link…</p>}
      {status === 'verified' && (
        <p className="text-sm text-emerald-700">
          Email verified successfully{verifiedEmail ? ` for ${verifiedEmail}` : ''}. Taking you to sign in.
        </p>
      )}
      {message && status !== 'verified' && <p className="text-sm text-emerald-700">{message}</p>}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {devUrl && status === 'missing' && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">Development only</p>
          <p className="mt-1">Email delivery is not configured, so the verification link is shown here. It is not sent in production.</p>
          <a className="mt-2 block break-all font-medium text-emerald-800" href={devUrl}>{devUrl}</a>
        </div>
      )}
      {status !== 'checking' && status !== 'verified' && (
        <form onSubmit={resend} className="mt-4 space-y-4">
          <Field label="Business email"><input type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" variant="secondary">Resend link</Button>
        </form>
      )}
      <Link to="/signin" className="mt-4 inline-block text-sm font-semibold text-emerald-700">Go to sign in</Link>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [devUrl, setDevUrl] = useState('');
  const [error, setError] = useState('');

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const result = await api('/api/auth/forgot', { method: 'POST', body: { email } });
      setMessage(result.message);
      setDevUrl(result.devResetUrl || '');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AuthShell title="Forgot password" subtitle="If the email exists, a reset link is prepared. We do not reveal whether the account is registered beyond that.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Business email"><input type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {message && <p className="text-sm text-emerald-700">{message}</p>}
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {devUrl && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="font-semibold">Development only</p>
            <a className="mt-1 block break-all text-emerald-800" href={devUrl}>{devUrl}</a>
          </div>
        )}
        <Button type="submit">Send reset link</Button>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (password !== confirm) {
      setError('Password and confirmation do not match.');
      return;
    }
    setPending(true);
    setError('');
    try {
      await api('/api/auth/reset', { method: 'POST', body: { token: params.get('token'), password } });
      navigate('/signin');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell title="Reset password" subtitle="This replaces the old password and signs out other sessions.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="New password" hint="At least 8 characters, with a letter and a number.">
          <input type="password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password"><input type="password" required className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save password'}</Button>
      </form>
    </AuthShell>
  );
}
