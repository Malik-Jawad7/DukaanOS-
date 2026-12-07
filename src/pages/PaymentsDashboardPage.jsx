import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Plus,
  AlertTriangle,
  ShieldCheck,
  History,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS } from '../data/paymentMockData';
import { GATEWAY_PROVIDERS } from '../services/paymentGateway';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import TransactionDetailModal from '../components/payments/TransactionDetailModal';

export default function PaymentsDashboardPage() {
  const navigate = useNavigate();
  const { payments, formatMoney, updatePaymentStatus } = useApp();
  const [selectedTx, setSelectedTx] = useState(null);
  const [gatewayModalOpen, setGatewayModalOpen] = useState(false);

  const metrics = useMemo(() => {
    // Only Completed transactions count toward Total Received and Total Sent
    const totalReceived = payments
      .filter((p) => p.direction === 'received' && p.status === 'Completed')
      .reduce((sum, p) => sum + p.amountReceived, 0);

    const totalSent = payments
      .filter((p) => p.direction === 'sent' && p.status === 'Completed')
      .reduce((sum, p) => sum + p.amountPaid, 0);

    const pendingList = payments.filter((p) => p.status === 'Pending');
    const pendingAmount = pendingList.reduce((sum, p) => sum + p.transactionAmount, 0);

    const completedCount = payments.filter((p) => p.status === 'Completed').length;

    return {
      totalReceived,
      totalSent,
      pendingList,
      pendingAmount,
      completedCount,
    };
  }, [payments]);

  const methodBreakdown = useMemo(() => {
    const completed = payments.filter((p) => p.status === 'Completed');
    const totalVolume = completed.reduce(
      (sum, p) => sum + (p.direction === 'received' ? p.amountReceived : p.amountPaid),
      0
    );

    return PAYMENT_METHODS.map((method) => {
      const matching = completed.filter((p) => p.paymentMethod === method);
      const volume = matching.reduce(
        (sum, p) => sum + (p.direction === 'received' ? p.amountReceived : p.amountPaid),
        0
      );
      const pct = totalVolume > 0 ? Math.round((volume / totalVolume) * 100) : 0;
      return {
        method,
        count: matching.length,
        volume,
        pct,
      };
    }).sort((a, b) => b.volume - a.volume);
  }, [payments]);

  const monthlyActivity = useMemo(() => {
    const buckets = new Map();
    for (const payment of payments) {
      if (payment.status !== 'Completed' || !payment.date) continue;
      const label = new Date(`${payment.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      if (!buckets.has(payment.date.slice(0, 7))) {
        buckets.set(payment.date.slice(0, 7), { month: label, received: 0, sent: 0 });
      }
      const bucket = buckets.get(payment.date.slice(0, 7));
      if (payment.direction === 'received') bucket.received += Number(payment.amountReceived || 0);
      else bucket.sent += Number(payment.amountPaid || 0);
    }
    const rows = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map((entry) => entry[1]);
    return rows.length ? rows : [{ month: 'No payments', received: 0, sent: 0 }];
  }, [payments]);

  const recentTransactions = useMemo(() => payments.slice(0, 6), [payments]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments Overview"
        subtitle="Track settled cash inflows, supplier disbursements, pending clearances, and channel mix"
        actions={
          <>
            <Button variant="secondary" onClick={() => setGatewayModalOpen(true)}>
              <ShieldCheck className="h-4 w-4" />
              Gateway Readiness
            </Button>
            <Button variant="secondary" onClick={() => navigate('/payments/sent', { state: { openNew: true } })}>
              <ArrowUpRight className="h-4 w-4" />
              Send Payment
            </Button>
            <Button onClick={() => navigate('/payments/received', { state: { openNew: true } })}>
              <Plus className="h-4 w-4" />
              Record Received
            </Button>
          </>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Received"
          value={formatMoney(metrics.totalReceived)}
          trend="Completed only"
          trendLabel="Customer inflows"
          icon={ArrowDownLeft}
          positive
          accent="emerald"
        />
        <StatCard
          label="Total Sent"
          value={formatMoney(metrics.totalSent)}
          trend="Completed only"
          trendLabel="Supplier & party payouts"
          icon={ArrowUpRight}
          positive
          accent="navy"
        />
        <StatCard
          label="Pending Payments"
          value={formatMoney(metrics.pendingAmount)}
          trend={`${metrics.pendingList.length} pending`}
          trendLabel="Excluded from settled totals"
          icon={Clock}
          positive={metrics.pendingList.length === 0}
          accent="amber"
        />
        <StatCard
          label="Completed Transactions"
          value={metrics.completedCount}
          trend={`${payments.length} total logged`}
          trendLabel="Completed status, not a receipt"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
      </div>

      {/* Monthly Activity Chart + Pending Payment Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Monthly Payment Activity"
            subtitle="Completed cash received vs. outgoing disbursements"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/payments/history')}>
                <History className="h-3.5 w-3.5" />
                Full Ledger
              </Button>
            }
          />
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyActivity} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoney(v, true)}
                  width={74}
                />
                <Tooltip
                  formatter={(val, name) => [formatMoney(val), name]}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="received" name="Cash Received" fill="#10B981" radius={[5, 5, 0, 0]} maxBarSize={32} />
                <Bar dataKey="sent" name="Cash Sent" fill="#0F172A" radius={[5, 5, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Pending Payment Alerts */}
        <Card className="flex flex-col">
          <CardHeader
            title="Pending Payment Alerts"
            subtitle={`${metrics.pendingList.length} awaiting clearance`}
          />
          <div className="space-y-3 flex-1">
            {metrics.pendingList.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No pending payments. All transactions have been settled or closed.
              </div>
            ) : (
              metrics.pendingList.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedTx(item)}
                  className="p-3 rounded-xl border border-amber-200/70 bg-amber-50/40 hover:bg-amber-50/80 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {item.partyName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.direction === 'received' ? 'Incoming' : 'Outgoing'} · {item.paymentMethod}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                      {formatMoney(item.transactionAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono text-slate-500">{item.referenceId}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        updatePaymentStatus(item.id, 'Completed');
                      }}
                    >
                      Mark Completed
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Payment Method Breakdown + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Payment Method Breakdown"
            subtitle="Settled volume across supported channels"
          />
          <div className="space-y-3.5">
            {methodBreakdown.map((item) => (
              <div key={item.method} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{item.method}</span>
                    <span className="text-[11px] text-slate-400">({item.count} txns)</span>
                  </div>
                  <div className="tabular-nums">
                    <span className="font-semibold text-slate-900">{formatMoney(item.volume)}</span>
                    <span className="text-slate-400 ml-1.5">{item.pct}%</span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.max(item.volume > 0 ? 4 : 0, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Payment Transactions"
            subtitle="Click any transaction to inspect accounting details & receipt"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/payments/history')}>
                View All <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => {
              const isReceived = tx.direction === 'received';
              return (
                <div
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isReceived
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isReceived ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{tx.partyName}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {tx.paymentMethod} · {tx.date} · {tx.referenceId}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        isReceived ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {isReceived ? `+${formatMoney(tx.transactionAmount)}` : `-${formatMoney(tx.transactionAmount)}`}
                    </p>
                    <div className="mt-1">
                      <Badge dot>{tx.status}</Badge>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <TransactionDetailModal
        transaction={selectedTx}
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
      />

      {/* Gateway Readiness Modal */}
      <Modal
        open={gatewayModalOpen}
        onClose={() => setGatewayModalOpen(false)}
        title="Payment Gateway Readiness"
        subtitle="Frontend architecture prepared for future authorised merchant integrations"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 leading-relaxed">
            All payments in this release operate in <strong>local ledger mode</strong> using mock data. Live merchant transfers require approved merchant onboarding, official provider documentation, secure backend signing, and verified webhooks.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {GATEWAY_PROVIDERS.map((gw) => (
              <div
                key={gw.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">{gw.name}</p>
                  <Badge variant="info">{gw.readiness}</Badge>
                </div>
                <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
                  {gw.requirements.map((req, idx) => (
                    <li key={idx}>{req}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
