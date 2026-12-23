import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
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
        <p className="mt-2 max-w-2xl text-slate-600">The free trial opens the dashboard with trial modules only. Starter, Growth, and Business stay locked until a platform admin verifies the transfer and you confirm the email code.</p>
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
                {pending === plan.id ? 'Working…' : plan.id === 'trial' ? 'Start free trial' : 'Pay now'}
              </Button>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

const PAYMENT_STATUS = {
  pending: 'Pending verification',
  approved: 'Approved — awaiting email OTP',
  rejected: 'Rejected',
  otp_pending: 'OTP Pending',
  completed: 'Completed',
};

const FLAG_LABELS = {
  amount_mismatch: 'Amount mismatch',
  underpayment: 'Underpayment',
  overpayment: 'Overpayment',
  currency_mismatch: 'Currency mismatch',
  wrong_recipient: 'Wrong recipient',
  duplicate_reference: 'Duplicate reference',
  incomplete_receipt: 'Incomplete receipt',
  suspicious_details: 'Suspicious details',
};

const MAX_RECEIPT_BYTES = 1_500_000;
const ALLOWED_RECEIPT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

function readReceipt(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve(null);
      return;
    }
    if (!ALLOWED_RECEIPT_TYPES.has(file.type)) {
      reject(new Error('Upload a PNG, JPEG, WEBP, or PDF receipt.'));
      return;
    }
    if (file.size < 32 || file.size > MAX_RECEIPT_BYTES) {
      reject(new Error('The receipt must be between 32 bytes and 1.5 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type, data: String(reader.result || '') });
    reader.onerror = () => reject(new Error('The receipt could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function CheckoutPage() {
  const { auth, refreshSession } = useApp();
  const navigate = useNavigate();
  const [view, setView] = useState(null);
  const [billing, setBilling] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentFormOpen, setPaymentFormOpen] = useState(false);
  const [paymentCurrency, setPaymentCurrency] = useState('USD');
  const [reportedAmount, setReportedAmount] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [recipientEntered, setRecipientEntered] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [receiptConfirmedSuccess, setReceiptConfirmedSuccess] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [code, setCode] = useState('');
  const [phrase, setPhrase] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notifyDone, setNotifyDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const request = view?.request;
  const instructions = view?.instructions;
  const awaitingCode = request && ['approved', 'otp_pending'].includes(request.status);
  const testPayment = billing?.history?.find((item) => item.status === 'pending');

  const load = async () => {
    const [manual, summary] = await Promise.all([
      api('/api/billing/manual-payment'),
      api('/api/billing'),
    ]);
    setView(manual);
    setBilling(summary);
    const instr = manual?.instructions;
    if (instr) {
      const defaultCurrency = instr.pkrConfigured && !instr.usdConfigured ? 'PKR' : 'USD';
      setPaymentCurrency((prev) => (prev === 'PKR' && !instr.pkrConfigured ? 'USD' : (prev || defaultCurrency)));
      if (!instr.walletConfigured) setPaymentMethod('bank_transfer');
    }
  };

  useEffect(() => {
    if (!auth.user?.id) return undefined;
    let cancelled = false;
    load()
      .catch((err) => {
        if (!cancelled) setError(err.code === 'UNAUTHENTICATED' ? 'Sign in required.' : err.message);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.user?.id]);

  const availableMethods = (instructions?.paymentMethods || []).filter((item) => item.available);
  const selectedMethodInfo = availableMethods.find((item) => item.id === paymentMethod) || availableMethods[0] || null;

  const expectedForSelected = instructions
    ? (paymentCurrency === 'PKR' ? instructions.amountPkr : instructions.amountUsd)
    : null;
  const numericReported = Number(reportedAmount);
  const hasReportedNumber = reportedAmount !== '' && Number.isFinite(numericReported) && numericReported > 0;
  const previewMismatch = expectedForSelected != null && hasReportedNumber
    ? (numericReported < expectedForSelected - 0.01
      ? `Underpayment: entered ${numericReported} ${paymentCurrency}, expected ${expectedForSelected} ${paymentCurrency}.`
      : numericReported > expectedForSelected + 0.01
        ? `Overpayment: entered ${numericReported} ${paymentCurrency}, expected ${expectedForSelected} ${paymentCurrency}.`
        : '')
    : '';
  const previewCurrencyMismatch = Boolean(
    instructions?.configured
    && instructions.supportedCurrencies?.length
    && !instructions.supportedCurrencies.includes(paymentCurrency)
  );

  const copyAccount = async (value) => {
    const target = value || selectedMethodInfo?.accountNumber || instructions?.accountNumber;
    if (!target) return;
    await navigator.clipboard.writeText(target);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const notifyMe = async () => {
    setPending(true);
    setError('');
    try {
      const res = await api('/api/billing/manual-payment/notify', { method: 'POST', body: {} });
      setNotifyDone(true);
      setNotice(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    setNotice('');
    try {
      if (!receipt) {
        throw new Error('Upload your payment receipt (PNG, JPEG, WEBP, or PDF).');
      }
      const file = await readReceipt(receipt);
      const result = await api('/api/billing/manual-payment', {
        method: 'POST',
        body: {
          paymentMethod: selectedMethodInfo?.id || paymentMethod,
          paymentCurrency,
          reportedAmount: Number(reportedAmount),
          referenceId,
          senderName,
          senderAccount,
          recipientEntered,
          paymentDate,
          receiptConfirmedSuccess,
          receipt: file,
        },
      });
      setView((current) => ({ ...current, request: result.request, instructions: result.instructions }));
      setNotice('Your payment is awaiting verification. Your subscription is not active yet.');
      setPaymentFormOpen(false);
      setReferenceId('');
      setReportedAmount('');
      setSenderName('');
      setSenderAccount('');
      setRecipientEntered('');
      setPaymentDate('');
      setReceiptConfirmedSuccess(false);
      setReceipt(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  const verify = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await api('/api/billing/manual-payment/otp', { method: 'POST', body: { code } });
      const session = await refreshSession();
      setNotice('Code accepted. Your plan is now active.');
      navigate(session.organization?.onboardingCompleted ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  const resend = async () => {
    setPending(true);
    setError('');
    try {
      const result = await api('/api/billing/manual-payment/resend', { method: 'POST', body: {} });
      setView((current) => ({ ...current, request: result.request }));
      setNotice(result.emailDelivered
        ? 'A new 6-digit code was sent to your registered email.'
        : 'The payment stays approved. Email is not configured, so the new code could not be delivered.');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  const confirmTest = async (event) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await api('/api/billing/test-confirm', {
        method: 'POST',
        body: { paymentId: testPayment.id, acknowledgement: phrase },
      });
      const session = await refreshSession();
      navigate(session.organization?.onboardingCompleted ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  const currentStep = request?.status === 'completed'
    ? 4
    : awaitingCode
      ? 4
      : request?.status === 'pending'
        ? 3
        : 2;

  const canSubmitNew = !request || ['rejected', 'completed'].includes(request.status);

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <LogoMark />
          <div className="flex items-center gap-4 text-sm">
            <Link to="/plans" className="text-slate-600 hover:text-slate-900">Change plan</Link>
            <Link to="/dashboard" className="font-semibold text-emerald-700 hover:text-emerald-800">Open dashboard</Link>
          </div>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <ol className="grid gap-3 sm:grid-cols-4">
            {[
              [1, 'Plan selected'],
              [2, 'Transfer & receipt'],
              [3, 'Admin bank check'],
              [4, 'Email OTP activation'],
            ].map(([stepNumber, label]) => {
              const done = currentStep > stepNumber || (stepNumber === 4 && request?.status === 'completed');
              const active = currentStep === stepNumber && !done;
              return (
                <li
                  key={stepNumber}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                    done
                      ? 'bg-emerald-50 text-emerald-800'
                      : active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-50 text-slate-500'
                  }`}
                >
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${
                    done ? 'bg-emerald-600 text-white' : active ? 'bg-emerald-500 text-slate-950' : 'bg-slate-200 text-slate-600'
                  }`}
                  >
                    {done ? '✓' : stepNumber}
                  </span>
                  <span>{label}</span>
                </li>
              );
            })}
          </ol>
        </div>

        {!ready && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading subscription checkout details…
          </div>
        )}

        {ready && !instructions && !request && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8">
            <h1 className="font-display text-2xl font-bold text-slate-950">No paid plan selected</h1>
            <p className="mt-2 text-sm text-slate-600">
              Choose Starter, Growth, or Business before paying. Eligible new workspaces can also start with the Free Trial.
            </p>
            <Link to="/plans" className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              Choose a plan
            </Link>
          </div>
        )}

        {ready && (instructions || request) && (
          <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
            <aside className="space-y-4">
              {instructions && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                      Selected Plan
                    </span>
                    <span className="text-xs font-medium capitalize text-slate-500">
                      Billed per {instructions.billingPeriod || 'month'}
                    </span>
                  </div>
                  <h1 className="mt-3 font-display text-3xl font-bold text-slate-950">{instructions.planName}</h1>
                  {instructions.planDescription && (
                    <p className="mt-1.5 text-sm text-slate-600">{instructions.planDescription}</p>
                  )}

                  <div className="mt-5 rounded-xl bg-[#F7F6F3] p-4 space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subscription price</span>
                      <span className="font-display text-2xl font-bold text-slate-950 tabular-nums">
                        ${instructions.amountUsd} <span className="text-sm font-medium text-slate-500">USD/{instructions.billingPeriod || 'month'}</span>
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between border-t border-slate-200/80 pt-2 text-sm">
                      <span className="text-slate-600">PKR equivalent</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {instructions.pkrConfigured
                          ? `PKR ${instructions.amountPkr.toLocaleString()}`
                          : 'PKR rate not configured'}
                      </span>
                    </div>
                    {instructions.pkrConfigured && (
                      <p className="text-xs text-slate-500">
                        Transparent rate: 1 USD = {instructions.usdPkrRate} PKR
                      </p>
                    )}
                    <div className="flex items-baseline justify-between border-t border-slate-200/80 pt-2 text-xs text-slate-600">
                      <span>Supported currency</span>
                      <span className="font-semibold text-slate-800">{instructions.supportedCurrency || 'Not configured'}</span>
                    </div>
                  </div>

                  {instructions.planHighlights?.length > 0 && (
                    <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
                      {instructions.planHighlights.slice(0, 6).map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span>Verification &amp; activation steps</span>
                </div>
                <ol className="mt-3 space-y-2.5 text-xs leading-5 text-slate-600">
                  <li><strong className="text-slate-800">1. Transfer exact amount:</strong> Send the plan amount to an active DukaanOS recipient account.</li>
                  <li><strong className="text-slate-800">2. Submit proof:</strong> Enter your transaction ID and upload the original receipt showing sender, recipient, reference, amount, date/time, and successful status.</li>
                  <li><strong className="text-slate-800">3. Admin bank review:</strong> A platform administrator checks actual bank/provider records. Submitting a receipt alone never activates a plan.</li>
                  <li><strong className="text-slate-800">4. Email OTP:</strong> After approval, enter the single-use 6-digit OTP sent to your verified email (valid 10 minutes) to unlock your workspace.</li>
                </ol>
              </section>
            </aside>

            <main className="space-y-4">
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Checkout &amp; Payment</p>
                <h2 className="mt-1 font-display text-2xl font-bold text-slate-950">Choose a payment method</h2>

                {instructions && (
                  <div className="mt-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={!instructions.configured}
                        onClick={() => setPaymentMethod('bank_transfer')}
                        className={`flex flex-col rounded-xl border p-4 text-left transition ${
                          !instructions.configured
                            ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-75'
                            : paymentMethod === 'bank_transfer'
                              ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                            <Building2 className="h-4 w-4 text-emerald-700" />
                            Bank Transfer
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            instructions.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}
                          >
                            {instructions.configured ? 'Available' : 'Not configured'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">
                          {instructions.configured
                            ? `${instructions.bankProvider} · ${instructions.supportedCurrency}`
                            : 'Recipient bank details must be configured by admin.'}
                        </p>
                      </button>

                      {instructions.configured && instructions.walletConfigured && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('mobile_wallet')}
                          className={`flex flex-col rounded-xl border p-4 text-left transition ${
                            paymentMethod === 'mobile_wallet'
                              ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <Smartphone className="h-4 w-4 text-emerald-700" />
                              Mobile Wallet
                            </span>
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              Available
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-600">
                            {instructions.walletProvider} · {instructions.supportedCurrency}
                          </p>
                        </button>
                      )}

                      <div
                        aria-disabled="true"
                        className="flex cursor-not-allowed flex-col rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-left opacity-75"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <CreditCard className="h-4 w-4 text-slate-400" />
                            Online Payment Gateway
                          </span>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            Coming soon
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">
                          Card and instant checkout integration is planned for a future release.
                        </p>
                      </div>
                    </div>

                    {!instructions.configured && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                        <div className="flex items-start gap-2.5 text-sm text-amber-950">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                          <div>
                            <p className="font-semibold">Manual customer payments are currently disabled</p>
                            <p className="mt-1 text-xs text-amber-900">
                              Before payments can be accepted, a platform administrator must configure the missing settings in Admin:
                            </p>
                            {instructions.missingLabels?.length > 0 && (
                              <ul className="mt-2 list-disc pl-4 text-xs text-amber-900 space-y-0.5">
                                {instructions.missingLabels.map((label) => (
                                  <li key={label}>{label}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            disabled
                            className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-500"
                          >
                            <Lock className="h-4 w-4" />
                            Pay Now (Unavailable)
                          </button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={pending || notifyDone}
                            onClick={notifyMe}
                          >
                            <Bell className="h-4 w-4" />
                            {notifyDone ? 'Notification requested' : 'Notify Me'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {instructions.configured && selectedMethodInfo && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Payment instructions · {selectedMethodInfo.label}
                          </p>
                          <span className="text-xs font-medium text-slate-600">
                            Currency: {selectedMethodInfo.supportedCurrency}
                          </span>
                        </div>
                        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-xs text-slate-500">Account holder name</dt>
                            <dd className="font-semibold text-slate-950">{selectedMethodInfo.accountHolderName}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Bank / provider</dt>
                            <dd className="font-semibold text-slate-950">{selectedMethodInfo.provider}</dd>
                          </div>
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500">Account number / IBAN</dt>
                            <dd className="mt-1 flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-white px-3 py-1.5 font-mono text-sm font-semibold text-slate-950 ring-1 ring-slate-200">
                                {selectedMethodInfo.accountNumber}
                              </span>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                                onClick={() => copyAccount(selectedMethodInfo.accountNumber)}
                              >
                                <Copy className="h-3.5 w-3.5" />
                                {copied ? 'Copied' : 'Copy'}
                              </button>
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </div>
                )}

                {request && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm space-y-1">
                    <p>
                      Status: <span className="font-semibold">{PAYMENT_STATUS[request.status] || request.status}</span>
                      {request.referenceId ? ` · Ref: ${request.referenceId}` : ''}
                    </p>
                    {request.reportedAmount != null && (
                      <p className="text-slate-600">
                        Reported: <span className="font-medium">{request.reportedAmount} {request.reportedCurrency}</span>
                        {' · '}Expected: <span className="font-medium">{request.expectedAmount} {request.expectedCurrency}</span>
                        {request.exchangeRateUsed ? ` (Rate: 1 USD = ${request.exchangeRateUsed} PKR)` : ''}
                      </p>
                    )}
                    {request.flags?.length > 0 && (
                      <p className="text-amber-800">
                        Flags: {request.flags.map((flag) => FLAG_LABELS[flag] || flag).join(', ')}
                      </p>
                    )}
                  </div>
                )}

                {notice && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
                {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

                {request?.status === 'completed' && (
                  <p className="mt-4 text-sm font-medium text-emerald-800">This payment is complete. Your plan is active.</p>
                )}
                {request?.status === 'pending' && (
                  <p className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
                    <Clock className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>Your payment is awaiting verification. Your subscription is not active yet.</span>
                  </p>
                )}
                {request?.status === 'rejected' && (
                  <p className="mt-4 text-sm text-rose-700">This request was rejected after review. You can submit a corrected transfer below.</p>
                )}

                {awaitingCode && (
                  <form onSubmit={verify} className="mt-5 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <Field label="6-digit email verification OTP" hint="Enter the single-use 6-digit OTP sent to your registered email. It expires in 10 minutes (max 5 attempts).">
                      <input
                        className={inputClass}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={pending || code.length !== 6}>{pending ? 'Checking…' : 'Verify OTP & activate plan'}</Button>
                      <Button type="button" variant="secondary" disabled={pending} onClick={resend}>Resend code</Button>
                    </div>
                    {request.status === 'approved' && (
                      <p className="text-sm text-amber-800">The payment is approved, and the plan stays inactive until the email OTP is confirmed. If the email did not arrive, use Resend code after SMTP mail is configured.</p>
                    )}
                  </form>
                )}

                {canSubmitNew && instructions?.configured && !paymentFormOpen && (
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <Button type="button" onClick={() => setPaymentFormOpen(true)}>
                      Pay Now — Submit Transfer &amp; Receipt
                    </Button>
                    <p className="text-xs text-slate-500">
                      Only click after you have sent the transfer to {selectedMethodInfo?.provider}.
                    </p>
                  </div>
                )}

                {canSubmitNew && instructions?.configured && paymentFormOpen && (
                  <form onSubmit={submit} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-slate-900">Submit payment details ({selectedMethodInfo?.label})</h3>
                      <button type="button" className="text-xs font-medium text-slate-500 hover:text-slate-800" onClick={() => setPaymentFormOpen(false)}>
                        Hide form
                      </button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Payment currency">
                        <select className={inputClass} value={paymentCurrency} onChange={(event) => setPaymentCurrency(event.target.value)}>
                          <option value="USD">USD (${instructions.amountUsd})</option>
                          <option value="PKR" disabled={!instructions.pkrConfigured}>
                            {instructions.pkrConfigured
                              ? `PKR (${instructions.amountPkr.toLocaleString()})`
                              : 'PKR (exchange rate not configured)'}
                          </option>
                        </select>
                      </Field>
                      <Field label={`Amount paid (${paymentCurrency})`} hint={expectedForSelected != null ? `Exact amount due: ${expectedForSelected} ${paymentCurrency}` : ''}>
                        <input
                          className={inputClass}
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={reportedAmount}
                          onChange={(event) => setReportedAmount(event.target.value)}
                        />
                      </Field>
                    </div>

                    {previewCurrencyMismatch && (
                      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        Currency mismatch: recipient account supports {instructions.supportedCurrency}. This submission will be flagged.
                      </p>
                    )}
                    {previewMismatch && (
                      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {previewMismatch}
                      </p>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Transaction or reference ID">
                        <input className={inputClass} value={referenceId} onChange={(event) => setReferenceId(event.target.value)} required minLength={4} maxLength={80} autoComplete="off" />
                      </Field>
                      <Field label="Payment date & time">
                        <input className={inputClass} type="datetime-local" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
                      </Field>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Sender account holder name">
                        <input className={inputClass} required minLength={2} maxLength={120} value={senderName} onChange={(event) => setSenderName(event.target.value)} />
                      </Field>
                      <Field label="Sender account / mobile number">
                        <input className={inputClass} required minLength={3} maxLength={80} value={senderAccount} onChange={(event) => setSenderAccount(event.target.value)} />
                      </Field>
                    </div>

                    <Field label="Recipient account / provider shown on receipt" hint={`Must match ${selectedMethodInfo?.provider} · ${selectedMethodInfo?.accountNumber}`}>
                      <input className={inputClass} required minLength={3} maxLength={120} value={recipientEntered} onChange={(event) => setRecipientEntered(event.target.value)} />
                    </Field>

                    <Field
                      label="Payment receipt (required)"
                      hint="PNG, JPEG, WEBP, or PDF (max 1.5 MB). Must show sender details, recipient details, transaction reference, amount & currency, date/time, and successful payment status."
                    >
                      <div className="flex items-center gap-2">
                        <Upload className="h-4 w-4 shrink-0 text-slate-400" />
                        <input
                          className={inputClass}
                          type="file"
                          required
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          onChange={(event) => setReceipt(event.target.files?.[0] || null)}
                        />
                      </div>
                    </Field>

                    <label className="flex items-start gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={receiptConfirmedSuccess}
                        onChange={(event) => setReceiptConfirmedSuccess(event.target.checked)}
                      />
                      <span>My receipt clearly shows sender details, recipient details, transaction reference, amount &amp; currency, date/time, and successful payment status.</span>
                    </label>

                    <Button type="submit" disabled={pending}>{pending ? 'Submitting…' : 'Submit payment for verification'}</Button>
                  </form>
                )}
              </section>

              {testPayment && billing?.payments?.mode !== 'live' && (
                <details className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm">
                  <summary className="cursor-pointer font-medium">Test confirmation (non-production only)</summary>
                  <form onSubmit={confirmTest} className="mt-3 space-y-3">
                    <Field label="Type CONFIRM TEST PAYMENT" hint="Records a labelled test payment. It does not charge a card.">
                      <input className={inputClass} value={phrase} onChange={(event) => setPhrase(event.target.value)} autoComplete="off" />
                    </Field>
                    <Button type="submit" variant="secondary" disabled={pending}>Submit test confirmation</Button>
                  </form>
                </details>
              )}
            </main>
          </div>
        )}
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
            {sub.status === 'pending_payment' && (
              <Link to="/checkout" className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Pay now</Link>
            )}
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
      {!billing?.entitlements?.staff && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-white p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Locked · Business ($100/mo)</p>
            <h2 className="mt-1 font-semibold text-slate-900">Staff roles & permissions</h2>
            <p className="mt-1 text-sm text-slate-600">Invite admins, staff, and read-only viewers to this workspace on Business ($100/mo) or Free ($0).</p>
          </div>
          <Button variant="primary" onClick={() => change('business')}>Upgrade to Business</Button>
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
