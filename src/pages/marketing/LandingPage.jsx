import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Banknote, BarChart3, Boxes, CreditCard, Quote, ShoppingBag, Store, Truck, Users, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import WhatsAppButton from '../../components/marketing/WhatsAppButton';

const MODULES = [
  { icon: Store, title: 'Sales management', body: 'Invoices, payment status, and a customer ledger that belongs only to your shop.' },
  { icon: Boxes, title: 'Inventory management', body: 'Stock, low-stock alerts, and product records updated when you sell or purchase.' },
  { icon: ShoppingBag, title: 'Purchase management', body: 'Supplier orders that increase stock and track what you still owe.' },
  { icon: Users, title: 'Customer management', body: 'Balances, orders, and contact details kept inside your workspace.' },
  { icon: Truck, title: 'Supplier management', body: 'Payables and purchase history for the vendors you actually buy from.' },
  { icon: CreditCard, title: 'Payments', body: 'Money in and money out, with references. Card numbers are never stored.' },
  { icon: Wallet, title: 'Profit and loss', body: 'Revenue, cost, and expenses calculated from your own transactions.' },
  { icon: BarChart3, title: 'Business analytics', body: 'Reports that follow the plan you choose, not a shared demo ledger.' },
];

const STEPS = [
  { n: '01', title: 'Create your account', body: 'Register with your name, business email, and shop details. Verify the email before signing in.' },
  { n: '02', title: 'Choose a plan', body: 'Start the one-time 7-day trial, or select a monthly plan. Paid plans wait for confirmed payment.' },
  { n: '03', title: 'Set up the workspace', body: 'Add the address, currency, and financial year. That creates your business workspace.' },
  { n: '04', title: 'Run the shop', body: 'Record sales, stock, and purchases. Another customer cannot see this data.' },
];

const SHOP_SAMPLE = [
  { icon: Banknote, label: 'Sales today', value: 'Your invoices', trend: 'After you sell', note: 'Counted from this workspace' },
  { icon: AlertTriangle, label: 'Stock alerts', value: 'Your products', trend: 'Low stock', note: 'Counted from this workspace' },
  { icon: Truck, label: 'Supplier payables', value: 'Your bills', trend: 'Open bills', note: 'Counted from this workspace' },
  { icon: Wallet, label: 'Cash balance', value: 'Your register', trend: 'On hand', note: 'Counted from this workspace' },
];

const TESTIMONIALS = [
  { name: 'Ahmed Khan', role: 'Retail Store Owner', quote: 'DukaanOS helps me keep track of daily sales, products and stock in one organized workspace.' },
  { name: 'Usman Ali', role: 'Wholesale Business Owner', quote: 'Managing customers, suppliers and outstanding payments becomes easier when everything is available in one place.' },
  { name: 'Sara Malik', role: 'Small Business Owner', quote: 'The dashboard gives me a clearer view of my business operations and helps me stay organized.' },
];

const FAQS = [
  { q: 'Is the free trial really one time?', a: 'Yes. The trial is claimed against the business email. Creating another account with the same email does not start a second trial.' },
  { q: 'What happens when the trial ends?', a: 'The workspace stays. New sales and other paid actions stop until you renew. Existing records are not deleted.' },
  { q: 'When does a paid plan start?', a: 'Only after the server confirms payment. In local test mode that requires an explicit confirmation phrase. A live plan waits for a signed webhook.' },
  { q: 'Can two shops see each other’s customers?', a: 'No. Every business record is stored with that workspace’s organization id, and the API rejects cross-workspace access.' },
];

