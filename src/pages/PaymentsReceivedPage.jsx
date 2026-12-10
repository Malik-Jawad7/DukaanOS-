import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Plus,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS, PAYMENT_STATUSES } from '../data/paymentMockData';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import ReceiptUpload from '../components/payments/ReceiptUpload';
import TransactionDetailModal from '../components/payments/TransactionDetailModal';

export default function PaymentsReceivedPage() {
  const location = useLocation();
  const { payments, customers, sales, recordPayment, formatMoney } = useApp();

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [selectedTx, setSelectedTx] = useState(null);

  // Form state
  const [customerMode, setCustomerMode] = useState('existing'); // 'existing' | 'custom'
  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [customName, setCustomName] = useState('');
  const [customContact, setCustomContact] = useState('');
  const [linkedDocId, setLinkedDocId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [channelDetails, setChannelDetails] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(new Date().toTimeString().slice(0, 5));
  const [status, setStatus] = useState('Pending');
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (location.state?.openNew) setCreateOpen(true);
  }, [location.state]);

  const receivedPayments = useMemo(
    () => payments.filter((p) => p.direction === 'received'),
    [payments]
  );

  const filtered = useMemo(() => {
    return receivedPayments.filter((p) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.partyName.toLowerCase().includes(q) ||
        (p.referenceId || '').toLowerCase().includes(q);
      const matchMethod = methodFilter === 'All' || p.paymentMethod === methodFilter;
      const matchStatus = statusFilter === 'All' || p.status === statusFilter;
      return matchQ && matchMethod && matchStatus;
    });
  }, [receivedPayments, search, methodFilter, statusFilter]);

  const summary = useMemo(() => {
    const completedAmount = receivedPayments
      .filter((p) => p.status === 'Completed')
      .reduce((s, p) => s + p.amountReceived, 0);
    const pendingAmount = receivedPayments
      .filter((p) => p.status === 'Pending')
      .reduce((s, p) => s + p.transactionAmount, 0);
    const totalOutstanding = customers.reduce((s, c) => s + c.outstandingBalance, 0);
    return { completedAmount, pendingAmount, totalOutstanding };
  }, [receivedPayments, customers]);

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      setFormError('Please enter a valid received amount greater than 0.');
      return;
    }

    const partyName = customerMode === 'existing' ? selectedCustomer?.name : customName.trim();
    const partyContact =
      customerMode === 'existing' ? selectedCustomer?.phone : customContact.trim();

    if (!partyName) {
      setFormError('Customer name is required.');
      return;
    }

    recordPayment({
      direction: 'received',
      partyType: customerMode === 'existing' ? 'customer' : 'other',
      partyId: customerMode === 'existing' ? customerId : null,
      partyName,
      partyContact,
      linkedDocId: linkedDocId.trim(),
      transactionAmount: numericAmount,
      paymentMethod,
      channelDetails: channelDetails.trim() || paymentMethod,
      referenceId: referenceId.trim() || `RCV-${Date.now().toString().slice(-6)}`,
      date,
      time,
      status,
      notes: notes.trim(),
      receipt,
    });

    setCreateOpen(false);
    setAmount('');
    setChannelDetails('');
    setReferenceId('');
    setLinkedDocId('');
    setNotes('');
    setReceipt(null);
    setCustomName('');
    setCustomContact('');
  };

  const columns = [
    {
      key: 'id',
      header: 'Transaction',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {row.date} · {row.time}
          </p>
        </div>
      ),
    },
    {
      key: 'partyName',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.partyName}</p>
          <p className="text-[11px] text-slate-500">{row.partyContact || 'Walk-in'}</p>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method & Reference',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{row.paymentMethod}</p>
          <p className="text-[11px] font-mono text-slate-400">{row.referenceId}</p>
        </div>
      ),
    },
    {
      key: 'amountReceived',
      header: 'Amount Received',
      align: 'right',
      render: (row) => (
        <div className="tabular-nums">
          <p className="font-semibold text-emerald-700">
            {formatMoney(row.status === 'Completed' ? row.amountReceived : row.transactionAmount)}
          </p>
          {row.status !== 'Completed' && (
            <p className="text-[10px] text-slate-400">Settled: {formatMoney(0)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'receipt',
      header: 'Receipt',
      render: (row) =>
        row.receipt ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
            <FileCheck2 className="h-3.5 w-3.5" /> Attached
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge dot>{row.status}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTx(row);
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          Details
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments Received"
        subtitle="Record incoming customer payments, attach transfer screenshots, and reconcile balances"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Payment Received
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Settled Received"
          value={formatMoney(summary.completedAmount)}
          trend={`${receivedPayments.filter((p) => p.status === 'Completed').length} completed`}
          trendLabel="Counted in cash received"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
        <StatCard
          label="Pending Clearances"
          value={formatMoney(summary.pendingAmount)}
          trend={`${receivedPayments.filter((p) => p.status === 'Pending').length} pending`}
          trendLabel="Not yet settled"
          icon={Clock}
          positive={summary.pendingAmount === 0}
          accent="amber"
        />
        <StatCard
          label="Customer Receivables"
          value={formatMoney(summary.totalOutstanding)}
          trend="Open balances"
          trendLabel="Across customer ledger"
          icon={ArrowDownLeft}
          positive={summary.totalOutstanding === 0}
        />
      </div>

      {/* Filter Bar */}
      <Card padding="p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, transaction ID, or reference ID..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Payment Methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Statuses</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        emptyTitle="No received payments match your filter"
        emptyDescription="Record a new customer payment or clear your active filters."
        onRowClick={(row) => setSelectedTx(row)}
      />

      {/* Record Payment Received Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Payment Received"
        subtitle="Record money received from a customer in this workspace"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          {/* Customer Selector Mode */}
          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setCustomerMode('existing')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                customerMode === 'existing' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Existing Customer
            </button>
            <button
              type="button"
              onClick={() => setCustomerMode('custom')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                customerMode === 'custom' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Other / Walk-in
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {customerMode === 'existing' ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}) — Balance: {formatMoney(c.outstandingBalance)}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g., Salman Traders"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Phone / Email
                  </label>
                  <input
                    type="text"
                    value={customContact}
                    onChange={(e) => setCustomContact(e.target.value)}
                    placeholder="+92 300 0000000"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount Received
              </label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Transaction / Reference ID
              </label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="e.g., EP-9928412 or IBFT-4821"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Time
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked Invoice (Optional)
              </label>
              <select
                value={linkedDocId}
                onChange={(e) => setLinkedDocId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">None</option>
                {sales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.customerName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Channel / Account Label (Non-sensitive)
              </label>
              <input
                type="text"
                value={channelDetails}
                onChange={(e) => setChannelDetails(e.target.value)}
                placeholder="e.g., Meezan Bank IBFT ···· 4821"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional settlement memo..."
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upload Receipt / Screenshot
              </label>
              <ReceiptUpload value={receipt} onChange={setReceipt} />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Received Payment</Button>
          </div>
        </form>
      </Modal>

      <TransactionDetailModal
        transaction={selectedTx}
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
