import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, Plus, Printer, Wallet, Eye } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { documentHtml, printDocument } from '../lib/printDocument';
import { PAYMENT_METHODS, PAYMENT_STATUSES } from '../data/paymentMockData';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import ReceiptUpload from '../components/payments/ReceiptUpload';
import TransactionDetailModal from '../components/payments/TransactionDetailModal';

export default function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { suppliers, purchases, payments, formatMoney, settleSupplierPayable, activeBusiness } = useApp();

  const supplier = suppliers.find((s) => s.id === id);
  const [settleOpen, setSettleOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(supplier?.outstandingPayable || 0);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [channelDetails, setChannelDetails] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [payStatus, setPayStatus] = useState('Completed');
  const [receipt, setReceipt] = useState(null);
  const [selectedTx, setSelectedTx] = useState(null);

  const supplierOrders = useMemo(
    () => purchases.filter((p) => p.supplierId === id),
    [purchases, id]
  );

  const supplierPayments = useMemo(
    () => payments.filter((p) => p.direction === 'sent' && p.partyId === id),
    [payments, id]
  );

  const totalSettledPaid = useMemo(
    () =>
      supplierPayments
        .filter((p) => p.status === 'Completed')
        .reduce((sum, p) => sum + p.amountPaid, 0),
    [supplierPayments]
  );

  if (!supplier) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-900">Supplier not found</p>
        <Button variant="secondary" onClick={() => navigate('/suppliers')}>
          <ArrowLeft className="h-4 w-4" /> Back to Suppliers
        </Button>
      </div>
    );
  }

  const orderColumns = [
    {
      key: 'id',
      header: 'PO #',
      render: (row) => <span className="font-semibold text-slate-900 tabular-nums">{row.id}</span>,
    },
    { key: 'date', header: 'Date' },
    {
      key: 'items',
      header: 'Items',
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'totalCost',
      header: 'Cost',
      align: 'right',
      render: (row) => (
        <span className="font-semibold tabular-nums">{formatMoney(row.totalCost)}</span>
      ),
    },
    {
      key: 'paymentStatus',
      header: 'Status',
      render: (row) => <Badge dot>{row.paymentStatus}</Badge>,
    },
  ];

  const paymentColumns = [
    {
      key: 'id',
      header: 'Transaction #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400">{row.date}</p>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method & Ref',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{row.paymentMethod}</p>
          <p className="text-[11px] font-mono text-slate-400">{row.referenceId}</p>
        </div>
      ),
    },
    {
      key: 'amountPaid',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatMoney(row.transactionAmount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge dot>{row.status}</Badge>,
    },
    {
      key: 'inspect',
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
        </Button>
      ),
    },
  ];

  const handleSettle = (e) => {
    e.preventDefault();
    settleSupplierPayable(supplier.id, payAmount, {
      paymentMethod,
      channelDetails: channelDetails.trim() || undefined,
      referenceId: referenceId.trim() || undefined,
      status: payStatus,
      receipt,
    });
    setSettleOpen(false);
    setChannelDetails('');
    setReferenceId('');
    setReceipt(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={
          <button
            type="button"
            onClick={() => navigate('/suppliers')}
            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Suppliers
          </button>
        }
        title={supplier.name}
        subtitle={`${supplier.category} · Contact: ${supplier.contactPerson}`}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => printDocument({
                title: `Ledger ${supplier.name}`,
                html: documentHtml({
                  business: activeBusiness,
                  title: `Supplier ledger · ${supplier.name}`,
                  meta: [
                    ['Contact', supplier.contactPerson],
                    ['Phone', supplier.phone],
                    ['Payable', formatMoney(supplier.outstandingPayable)],
                  ],
                  columns: [
                    { label: 'Purchase' },
                    { label: 'Date' },
                    { label: 'Status' },
                    { label: 'Total', right: true },
                  ],
                  rows: supplierOrders.map((row) => [row.id, row.date, row.paymentStatus, formatMoney(row.totalCost)]),
                  note: 'Payments are listed separately in this supplier record. Payable is the balance saved for this supplier.',
                }),
              })}
            >
              <Printer className="h-4 w-4" />
              Print ledger
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPayAmount(supplier.outstandingPayable || 1000);
                setSettleOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              Send Payment
            </Button>
            <Button onClick={() => navigate('/purchases', { state: { openNew: true } })}>
              <Plus className="h-4 w-4" />
              New Purchase Order
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Supplied"
          value={formatMoney(supplier.totalSupplied)}
          trend={`Last: ${supplier.lastPurchaseDate}`}
          trendLabel="Lifetime procurement"
          positive
          accent="emerald"
        />
        <StatCard
          label="Outstanding Payable"
          value={formatMoney(supplier.outstandingPayable)}
          trend={supplier.outstandingPayable === 0 ? 'Paid' : 'Pending'}
          trendLabel={`Terms: ${supplier.paymentTerms}`}
          positive={supplier.outstandingPayable === 0}
          accent={supplier.outstandingPayable > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Completed Payments Sent"
          value={formatMoney(totalSettledPaid)}
          trend={`${supplierPayments.filter((p) => p.status === 'Completed').length} settled`}
          trendLabel="Excludes pending payouts"
          positive
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Card>
          <CardHeader title="Supplier Contact" />
          <div className="space-y-3 text-xs text-slate-600">
            <div className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 text-slate-400" />
              <span>{supplier.phone}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 text-slate-400" />
              <span>{supplier.email}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-slate-400" />
              <span>{supplier.city}</span>
            </div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Payment Transaction History</h3>
            <DataTable
              columns={paymentColumns}
              data={supplierPayments}
              emptyTitle="No outgoing payments logged"
              emptyDescription="Send a payment to track disbursements to this supplier."
              onRowClick={(row) => setSelectedTx(row)}
            />
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Purchase History</h3>
            <DataTable
              columns={orderColumns}
              data={supplierOrders}
              emptyTitle="No purchase orders recorded"
              emptyDescription="Create a purchase order to replenish stock from this vendor."
            />
          </div>
        </div>
      </div>

      <Modal
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        title="Send Supplier Payment"
        subtitle={`Current outstanding payable: ${formatMoney(supplier.outstandingPayable)}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSettle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Amount</label>
              <input
                type="number"
                required
                min={1}
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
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
                Account / Wallet Details (Non-sensitive only)
              </label>
              <input
                type="text"
                value={channelDetails}
                onChange={(e) => setChannelDetails(e.target.value)}
                placeholder="e.g., HBL Business ···· 9104"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reference Number</label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="e.g., HBL-882104"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Transfer Receipt (Optional)
              </label>
              <ReceiptUpload value={receipt} onChange={setReceipt} />
            </div>
          </div>
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setSettleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Payment</Button>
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
