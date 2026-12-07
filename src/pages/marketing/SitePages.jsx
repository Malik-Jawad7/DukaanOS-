import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FEATURE_LABELS } from '../../../shared/plans.js';
import { api } from '../../lib/api';
import Field, { inputClass } from '../../components/ui/Field';
import Button from '../../components/ui/Button';

export function FeaturesPage() {
  const items = [
    ['Sales management', 'Create invoices, track paid and open balances, and keep every invoice inside the signed-in workspace.'],
    ['Inventory management', 'Products carry stock, minimum levels, and units sold. Purchases increase stock. Sales reduce it.'],
    ['Purchase management', 'Record supplier orders with the cost you actually paid.'],
    ['Customer management', 'Names, cities, credit limits, and outstanding balances are loaded only for your organization.'],
    ['Supplier management', 'Payables stay attached to the supplier records in the same workspace.'],
    ['Payments', 'Log money received and money sent with a reference. The server rejects card numbers and security codes.'],
    ['Profit and loss reports', 'Figures are summed from this workspace’s sales, purchase cost, and expenses.'],
    ['Business analytics', 'Deeper analytics and export follow the plan. They are not hardcoded into every screen.'],
  ];
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Features</h1>
      <p className="mt-3 max-w-2xl text-slate-600">The dashboard you already know, now scoped to one business at a time.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {items.map(([title, body]) => (
          <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
          </article>
        ))}
      </div>
    </main>
  );
}

export function SolutionsPage() {
  const rows = [
    ['Small retail shops', 'Starter', 'Daily sales, stock, suppliers, expenses, and payment records.'],
    ['Growing wholesalers', 'Growth', 'Adds profit and loss, exports, and room for more users.'],
    ['Distributors', 'Business', 'Adds locations, staff roles, and higher limits.'],
  ];
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Solutions</h1>
      <p className="mt-3 max-w-2xl text-slate-600">Pick the operating shape of the business. Limits live in the plan configuration, not in each page.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {rows.map(([title, plan, body]) => (
          <article key={title} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{plan}</p>
            <h2 className="mt-2 font-display text-2xl font-bold">{title}</h2>
            <p className="mt-3 text-sm text-slate-600">{body}</p>
          </article>
        ))}
      </div>
    </main>
  );
}

export function PricingPage() {
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/plans').then((data) => setPlans(data.plans || [])).catch((err) => setError(err.message));
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Pricing</h1>
      <p className="mt-3 max-w-2xl text-slate-600">All prices are monthly and come from one catalogue. The free trial is $0 for 7 days, once per eligible email.</p>
      {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
      <div className="mt-8 grid gap-4 lg:grid-cols-4">
        {plans.map((plan) => (
          <article key={plan.id} className={`flex flex-col rounded-2xl border p-5 ${plan.popular ? 'border-emerald-600 bg-white shadow-sm' : 'border-slate-200 bg-white'}`}>
            {plan.popular && <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Most chosen</p>}
            <h2 className="mt-1 font-display text-2xl font-bold">{plan.name}</h2>
            <p className="mt-1 text-xs text-slate-500">{plan.audience}</p>
            <p className="mt-4 font-display text-4xl font-bold">${plan.priceUsd}<span className="text-base font-medium text-slate-500">/month</span></p>
            <p className="mt-3 text-sm text-slate-600">{plan.description}</p>
            <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
              {plan.highlights.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <Link to="/signup" className="mt-6 rounded-lg bg-[#0F172A] px-3 py-2.5 text-center text-sm font-semibold text-white">Get Started</Link>
          </article>
        ))}
      </div>
      {plans.length > 0 && (
        <div className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Included</th>
                {plans.map((plan) => <th key={plan.id} className="px-4 py-3 font-medium">{plan.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {Object.entries(FEATURE_LABELS).map(([key, label]) => (
                <tr key={key} className="border-t border-slate-100">
                  <td className="px-4 py-3">{label}</td>
                  {plans.map((plan) => (
                    <td key={plan.id} className="px-4 py-3">{plan.features?.[key] ? 'Yes' : '—'}</td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-slate-100">
                <td className="px-4 py-3">Users</td>
                {plans.map((plan) => <td key={plan.id} className="px-4 py-3">{plan.limits?.members}</td>)}
              </tr>
              <tr className="border-t border-slate-100">
                <td className="px-4 py-3">Locations</td>
                {plans.map((plan) => <td key={plan.id} className="px-4 py-3">{plan.limits?.locations}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export function AboutPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">About DukaanOS</h1>
      <p className="mt-4 text-slate-600">DukaanOS is a multi-tenant business workspace. Each account gets its own organization, subscription, and records. The public site explains the product. The dashboard is the operating tool.</p>
      <p className="mt-4 text-slate-600">We do not publish customer counts, years in business, or certifications that this project does not have. Testimonials on the home page are labelled sample content.</p>
    </main>
  );
}

export function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Privacy</h1>
      <div className="mt-6 space-y-4 text-sm leading-6 text-slate-600">
        <p>DukaanOS stores the account, organization, and business records needed to run a workspace. A customer can see only the organization they belong to.</p>
        <p>Passwords are stored as hashes. Session tokens stay in an HttpOnly cookie. Card numbers, CVV codes, PINs, and one-time passwords are rejected and are not stored.</p>
        <p>Payment receipts are files you choose to attach to a payment record. Uploading a receipt does not mark that payment as verified.</p>
        <p>Questions about your data go through the contact form. This page is the product policy for this application, not a claim about a separate legal entity.</p>
      </div>
    </main>
  );
}

export function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Terms</h1>
      <div className="mt-6 space-y-4 text-sm leading-6 text-slate-600">
        <p>A workspace is for the business that created it. You are responsible for the sales, stock, and payment records entered there.</p>
        <p>The free trial is one seven-day period per eligible email. Paid plans stay inactive until the server confirms payment. Cancelling or letting a plan expire keeps the records and stops new operational writes.</p>
        <p>Development test accounts and the labelled test payment phrase are for local testing. They are not a production payment method.</p>
        <p>The service can suspend a workspace that abuses the platform. Use the contact form if you think a suspension is a mistake.</p>
      </div>
    </main>
  );
}

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', company: '', message: '' });
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    setStatus('');
    try {
      await api('/api/contact', { method: 'POST', body: form });
      setStatus('Message saved. This inbox stores the note for the platform operator.');
      setForm({ name: '', email: '', company: '', message: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Contact</h1>
      <p className="mt-3 text-sm text-slate-600">Send a note about plans, onboarding, or your workspace. The form does not pretend to start a live chat.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <Field label="Name"><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
        <Field label="Email"><input type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
        <Field label="Company"><input className={inputClass} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
        <Field label="Message"><textarea className={`${inputClass} h-28 py-2`} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></Field>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {status && <p className="text-sm text-emerald-700">{status}</p>}
        <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send message'}</Button>
      </form>
    </main>
  );
}
