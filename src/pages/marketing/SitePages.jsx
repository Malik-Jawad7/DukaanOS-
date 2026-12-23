import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, ClipboardList, FileText, Store, Truck, Users, Wallet } from 'lucide-react';
import { FEATURE_LABELS, PLANS, formatPlanLimit, formatPkr } from '../../../shared/plans.js';
import { api } from '../../lib/api';
import Field, { inputClass } from '../../components/ui/Field';
import Button from '../../components/ui/Button';

const primaryLink = 'inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700';
const secondaryLink = 'inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50';

const SOLUTIONS = [
  {
    icon: Store,
    title: 'Retail Stores',
    body: 'A counter and a stock room in the same workspace.',
    points: ['Daily sales', 'POS-style invoices', 'Sale invoices', 'Product catalogue', 'Stock tracking', 'Low-stock notifications', 'Customer records', 'Daily cash position'],
  },
  {
    icon: Truck,
    title: 'Wholesale Businesses',
    body: 'Larger orders, credit, and the amounts customers still owe.',
    points: ['Bulk sales', 'Customer credit limits', 'Outstanding receivables', 'Supplier management', 'Purchase orders', 'Payment tracking', 'Sales history'],
  },
  {
    icon: Boxes,
    title: 'Grocery & General Stores',
    body: 'Fast-moving products, categories, and the cash counted at the end of the day.',
    points: ['Product categories', 'Inventory management', 'Stock adjustments', 'Low-stock alerts', 'Daily sales records', 'Purchase management', 'Cash tracking'],
  },
  {
    icon: ClipboardList,
    title: 'Distributors',
    body: 'Goods coming in from suppliers and invoices going out to shops.',
    points: ['Supplier records', 'Purchase orders', 'Stock receiving', 'Bulk inventory', 'Customer invoices', 'Supplier payables', 'Payment records'],
  },
  {
    icon: Wallet,
    title: 'Small & Growing Businesses',
    body: 'The daily picture: what came in, what went out, and who is still unpaid.',
    points: ['Business overview', 'Sales tracking', 'Expense management', 'Customer management', 'Supplier management', 'Income and payments', 'Financial reporting'],
  },
];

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
  return (
    <main>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Solutions</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">One Business. Every Operation. One Workspace.</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">Manage sales, inventory, purchases, customers, suppliers and payments from one organized business management platform.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/signup" className={primaryLink}>Start Free Trial</Link>
          <Link to="/features" className={secondaryLink}>Explore Features</Link>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-16 sm:px-6">
          {SOLUTIONS.map((item) => (
            <article key={item.title} className="grid gap-6 rounded-2xl border border-slate-200 p-6 md:grid-cols-[220px_1fr] md:p-8">
              <div>
                <item.icon className="h-5 w-5 text-emerald-700" />
                <h2 className="mt-3 font-display text-2xl font-bold">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {item.points.map((point) => (
                  <li key={point} className="rounded-lg bg-[#F7F6F3] px-3 py-2 text-sm text-slate-700">{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="font-display text-3xl font-bold">How DukaanOS works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ['1', 'Create Your Workspace', 'Register and configure your business.'],
            ['2', 'Manage Your Operations', 'Record sales, purchases, products and payments.'],
            ['3', 'Monitor Your Business', 'Review cash position, inventory, outstanding balances and reports.'],
          ].map(([step, title, body]) => (
            <article key={step} className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
              <p className="font-display text-sm font-bold text-emerald-700">{step}</p>
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-[#0F172A] text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-bold">Why DukaanOS</h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {['Organized business operations', 'Separate business workspaces', 'Centralized records', 'Inventory visibility', 'Better payment tracking', 'Subscription-based plans'].map((item) => (
              <li key={item} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm">{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
        <h2 className="font-display text-3xl font-bold">Bring Your Business Operations Together.</h2>
        <Link to="/signup" className={`${primaryLink} mt-6`}>Get Started</Link>
      </section>
    </main>
  );
}

export function PricingPage() {
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api('/api/plans')
      .then((data) => {
        if (!active) return;
        const rows = Array.isArray(data.plans) ? data.plans : [];
        if (!rows.length) {
          setPlans([]);
          setSource('');
          setError('The pricing API responded, but the catalogue was empty.');
          return;
        }
        setPlans(rows);
        setSource(data.source || 'api');
      })
      .catch((err) => {
        if (!active) return;
        setPlans([]);
        setSource('');
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const showingFallback = !loading && plans.length === 0;
  const visiblePlans = showingFallback ? PLANS : plans;

  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-bold">Pricing</h1>
      <p className="mt-3 max-w-2xl text-slate-600">Free (PKR 0) and Business (PKR 3,000/month) unlock every feature. Starter (PKR 1,500/month) includes core daily tools. Growth (PKR 2,000/month) adds POS, barcode, purchases, suppliers, payments, advanced reports, warehouses, and stock transfers. Paid plans activate after Easypaisa/JazzCash payment verification by admin.</p>
      {loading && <p className="mt-6 text-sm text-slate-500">Loading the pricing catalogue…</p>}
      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-semibold">The pricing API did not succeed.</p>
          <p className="mt-1">{error}</p>
          <button type="button" className="mt-3 font-semibold text-rose-900 underline" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
        </div>
      )}
      {showingFallback && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          The cards below are the published catalogue in this repository, shown because the API request failed. This is not a successful API response. Free PKR 0, Starter PKR 1,500, Growth PKR 2,000, Business PKR 3,000.
        </p>
      )}
      {source === 'published-catalogue' && !error && (
        <p className="mt-4 text-sm text-slate-500">These prices came from the published catalogue endpoint on this host. A connected API uses the database copy, which an administrator can change.</p>
      )}
      {!loading && visiblePlans.length > 0 && (
        <>
          <div className="mt-8 grid gap-4 lg:grid-cols-4">
            {visiblePlans.map((plan) => (
              <article key={plan.id} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5">
                {plan.popular && <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Recommended</p>}
                <h2 className="mt-1 font-display text-2xl font-bold">{plan.name}</h2>
                <p className="mt-1 text-xs text-slate-500">{plan.audience}</p>
                <p className="mt-4 font-display text-4xl font-bold tabular-nums">{formatPkr(plan.pricePkr)}<span className="text-base font-medium text-slate-500">{plan.trialDays ? ` / ${plan.trialDays} days` : '/month'}</span></p>
                <p className="mt-3 text-sm leading-6 text-slate-600">{plan.description}</p>
                <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
                  {plan.highlights.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <Link to={`/signup?plan=${plan.id}`} className="mt-6 rounded-lg bg-[#0F172A] px-3 py-2.5 text-center text-sm font-semibold text-white">{plan.id === 'trial' ? 'Start Free' : `Choose ${plan.name}`}</Link>
              </article>
            ))}
          </div>
          <div className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th className="px-4 py-3 font-medium">Included</th>
                  {visiblePlans.map((plan) => <th key={plan.id} className="px-4 py-3 font-medium">{plan.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {Object.entries(FEATURE_LABELS).map(([key, label]) => (
                  <tr key={key} className="border-t border-slate-100">
                    <td className="px-4 py-3">{label}</td>
                    {visiblePlans.map((plan) => (
                      <td key={plan.id} className="px-4 py-3">{plan.features?.[key] ? 'Yes' : '—'}</td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-slate-100">
                  <td className="px-4 py-3">Users</td>
                  {visiblePlans.map((plan) => <td key={plan.id} className="px-4 py-3">{formatPlanLimit(plan.limits?.members)}</td>)}
                </tr>
                <tr className="border-t border-slate-100">
                  <td className="px-4 py-3">Locations</td>
                  {visiblePlans.map((plan) => <td key={plan.id} className="px-4 py-3">{formatPlanLimit(plan.limits?.locations)}</td>)}
                </tr>
                <tr className="border-t border-slate-100">
                  <td className="px-4 py-3">Products</td>
                  {visiblePlans.map((plan) => <td key={plan.id} className="px-4 py-3">{formatPlanLimit(plan.limits?.products)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">*No arbitrary application-level limits. Actual capacity scales with your hosting and database infrastructure.</p>
        </>
      )}
    </main>
  );
}

export function AboutPage() {
  const work = [
    [FileText, 'Sales & Invoices', 'Record a sale, see what is paid, and keep the invoice in that workspace.'],
    [Boxes, 'Inventory Management', 'Track products, stock on hand, and adjustments when a count changes.'],
    [Truck, 'Purchases & Suppliers', 'Raise purchase orders and keep what you owe with the supplier.'],
    [Users, 'Customers & Receivables', 'Store customer records and the balance they still owe.'],
    [Wallet, 'Expenses & Payments', 'Log expenses and money received or sent. A receipt does not verify a payment.'],
    [ClipboardList, 'Business Reports', 'Read sales, cost, and expenses that belong to the signed-in workspace.'],
  ];
  return (
    <main>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">About DukaanOS</p>
          <h1 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">Making Business Management Simpler.</h1>
          <p className="mt-4 text-lg text-slate-600">DukaanOS brings everyday business operations together in one organized workspace. From sales and inventory to purchases and payments, businesses can manage their essential activities from a single platform.</p>
        </div>
        <div className="rounded-3xl bg-[#0B1324] p-6 text-white">
          <p className="text-xs uppercase tracking-wider text-emerald-300">Product illustration</p>
          <p className="mt-2 font-display text-2xl">One workspace</p>
          <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
            {['Sales', 'Stock', 'Purchases', 'Payments'].map((label) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/5 p-4">{label}</div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-400">Illustration only. It is not a live shop’s numbers.</p>
        </div>
      </section>
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-bold">Our Mission</h2>
          <p className="mt-4 text-slate-600">Our mission is to make business management more organized and accessible by bringing essential business operations into one connected platform.</p>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="font-display text-3xl font-bold">What we do</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {work.map(([Icon, title, body]) => (
            <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
              <Icon className="h-5 w-5 text-emerald-700" />
              <h3 className="mt-4 font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="bg-[#F7F6F3]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-bold">Built for different businesses</h2>
          <p className="mt-3 max-w-2xl text-slate-600">The same workspace can be used by retail stores, wholesale businesses, grocery stores, distributors, and small and growing businesses. Plan limits decide which modules are included.</p>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h2 className="font-display text-3xl font-bold">Your business, your workspace</h2>
        <p className="mt-4 text-slate-600">Every registered business operates within its own organization and workspace. Business records, transactions and subscription information are separated between workspaces.</p>
        <p className="mt-4 text-sm text-slate-500">This page does not claim certifications, customer counts, or a founding year. Those facts are not published because they are not established here.</p>
      </section>
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-bold">Our approach</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {['Simple workflows', 'Organized records', 'Clear business visibility', 'Practical tools', 'Scalable subscription options'].map((item) => (
              <li key={item} className="rounded-xl bg-[#F7F6F3] px-4 py-3 text-sm font-medium">{item}</li>
            ))}
          </ul>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
        <h2 className="font-display text-3xl font-bold">Ready to Organize Your Business?</h2>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/signup" className={primaryLink}>Start Free Trial</Link>
          <Link to="/features" className={secondaryLink}>Explore Features</Link>
        </div>
      </section>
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
        <Field label="Name" required><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
        <Field label="Email" required><input type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
        <Field label="Company"><input className={inputClass} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
        <Field label="Message" required><textarea className={`${inputClass} h-28 py-2`} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></Field>
        {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {status && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
        <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send message'}</Button>
      </form>
    </main>
  );
}
