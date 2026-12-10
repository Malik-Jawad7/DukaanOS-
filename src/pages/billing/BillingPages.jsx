import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import Button from '../../components/ui/Button';
import Field, { inputClass } from '../../components/ui/Field';
import LogoMark from '../../components/brand/LogoMark';

function moneyDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function PlansPage() {
  const { refreshSession } = useApp();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');

  useEffect(() => {
    api('/api/plans').then((data) => setPlans(data.plans || [])).catch((err) => setError(err.message));
  }, []);

  const choose = async (planId) => {
    setPending(planId);
    setError('');
    try {
      const result = await api('/api/billing/select', { method: 'POST', body: { planId } });
      await refreshSession();
      navigate(result.next === 'checkout' ? '/checkout' : '/onboarding');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending('');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-8">
      <div className="mx-auto max-w-6xl">
        <LogoMark />
        <h1 className="mt-8 font-display text-4xl font-bold">Choose a plan</h1>
        <p className="mt-2 max-w-2xl text-slate-600">The trial starts immediately if this email has not used it. A paid plan stays pending until payment is confirmed on the server.</p>
        {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
        <div className="mt-8 grid gap-4 lg:grid-cols-4">
          {plans.map((plan) => (
            <article key={plan.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-2xl font-bold">{plan.name}</h2>
              <p className="mt-2 font-display text-3xl">${plan.priceUsd}<span className="text-sm text-slate-500">/month</span></p>
              <p className="mt-2 text-sm text-slate-600">{plan.trialDays ? `${plan.trialDays}-day trial, once per email.` : 'Billed monthly after payment is verified.'}</p>
              <ul className="mt-4 flex-1 space-y-1 text-sm text-slate-700">
                {plan.highlights.slice(0, 6).map((item) => <li key={item}>{item}</li>)}
              </ul>
              <Button className="mt-5" disabled={pending === plan.id} onClick={() => choose(plan.id)}>
                {pending === plan.id ? 'Working…' : plan.id === 'trial' ? 'Start free trial' : `Choose $${plan.priceUsd}`}
              </Button>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CheckoutPage() {
  const { auth, refreshSession } = useApp();
  const navigate = useNavigate();
  const [billing, setBilling] = useState(null);
  const [phrase, setPhrase] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const payment = billing?.history?.find((item) => item.status === 'pending');

  useEffect(() => {
    if (!auth.user?.id) return undefined;
    let cancelled = false;
    api('/api/billing')
      .then((data) => {
        if (!cancelled) setBilling(data);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.code === 'UNAUTHENTICATED' ? 'Sign in required.' : err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.user?.id]);

  const confirm = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await api('/api/billing/test-confirm', {
        method: 'POST',
        body: { paymentId: payment.id, acknowledgement: phrase },
      });
      const session = await refreshSession();
      navigate(session.organization?.onboardingCompleted ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-10">
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Test mode checkout</p>
        <h1 className="mt-2 font-display text-3xl font-bold">Confirm payment</h1>
        <p className="mt-2 text-sm text-slate-600">{billing?.payments?.message || auth.payments?.message || 'Paid plans activate only after server confirmation.'}</p>
        {payment ? (
          <p className="mt-4 text-sm">Pending {payment.planId} · ${payment.amountUsd} {payment.currency} · {payment.mode}</p>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No pending payment. Choose a plan first.</p>
        )}
        {billing?.payments?.mode === 'live' || auth.payments?.mode === 'live' ? (
          <p className="mt-4 text-sm text-slate-700">Live mode does not activate a plan from this page. Configure a provider and a signed webhook first.</p>
        ) : payment && (
          <form onSubmit={confirm} className="mt-6 space-y-4">
            <Field label="Type CONFIRM TEST PAYMENT" hint="This records a labelled test payment. It does not charge a card.">
              <input className={inputClass} value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
            </Field>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <Button type="submit" disabled={pending}>{pending ? 'Checking…' : 'Submit test confirmation'}</Button>
          </form>
        )}
        {error && !payment && <p className="mt-4 text-sm text-rose-600">{error}</p>}
        <div className="mt-4 flex gap-4 text-sm">
          <Link to="/dashboard" className="text-slate-600">View this plan's dashboard</Link>
          <Link to="/plans" className="text-slate-600">Choose a different plan</Link>
        </div>
      </div>
    </div>
  );
}

export function BillingPage() {
  const { auth, refreshSession } = useApp();
  const navigate = useNavigate();
  const [billing, setBilling] = useState(null);
  const [error, setError] = useState('');
  const [cancelArmed, setCancelArmed] = useState(false);
  const [teamEmail, setTeamEmail] = useState('');
  const [teamRole, setTeamRole] = useState('staff');

  const load = () => api('/api/billing').then(setBilling).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const sub = billing?.subscription;
  const change = async (planId) => {
    setError('');
    try {
      const result = await api('/api/billing/change', { method: 'POST', body: { planId } });
      await refreshSession();
      if (result.payment) navigate('/checkout');
      else load();
    } catch (err) {
      setError(err.message);
    }
  };

  const cancel = async () => {
    try {
      await api('/api/billing/cancel', { method: 'POST', body: {} });
      await refreshSession();
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const invite = async (event) => {
    event.preventDefault();
    try {
      await api('/api/members', { method: 'POST', body: { email: teamEmail, role: teamRole } });
      setTeamEmail('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!billing && !error) return <p className="p-8 text-sm text-slate-500">Loading subscription…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Subscription</h1>
        <p className="mt-1 text-sm text-slate-500">Plan, billing dates, and payment history for this workspace.</p>
      </div>
      {billing?.organization?.isDemo && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">Sample workspace. These records are demonstration data for this account only.</p>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {sub && (
        <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Current plan</p>
            <p className="mt-1 font-display text-2xl font-bold">{sub.planName}</p>
            <p className="text-sm text-slate-600">${sub.priceUsd}/month · {sub.status}</p>
            {sub.status === 'trialing' && (
              <p className="mt-3 text-sm">Trial started {moneyDate(sub.trialStart)}. Expires {moneyDate(sub.trialEnd)}. {sub.daysLeft} day{sub.daysLeft === 1 ? '' : 's'} left.</p>
            )}
            {sub.daysLeft != null && sub.daysLeft <= 2 && sub.status === 'trialing' && (
              <p className="mt-2 text-sm font-medium text-amber-800">Your trial is about to expire. Choose a paid plan to keep recording sales.</p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-slate-500">Billing start</dt><dd>{moneyDate(sub.billingStart)}</dd></div>
            <div><dt className="text-slate-500">Next billing</dt><dd>{moneyDate(sub.nextBillingDate)}</dd></div>
            <div><dt className="text-slate-500">Expiry</dt><dd>{moneyDate(sub.expiresAt)}</dd></div>
            <div><dt className="text-slate-500">Payment</dt><dd>{sub.paymentStatus || '—'}</dd></div>
            <div><dt className="text-slate-500">Renewal</dt><dd>{sub.renewalStatus || '—'}</dd></div>
          </dl>
        </section>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Change plan</h2>
        <p className="mt-1 text-sm text-slate-500">Upgrades wait for a confirmed payment. Downgrades apply immediately and do not delete data.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(billing?.plans || []).filter((plan) => plan.id !== 'trial').map((plan) => (
            <Button key={plan.id} variant="secondary" onClick={() => change(plan.id)}>{plan.name} ${plan.priceUsd}</Button>
          ))}
          {['expired', 'cancelled', 'past_due'].includes(sub?.status) && (
            <Button onClick={() => change(sub.planId === 'trial' ? 'starter' : sub.planId)}>Renew</Button>
          )}
        </div>
        <label className="mt-6 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={cancelArmed} onChange={(e) => setCancelArmed(e.target.checked)} />
          <span>Cancel the subscription. Business records stay, and new entries stop.</span>
        </label>
        <Button className="mt-3" variant="danger" disabled={!cancelArmed} onClick={cancel}>Cancel subscription</Button>
        {import.meta.env.DEV && auth.user?.email?.endsWith('@dukaanos.test') && (
          <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-4">
            <p className="text-sm font-medium">Development test</p>
            <p className="mt-1 text-sm text-slate-500">Expire this test workspace now. This control is hidden in production and does not work for customer accounts.</p>
            <Button
              className="mt-3"
              variant="secondary"
              onClick={async () => {
                try {
                  await api('/api/dev/expire-subscription', { method: 'POST', body: {} });
                  await refreshSession();
                  load();
                } catch (err) {
                  setError(err.message);
                }
              }}
            >
              Expire this test subscription
            </Button>
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Payment history</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {(billing?.history || []).map((payment) => (
            <li key={payment.id} className="flex justify-between py-2">
              <span>{payment.planId} · {payment.mode} · {payment.status}</span>
              <span>${payment.amountUsd}</span>
            </li>
          ))}
          {(billing?.history || []).length === 0 && <li className="py-2 text-slate-500">No subscription payments yet.</li>}
        </ul>
      </section>
      {billing?.entitlements?.staff && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Team</h2>
          <ul className="mt-3 text-sm">
            {(billing.members || []).map((member) => (
              <li key={member.email}>{member.fullName} · {member.email} · {member.role}</li>
            ))}
          </ul>
          <form onSubmit={invite} className="mt-4 flex flex-wrap gap-2">
            <input className={inputClass + ' max-w-xs'} type="email" required placeholder="Verified email" value={teamEmail} onChange={(e) => setTeamEmail(e.target.value)} />
            <select className={inputClass + ' max-w-[140px]'} value={teamRole} onChange={(e) => setTeamRole(e.target.value)}>
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
              <option value="viewer">Viewer</option>
            </select>
            <Button type="submit">Add member</Button>
          </form>
        </section>
      )}
    </div>
  );
}

export function OnboardingPage() {
  const { auth, refreshSession } = useApp();
  const navigate = useNavigate();
  const org = auth.organization || {};
  const [form, setForm] = useState({
    businessName: org.name || '',
    businessType: org.type || 'Retail shop',
    address: org.address || '',
    country: org.country || 'Pakistan',
    currency: org.currency || 'PKR',
    phone: org.phone || '',
    financialYear: org.fiscalYearStart || 'July',
    language: org.language || 'en',
  });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api('/api/onboarding', { method: 'POST', body: form });
      const session = await refreshSession();
      navigate(result.next === 'checkout' || session.subscription?.status === 'pending_payment' ? '/checkout' : '/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-10">
      <form onSubmit={onSubmit} className="mx-auto max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <LogoMark />
        <h1 className="font-display text-3xl font-bold">Set up the workspace</h1>
        <p className="text-sm text-slate-600">These details belong to this business. You can edit them later in Settings.</p>
        <Field label="Business name"><input required className={inputClass} value={form.businessName} onChange={set('businessName')} /></Field>
        <Field label="Business type"><input required className={inputClass} value={form.businessType} onChange={set('businessType')} /></Field>
        <Field label="Business address"><input required className={inputClass} value={form.address} onChange={set('address')} /></Field>
        <Field label="Country"><input required className={inputClass} value={form.country} onChange={set('country')} /></Field>
        <Field label="Currency">
          <select className={inputClass} value={form.currency} onChange={set('currency')}>
            {['PKR', 'USD', 'AED', 'GBP', 'EUR'].map((code) => <option key={code}>{code}</option>)}
          </select>
        </Field>
        <Field label="Phone number"><input className={inputClass} value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Financial year">
          <select className={inputClass} value={form.financialYear} onChange={set('financialYear')}>
            {['January', 'April', 'July'].map((month) => <option key={month}>{month}</option>)}
          </select>
        </Field>
        <Field label="Preferred language">
          <select className={inputClass} value={form.language} onChange={set('language')}>
            <option value="en">English</option>
            <option value="ur">Urdu</option>
          </select>
        </Field>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save and continue'}</Button>
      </form>
    </div>
  );
}

export function AccountPage() {
  const { userProfile, updateUserProfile } = useApp();
  const [name, setName] = useState(userProfile.name);
  const [phone, setPhone] = useState(userProfile.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const saveProfile = async (event) => {
    event.preventDefault();
    setError('');
    await updateUserProfile({ name, phone });
  };

  const savePassword = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      await api('/api/account/password', { method: 'POST', body: { currentPassword, nextPassword } });
      setCurrentPassword('');
      setNextPassword('');
      setMessage('Password updated.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-display text-3xl font-bold">Account</h1>
      <form onSubmit={saveProfile} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <Field label="Full name"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Email"><input className={inputClass} value={userProfile.email} disabled /></Field>
        <Field label="Phone"><input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Button type="submit">Save account</Button>
      </form>
      <form onSubmit={savePassword} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Password</h2>
        <Field label="Current password"><input type="password" className={inputClass} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></Field>
        <Field label="New password"><input type="password" className={inputClass} value={nextPassword} onChange={(e) => setNextPassword(e.target.value)} /></Field>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {message && <p className="text-sm text-emerald-700">{message}</p>}
        <Button type="submit">Change password</Button>
      </form>
    </div>
  );
}

export function SuspendedPage() {
  const { signOut } = useApp();
  return (
    <div className="grid min-h-screen place-items-center bg-[#F7F6F3] px-4">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="font-display text-2xl font-bold">Workspace suspended</h1>
        <p className="mt-2 text-sm text-slate-600">A platform administrator suspended this organization. Your records are retained, and this account cannot open them until the suspension is lifted.</p>
        <Button className="mt-4" variant="secondary" onClick={signOut}>Sign out</Button>
      </div>
    </div>
  );
}
