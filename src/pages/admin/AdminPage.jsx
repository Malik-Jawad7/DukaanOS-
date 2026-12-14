import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import Button from '../../components/ui/Button';

export default function AdminPage() {
  const [overview, setOverview] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [plans, setPlans] = useState([]);
  const [requests, setRequests] = useState([]);
  const [reasons, setReasons] = useState({});
  const [receipts, setReceipts] = useState({});
  const [error, setError] = useState('');

  const load = async () => {
    const [stats, orgs, catalogue, payments] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/organizations'),
      api('/api/plans'),
      api('/api/admin/payment-requests'),
    ]);
    setOverview(stats);
    setOrganizations(orgs.organizations || []);
    setPlans(catalogue.plans || []);
    setRequests(payments.requests || []);
  };

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const suspend = async (id, suspended) => {
    await api(`/api/admin/organizations/${id}/${suspended ? 'suspend' : 'unsuspend'}`, { method: 'POST', body: {} });
    load();
  };

  const review = async (id, action) => {
    setError('');
    try {
      await api(`/api/admin/payment-requests/${id}/${action}`, {
        method: 'POST',
        body: action === 'reject' ? { reason: reasons[id] || '' } : {},
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const showReceipt = async (id) => {
    const file = await api(`/api/admin/payment-requests/${id}/receipt`);
    setReceipts((current) => ({ ...current, [id]: file }));
  };

  const savePrice = async (plan) => {
    const priceUsd = Number(window.prompt(`Monthly price for ${plan.name}`, String(plan.priceUsd)));
    if (!Number.isFinite(priceUsd)) return;
    await api(`/api/admin/plans/${plan.id}`, { method: 'PATCH', body: { priceUsd } });
    load();
  };

  if (!overview && error) return <p className="p-8 text-sm text-rose-600">{error}</p>;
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
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Payment requests</h2>
          <p className="mt-1 text-sm text-slate-500">Approve only after you have checked the transfer. Approval sends an email code. The plan stays inactive until the user enters that code.</p>
          <table className="mt-4 min-w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Organization</th>
                <th className="py-2 pr-3">Plan</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Review</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((item) => (
                <tr key={item.id} className="border-t border-slate-100 align-top">
                  <td className="py-3 pr-3">{item.userEmail}</td>
                  <td className="py-3 pr-3">{item.organizationName}</td>
                  <td className="py-3 pr-3">{item.planId}</td>
                  <td className="py-3 pr-3">${item.amountUsd}</td>
                  <td className="py-3 pr-3">{item.referenceId}</td>
                  <td className="py-3 pr-3">{item.status}</td>
                  <td className="py-3">
                    {item.hasReceipt && (
                      <button type="button" className="mb-2 block font-semibold text-emerald-700" onClick={() => showReceipt(item.id)}>View receipt</button>
                    )}
                    {receipts[item.id] && receipts[item.id].type.startsWith('image/') && (
                      <img alt="Payment receipt" className="mb-2 max-h-32 rounded-lg border border-slate-200" src={`data:${receipts[item.id].type};base64,${receipts[item.id].data}`} />
                    )}
                    {receipts[item.id] && !receipts[item.id].type.startsWith('image/') && (
                      <p className="mb-2 text-xs text-slate-500">{receipts[item.id].name}</p>
                    )}
                    {item.rejectionReason && <p className="mb-2 text-xs text-slate-500">Internal: {item.rejectionReason}</p>}
                    {item.status === 'pending' && (
                      <div className="flex flex-col gap-2">
                        <Button size="sm" onClick={() => review(item.id, 'approve')}>Approve</Button>
                        <input
                          className="rounded-lg border border-slate-200 px-2 py-1"
                          placeholder="Rejection reason"
                          value={reasons[item.id] || ''}
                          onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                        />
                        <Button size="sm" variant="danger" onClick={() => review(item.id, 'reject')}>Reject</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr><td className="py-3 text-slate-500" colSpan={7}>No payment requests yet.</td></tr>
              )}
            </tbody>
          </table>
        </section>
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
