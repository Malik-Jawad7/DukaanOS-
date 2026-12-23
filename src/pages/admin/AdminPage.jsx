import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import Button from '../../components/ui/Button';
import Field, { inputClass } from '../../components/ui/Field';

const ADMIN_FLAG_OPTIONS = [
  ['amount_mismatch', 'Amount mismatch'],
  ['wrong_recipient', 'Wrong recipient'],
  ['duplicate_reference', 'Duplicate reference'],
  ['incomplete_receipt', 'Incomplete receipt'],
  ['suspicious_details', 'Suspicious details'],
];

const BLOCKING_FLAGS = new Set([
  'underpayment',
  'currency_mismatch',
  'wrong_recipient',
  'duplicate_reference',
  'incomplete_receipt',
  'suspicious_details',
]);

function base64ToBlobUrl(base64, mime) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

export default function AdminPage() {
  const [overview, setOverview] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [plans, setPlans] = useState([]);
  const [requests, setRequests] = useState([]);
  const [settingsForm, setSettingsForm] = useState({
    accountHolderName: '',
    bankProvider: '',
    accountNumber: '',
    supportedCurrency: 'PKR',
    usdPkrRate: '',
    walletProvider: '',
    walletAccountName: '',
    walletNumber: '',
  });
  const [settingsStatus, setSettingsStatus] = useState({ configured: false, pkrConfigured: false });
  const [settingsMessage, setSettingsMessage] = useState('');
  const [reasons, setReasons] = useState({});
  const [flagDrafts, setFlagDrafts] = useState({});
  const [notesDrafts, setNotesDrafts] = useState({});
  const [checksByRequest, setChecksByRequest] = useState({});
  const [receipts, setReceipts] = useState({});
  const [error, setError] = useState('');

  const load = async () => {
    const [stats, orgs, catalogue, payments, settingsRes] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/organizations'),
      api('/api/plans'),
      api('/api/admin/payment-requests'),
      api('/api/admin/payment-settings'),
    ]);
    setOverview(stats);
    setOrganizations(orgs.organizations || []);
    setPlans(catalogue.plans || []);
    const list = payments.requests || [];
    setRequests(list);

    const nextFlags = {};
    const nextNotes = {};
    for (const item of list) {
      nextFlags[item.id] = item.adminFlags || [];
      nextNotes[item.id] = item.adminNotes || '';
    }
    setFlagDrafts(nextFlags);
    setNotesDrafts(nextNotes);

    const cfg = settingsRes.settings || {};
    setSettingsStatus({
      configured: Boolean(cfg.configured),
      pkrConfigured: Boolean(cfg.pkrConfigured),
    });
    setSettingsForm({
      accountHolderName: cfg.accountHolderName || '',
      bankProvider: cfg.bankProvider || '',
      accountNumber: cfg.accountNumber || '',
      supportedCurrency: cfg.supportedCurrency || 'PKR',
      usdPkrRate: cfg.usdPkrRate != null ? String(cfg.usdPkrRate) : '',
      walletProvider: cfg.walletProvider || '',
      walletAccountName: cfg.walletAccountName || '',
      walletNumber: cfg.walletNumber || '',
    });
  };

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const saveSettings = async (event) => {
    event.preventDefault();
    setError('');
    setSettingsMessage('');
    try {
      await api('/api/admin/payment-settings', {
        method: 'PATCH',
        body: {
          accountHolderName: settingsForm.accountHolderName,
          bankProvider: settingsForm.bankProvider,
          accountNumber: settingsForm.accountNumber,
          supportedCurrency: settingsForm.supportedCurrency,
          usdPkrRate: settingsForm.usdPkrRate === '' ? null : Number(settingsForm.usdPkrRate),
          walletProvider: settingsForm.walletProvider,
          walletAccountName: settingsForm.walletAccountName,
          walletNumber: settingsForm.walletNumber,
        },
      });
      setSettingsMessage('Recipient payment details and exchange rate saved.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const suspend = async (id, suspended) => {
    await api(`/api/admin/organizations/${id}/${suspended ? 'suspend' : 'unsuspend'}`, { method: 'POST', body: {} });
    load();
  };

  const toggleFlag = (id, flag) => {
    setFlagDrafts((current) => {
      const existing = current[id] || [];
      const next = existing.includes(flag) ? existing.filter((item) => item !== flag) : [...existing, flag];
      return { ...current, [id]: next };
    });
  };

  const toggleCheck = (id, key) => {
    setChecksByRequest((current) => ({
      ...current,
      [id]: { ...(current[id] || {}), [key]: !current[id]?.[key] },
    }));
  };

  const saveFlags = async (id) => {
    setError('');
    try {
      await api(`/api/admin/payment-requests/${id}/flags`, {
        method: 'POST',
        body: { flags: flagDrafts[id] || [], notes: notesDrafts[id] || '' },
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const review = async (id, action) => {
    setError('');
    try {
      await api(`/api/admin/payment-requests/${id}/${action}`, {
        method: 'POST',
        body: action === 'reject'
          ? { reason: reasons[id] || '', flags: flagDrafts[id] || [], notes: notesDrafts[id] || '' }
          : { checks: checksByRequest[id] || {}, notes: notesDrafts[id] || '' },
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const showReceipt = async (id) => {
    const file = await api(`/api/admin/payment-requests/${id}/receipt`);
    const blobUrl = file.type === 'application/pdf' ? base64ToBlobUrl(file.data, file.type) : '';
    setReceipts((current) => ({ ...current, [id]: { ...file, blobUrl } }));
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

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Recipient account &amp; exchange rate settings</h2>
              <p className="mt-1 text-sm text-slate-500">
                Real customer payments remain disabled until recipient details are configured. PKR payments also require a transparent USD to PKR exchange rate.
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${settingsStatus.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              {settingsStatus.configured ? (settingsStatus.pkrConfigured ? 'Configured (USD & PKR)' : 'Configured (PKR rate unset)') : 'Incomplete'}
            </span>
          </div>
          <form onSubmit={saveSettings} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Account holder name">
              <input className={inputClass} required value={settingsForm.accountHolderName} onChange={(e) => setSettingsForm((c) => ({ ...c, accountHolderName: e.target.value }))} />
            </Field>
            <Field label="Bank / payment provider">
              <input className={inputClass} required value={settingsForm.bankProvider} onChange={(e) => setSettingsForm((c) => ({ ...c, bankProvider: e.target.value }))} />
            </Field>
            <Field label="Account number or IBAN">
              <input className={inputClass} required value={settingsForm.accountNumber} onChange={(e) => setSettingsForm((c) => ({ ...c, accountNumber: e.target.value }))} />
            </Field>
            <Field label="Supported currency">
              <select className={inputClass} value={settingsForm.supportedCurrency} onChange={(e) => setSettingsForm((c) => ({ ...c, supportedCurrency: e.target.value }))}>
                <option value="PKR">PKR</option>
                <option value="USD">USD</option>
                <option value="USD, PKR">USD, PKR</option>
              </select>
            </Field>
            <Field label="USD to PKR exchange rate" hint="Leave blank if PKR payments are not enabled yet.">
              <input className={inputClass} type="number" step="0.01" min="1" value={settingsForm.usdPkrRate} onChange={(e) => setSettingsForm((c) => ({ ...c, usdPkrRate: e.target.value }))} />
            </Field>
            <Field label="Mobile wallet provider (optional)" hint="e.g. Easypaisa, JazzCash">
              <input className={inputClass} value={settingsForm.walletProvider} onChange={(e) => setSettingsForm((c) => ({ ...c, walletProvider: e.target.value }))} />
            </Field>
            <Field label="Mobile wallet account name (optional)">
              <input className={inputClass} value={settingsForm.walletAccountName} onChange={(e) => setSettingsForm((c) => ({ ...c, walletAccountName: e.target.value }))} />
            </Field>
            <Field label="Mobile wallet number (optional)">
              <input className={inputClass} value={settingsForm.walletNumber} onChange={(e) => setSettingsForm((c) => ({ ...c, walletNumber: e.target.value }))} />
            </Field>
            <div className="flex items-end sm:col-span-2 lg:col-span-3">
              <Button type="submit">Save payment settings</Button>
            </div>
          </form>
          {settingsMessage && <p className="mt-3 text-sm text-emerald-700">{settingsMessage}</p>}
        </section>

        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Payment verification queue</h2>
          <p className="mt-1 text-sm text-slate-500">
            Independently verify every transfer in actual bank/provider records before approval. Approval sends a 6-digit single-use email OTP; the subscription stays inactive until the customer verifies the OTP.
          </p>
          <table className="mt-4 min-w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-2 pr-3">Account</th>
                <th className="py-2 pr-3">Amounts</th>
                <th className="py-2 pr-3">Sender / Recipient</th>
                <th className="py-2 pr-3">Reference &amp; Flags</th>
                <th className="py-2">Verification &amp; Decision</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((item) => {
                const draftFlags = flagDrafts[item.id] || [];
                const combinedFlags = Array.from(new Set([...(item.systemFlags || []), ...draftFlags]));
                const hasBlockingFlag = combinedFlags.some((flag) => BLOCKING_FLAGS.has(flag)) || draftFlags.includes('amount_mismatch');
                const checks = checksByRequest[item.id] || {};
                const allChecked = Boolean(
                  checks.bankRecordVerified
                  && checks.amountVerified
                  && checks.recipientVerified
                  && checks.referenceVerified
                  && checks.receiptVerified
                );

                return (
                  <tr key={item.id} className="border-t border-slate-100 align-top">
                    <td className="py-3 pr-3">
                      <p className="font-medium">{item.organizationName}</p>
                      <p className="text-xs text-slate-500">{item.userEmail}</p>
                      <p className="mt-1 text-xs">Plan: <span className="font-semibold">{item.planId}</span> · {item.paymentMethod || 'bank_transfer'} · {item.status}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <p>Reported: <span className="font-semibold">{item.reportedAmount} {item.reportedCurrency}</span></p>
                      <p className="text-xs text-slate-600">Expected: {item.expectedAmount} {item.expectedCurrency}</p>
                      {item.exchangeRateUsed && (
                        <p className="text-xs text-slate-500">Rate: 1 USD = {item.exchangeRateUsed} PKR</p>
                      )}
                      <span className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold ${item.amountStatus === 'exact' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {item.amountStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs space-y-1">
                      <p><span className="text-slate-500">Sender:</span> {item.senderName || '—'} ({item.senderAccount || '—'})</p>
                      <p><span className="text-slate-500">Recipient:</span> {item.recipientEntered || '—'}</p>
                      <p><span className="text-slate-500">Date:</span> {item.paymentDate || '—'}</p>
                      <p><span className="text-slate-500">Receipt status claimed:</span> {item.receiptConfirmedSuccess ? 'Successful' : 'Not confirmed'}</p>
                    </td>
                    <td className="py-3 pr-3 text-xs space-y-2">
                      <p className="font-mono text-sm font-semibold">{item.referenceId}</p>
                      {item.systemFlags?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {item.systemFlags.map((flag) => (
                            <span key={flag} className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              Auto: {flag}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.status === 'pending' && (
                        <div className="space-y-1">
                          {ADMIN_FLAG_OPTIONS.map(([flag, label]) => (
                            <label key={flag} className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={draftFlags.includes(flag)}
                                onChange={() => toggleFlag(item.id, flag)}
                              />
                              <span>{label}</span>
                            </label>
                          ))}
                          <input
                            className="mt-1 w-full rounded border border-slate-200 px-2 py-1"
                            placeholder="Internal verification notes"
                            value={notesDrafts[item.id] || ''}
                            onChange={(e) => setNotesDrafts((c) => ({ ...c, [item.id]: e.target.value }))}
                          />
                          <Button size="sm" variant="secondary" onClick={() => saveFlags(item.id)}>Save flags</Button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 space-y-2">
                      {item.hasReceipt && (
                        <button type="button" className="block font-semibold text-emerald-700" onClick={() => showReceipt(item.id)}>View original receipt</button>
                      )}
                      {receipts[item.id] && receipts[item.id].type.startsWith('image/') && (
                        <img alt="Payment receipt" className="max-h-48 rounded-lg border border-slate-200" src={`data:${receipts[item.id].type};base64,${receipts[item.id].data}`} />
                      )}
                      {receipts[item.id] && receipts[item.id].type === 'application/pdf' && (
                        <a
                          href={receipts[item.id].blobUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700"
                        >
                          Open PDF receipt ({receipts[item.id].name})
                        </a>
                      )}
                      {item.rejectionReason && <p className="text-xs text-rose-700">Rejected: {item.rejectionReason}</p>}
                      {item.status === 'pending' && (
                        <div className="space-y-2 rounded-lg border border-slate-200 p-2 text-xs">
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={Boolean(checks.bankRecordVerified)} onChange={() => toggleCheck(item.id, 'bankRecordVerified')} />
                            <span>Verified in bank/provider records</span>
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={Boolean(checks.amountVerified)} onChange={() => toggleCheck(item.id, 'amountVerified')} />
                            <span>Amount &amp; currency verified</span>
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={Boolean(checks.recipientVerified)} onChange={() => toggleCheck(item.id, 'recipientVerified')} />
                            <span>Recipient account verified</span>
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={Boolean(checks.referenceVerified)} onChange={() => toggleCheck(item.id, 'referenceVerified')} />
                            <span>Transaction reference unique &amp; valid</span>
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={Boolean(checks.receiptVerified)} onChange={() => toggleCheck(item.id, 'receiptVerified')} />
                            <span>Receipt details complete &amp; successful</span>
                          </label>
                          {hasBlockingFlag && (
                            <p className="text-rose-700">Flagged payment cannot be approved. Reject it below.</p>
                          )}
                          <Button size="sm" disabled={!allChecked || hasBlockingFlag} onClick={() => review(item.id, 'approve')}>
                            Approve &amp; send OTP
                          </Button>
                          <input
                            className="w-full rounded-lg border border-slate-200 px-2 py-1"
                            placeholder="Rejection reason"
                            value={reasons[item.id] || ''}
                            onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                          />
                          <Button size="sm" variant="danger" onClick={() => review(item.id, 'reject')}>Reject</Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {requests.length === 0 && (
                <tr><td className="py-3 text-slate-500" colSpan={5}>No payment requests yet.</td></tr>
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