export default function LandingPage() {
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    api('/api/plans').then((data) => setPlans(data.plans || [])).catch(() => setPlans([]));
  }, []);

  return (
    <main>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">Business operating system</p>
          <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-slate-950 sm:text-6xl">Complete control of your business.</h1>
          <p className="mt-5 max-w-xl text-lg text-slate-600">DukaanOS gives every customer a private workspace for sales, inventory, purchases, suppliers, and payments. Your books stay yours.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/signup" className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700">
              Get Started <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/signin" className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              Sign In
            </Link>
          </div>
        </div>
        <div className="rounded-3xl bg-[#0B1324] p-5 text-white shadow-xl sm:p-6">
          <p className="text-xs uppercase tracking-wider text-emerald-300">Workspace illustration</p>
          <p className="mt-2 font-display text-2xl font-semibold">Today in your shop</p>
          <div className="mt-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            {SHOP_SAMPLE.map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/5 p-4 transition duration-200 hover:-translate-y-0.5 hover:border-emerald-400/40">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-400">{item.label}</p>
                  <item.icon className="h-4 w-4 text-emerald-300" />
                </div>
                <p className="mt-3 font-display text-2xl font-semibold tabular-nums">{item.value}</p>
                <p className="mt-2 text-xs text-emerald-200">{item.trend}</p>
                <p className="text-xs text-slate-500">{item.note}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-400">Illustrative demo data. Registered workspaces maintain their own private business records.</p>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-bold text-slate-950">One system for the counter and the back office</h2>
          <p className="mt-3 max-w-2xl text-slate-600">DukaanOS is the same product behind the marketing site and the signed-in dashboard. Plans decide which modules a workspace can change.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((item) => (
              <article key={item.title} className="rounded-2xl border border-slate-200 p-5">
                <item.icon className="h-5 w-5 text-emerald-700" />
                <h3 className="mt-4 font-semibold text-slate-950">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="font-display text-3xl font-bold">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {STEPS.map((step) => (
            <article key={step.n} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <p className="font-display text-sm font-bold text-emerald-700">{step.n}</p>
              <h3 className="mt-3 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-[#0F172A] text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-bold">Monthly plans</h2>
              <p className="mt-2 text-slate-300">Prices come from the server catalogue. Billing is monthly.</p>
            </div>
            <Link to="/pricing" className="text-sm font-semibold text-emerald-300">Compare plans</Link>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-4">
            {plans.map((plan) => (
              <article key={plan.id} className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
                {plan.popular && <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Recommended</p>}
                <p className="text-sm text-slate-300">{plan.audience}</p>
                <h3 className="mt-2 font-display text-xl font-bold">{plan.name}</h3>
                <p className="mt-3 font-display text-3xl">${plan.priceUsd}<span className="text-sm font-medium">/mo</span></p>
                <Link to={`/signup?plan=${plan.id}`} className="mt-4 inline-flex text-sm font-semibold text-emerald-300">Choose {plan.name}</Link>
              </article>
            ))}
            {plans.length === 0 && <p className="text-sm text-slate-300">Pricing did not load from the API. Open the pricing page for the catalogue and the error.</p>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Sample testimonials</p>
        <h2 className="mt-2 font-display text-3xl font-bold">What a shop owner might say</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Sample testimonials — illustrative content, not verified customer reviews.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {TESTIMONIALS.map((item) => (
            <figure key={item.name} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-slate-300">
              <Quote className="h-5 w-5 text-emerald-700" />
              <blockquote className="mt-4 flex-1 text-sm leading-6 text-slate-700">“{item.quote}”</blockquote>
              <figcaption className="mt-6 border-t border-slate-100 pt-4">
                <p className="font-semibold text-slate-950">{item.name}</p>
                <p className="text-xs text-slate-500">{item.role}</p>
                <p className="mt-1 text-[11px] uppercase tracking-wide text-slate-400">Fictional sample</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl font-bold">Questions</h2>
            <div className="mt-6 space-y-4">
              {FAQS.map((item) => (
                <details key={item.q} className="rounded-xl border border-slate-200 px-4 py-3">
                  <summary className="cursor-pointer font-medium">{item.q}</summary>
                  <p className="mt-2 text-sm text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
          <div className="rounded-3xl bg-[#F7F6F3] p-6">
            <h2 className="font-display text-2xl font-bold">Talk to us</h2>
            <p className="mt-2 text-sm text-slate-600">Questions about plans or a workspace go through the contact form. We store the message. We do not invent a reply.</p>
            <Link to="/contact" className="mt-6 inline-flex rounded-lg bg-[#0F172A] px-4 py-3 text-sm font-semibold text-white">Contact</Link>
          </div>
        </div>
      </section>
      <WhatsAppButton />
    </main>
  );
}
