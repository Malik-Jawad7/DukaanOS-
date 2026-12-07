import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import Button from '../../components/ui/Button';

export default function AdminPage() {
  const [overview, setOverview] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');

  const load = async () => {
    const [stats, orgs, catalogue] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/organizations'),
      api('/api/plans'),
    ]);
    setOverview(stats);
    setOrganizations(orgs.organizations || []);
    setPlans(catalogue.plans || []);
  };

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const suspend = async (id, suspended) => {
    await api(`/api/admin/organizations/${id}/${suspended ? 'suspend' : 'unsuspend'}`, { method: 'POST', body: {} });
    load();
  };

  const savePrice = async (plan) => {
    const priceUsd = Number(window.prompt(`Monthly price for ${plan.name}`, String(plan.priceUsd)));
    if (!Number.isFinite(priceUsd)) return;
    await api(`/api/admin/plans/${plan.id}`, { method: 'PATCH', body: { priceUsd } });
    load();
  };

  if (error) return <p className="p-8 text-sm text-rose-600">{error}</p>;
  if (!overview) return <p className="p-8 text-sm text-slate-500">Loading platform admin…</p>;

  const cards = [
    ['Registered users', overview.users],
    ['Organizations', overview.organizations],
    ['Active subscriptions', overview.activeSubscriptions],
    ['Free trials', overview.freeTrialUsers],
    ['Inactive subscriptions', overview.inactiveSubscriptions],
    ['MRR', `$${overview.monthlyRecurringRevenue}`],
  ];

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Platform admin</p>
            <h1 className="font-display text-3xl font-bold">DukaanOS control</h1>
          </div>
          <Link to="/dashboard" className="text-sm font-semibold text-emerald-700">Workspace</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {cards.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 font-display text-2xl font-bold">{value}</p>
            </article>
          ))}
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Plan catalogue</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {plans.map((plan) => (
              <Button key={plan.id} variant="secondary" onClick={() => savePrice(plan)}>{plan.name} ${plan.priceUsd}</Button>
            ))}
          </div>
        </section>
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-4 py-3">Organization</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {organizations.map((org) => (
                <tr key={org.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">{org.name}</td>
                  <td className="px-4 py-3">{org.ownerEmail}</td>
                  <td className="px-4 py-3">{org.planId || '—'}</td>
                  <td className="px-4 py-3">{org.status} · {org.subscriptionStatus || 'none'}</td>
                  <td className="px-4 py-3">
                    {org.status === 'suspended' ? (
                      <Button size="sm" variant="secondary" onClick={() => suspend(org.id, false)}>Restore</Button>
                    ) : (
                      <Button size="sm" variant="danger" onClick={() => suspend(org.id, true)}>Suspend</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Recent registrations</h2>
          <ul className="mt-3 text-sm">
            {overview.recentUsers.map((user) => (
              <li key={user.id}>{user.fullName} · {user.email}</li>
            ))}
          </ul>
          <h2 className="mt-6 font-semibold">Recent subscription events</h2>
          <ul className="mt-3 text-sm">
            {overview.recentEvents.map((event) => (
              <li key={event.id}>{event.eventType} · {event.createdAt}</li>
            ))}
          </ul>
          <h2 className="mt-6 font-semibold">Plan distribution</h2>
          <ul className="mt-3 text-sm">
            {overview.distribution.map((row) => (
              <li key={row.planId}>{row.planId}: {row.count}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
