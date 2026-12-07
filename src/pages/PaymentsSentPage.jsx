import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Plus,
  Search,
  ShieldAlert,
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

export default function PaymentsSentPage() {
  const location = useLocation();
  const { payments, suppliers, purchases, recordPayment, formatMoney } = useApp();

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [selectedTx, setSelectedTx] = useState(null);

  // Form state
  const [recipientMode, setRecipientMode] = useState('supplier'); // 'supplier' | 'other'
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [otherRecipientName, setOtherRecipientName] = useState('');
  const [otherRecipientContact, setOtherRecipientContact] = useState('');
  const [linkedDocId, setLinkedDocId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [channelDetails, setChannelDetails] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState('Completed');
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (location.state?.openNew) setCreateOpen(true);
  }, [location.state]);

  const sentPayments = useMemo(
    () => payments.filter((p) => p.direction === 'sent'),
    [payments]
  );

  const filtered = useMemo(() => {
    return sentPayments.filter((p) => {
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
  }, [sentPayments, search, methodFilter, statusFilter]);

  const summary = useMemo(() => {
    const completedAmount = sentPayments
      .filter((p) => p.status === 'Completed')
      .reduce((s, p) => s + p.amountPaid, 0);
    const pendingAmount = sentPayments
      .filter((p) => p.status === 'Pending')
      .reduce((s, p) => s + p.transactionAmount, 0);
    const totalPayables = suppliers.reduce((s, sup) => s + sup.outstandingPayable, 0);
    return { completedAmount, pendingAmount, totalPayables };
  }, [sentPayments, suppliers]);

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      setFormError('Please enter a valid payment amount greater than 0.');
      return;
    }

    const partyName =
      recipientMode === 'supplier' ? selectedSupplier?.name : otherRecipientName.trim();
    const partyContact =
      recipientMode === 'supplier' ? selectedSupplier?.phone : otherRecipientContact.trim();

    if (!partyName) {
      setFormError('Recipient name is required.');
      return;
    }

    recordPayment({
      direction: 'sent',
      partyType: recipientMode === 'supplier' ? 'supplier' : 'other',
      partyId: recipientMode === 'supplier' ? supplierId : null,
      partyName,
      partyContact,
      linkedDocId: linkedDocId.trim(),
      transactionAmount: numericAmount,
      paymentMethod,
      channelDetails: channelDetails.trim() || paymentMethod,
      referenceId: referenceId.trim() || `SNT-${Date.now().toString().slice(-6)}`,
      date,
      time: new Date().toTimeString().slice(0, 5),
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
    setOtherRecipientName('');
    setOtherRecipientContact('');
  };

  const columns = [
    {
      key: 'id',
      header: 'Transaction',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400 tabular-nums">{row.date}</p>
        </div>
      ),
    },
    {
      key: 'partyName',
      header: 'Recipient',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.partyName}</p>
          <p className="text-[11px] text-slate-500">{row.channelDetails || row.paymentMethod}</p>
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
      key: 'amountPaid',
      header: 'Amount Sent',
      align: 'right',
      render: (row) => (
        <div className="tabular-nums">
          <p className="font-semibold text-slate-900">
            {formatMoney(row.status === 'Completed' ? row.amountPaid : row.transactionAmount)}
          </p>
          {row.status !== 'Completed' && (
            <p className="text-[10px] text-slate-400">Paid: {formatMoney(0)}</p>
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
        title="Payments Sent"
        subtitle="Record supplier settlements and outgoing transfers with receipt tracking"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Payment Sent
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Settled Sent"
          value={formatMoney(summary.completedAmount)}
          trend={`${sentPayments.filter((p) => p.status === 'Completed').length} completed`}
          trendLabel="Completed disbursements"
          icon={CheckCircle2}
          positive
          accent="navy"
        />
        <StatCard
          label="Pending Payouts"
          value={formatMoney(summary.pendingAmount)}
          trend={`${sentPayments.filter((p) => p.status === 'Pending').length} pending`}
          trendLabel="Awaiting clearance"
          icon={Clock}
          positive={summary.pendingAmount === 0}
          accent="amber"
        />
        <StatCard
          label="Supplier Payables"
          value={formatMoney(summary.totalPayables)}
          trend="Outstanding bills"
          trendLabel="Across supplier directory"
          icon={ArrowUpRight}
          positive={summary.totalPayables === 0}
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
              placeholder="Search recipient, transaction ID, or reference number..."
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
        emptyTitle="No outgoing payments match your filter"
        emptyDescription="Record a supplier payout or clear your active filters."
        onRowClick={(row) => setSelectedTx(row)}
      />

      {/* Record Payment Sent Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Payment Sent"
        subtitle="Log an outgoing transfer to a supplier or vendor"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-600">
            <ShieldAlert className="h-4 w-4 text-slate-500 shrink-0" />
            <span>
              Security reminder: Only record non-sensitive labels (e.g., bank name or last 4 digits). Never enter PINs, OTPs, or banking passwords.
            </span>
          </div>

          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setRecipientMode('supplier')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                recipientMode === 'supplier' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Existing Supplier
            </button>
            <button
              type="button"
              onClick={() => setRecipientMode('other')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                recipientMode === 'other' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Other Party
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {recipientMode === 'supplier' ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — Payable: {formatMoney(s.outstandingPayable)}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient Name
                  </label>
                  <input
                    type="text"
                    required
                    value={otherRecipientName}
                    onChange={(e) => setOtherRecipientName(e.target.value)}
                    placeholder="e.g., Lahore Logistics Courier"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient Contact
                  </label>
                  <input
                    type="text"
                    value={otherRecipientContact}
                    onChange={(e) => setOtherRecipientContact(e.target.value)}
                    placeholder="+92 300 0000000"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount Sent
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

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bank / Easypaisa / JazzCash / Raast Details (Non-sensitive)
              </label>
              <input
                type="text"
                value={channelDetails}
                onChange={(e) => setChannelDetails(e.target.value)}
                placeholder="e.g., HBL Business ···· 9104 or Easypaisa Merchant ···· 4538"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Transaction Reference Number
              </label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="e.g., HBL-TXN-882104"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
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
                Linked Purchase Order (Optional)
              </label>
              <select
                value={linkedDocId}
                onChange={(e) => setLinkedDocId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">None</option>
                {purchases.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.id} · {po.supplierName}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remittance notes..."
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upload Transfer Receipt
              </label>
              <ReceiptUpload value={receipt} onChange={setReceipt} />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Outgoing Payment</Button>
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
