import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, Plus, Printer, Wallet, Eye } from 'lucide-react';
import { useApp, calcSaleTotals } from '../context/AppContext';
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

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { customers, sales, payments, formatMoney, recordCustomerPayment, activeBusiness } = useApp();

  const customer = customers.find((c) => c.id === id);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(customer?.outstandingBalance || 0);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [referenceId, setReferenceId] = useState('');
  const [payStatus, setPayStatus] = useState('Completed');
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [selectedTx, setSelectedTx] = useState(null);

  const customerSales = useMemo(
    () => sales.filter((s) => s.customerId === id),
    [sales, id]
  );

  const customerPayments = useMemo(
    () => payments.filter((p) => p.direction === 'received' && p.partyId === id),
    [payments, id]
  );

  const totalSettledReceived = useMemo(
    () =>
      customerPayments
        .filter((p) => p.status === 'Completed')
        .reduce((sum, p) => sum + p.amountReceived, 0),
    [customerPayments]
  );

  if (!customer) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-900">Customer not found</p>
        <Button variant="secondary" onClick={() => navigate('/customers')}>
          <ArrowLeft className="h-4 w-4" /> Back to Customers
        </Button>
      </div>
    );
  }

  const invoiceColumns = [
    {
      key: 'id',
      header: 'Invoice #',
      render: (row) => <span className="font-semibold text-slate-900 tabular-nums">{row.id}</span>,
    },
    { key: 'date', header: 'Date' },
    { key: 'paymentMethod', header: 'Payment Method' },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (row) => (
        <span className="font-semibold tabular-nums">{formatMoney(calcSaleTotals(row).total)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge dot>{row.status}</Badge>,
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
      key: 'amountReceived',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-emerald-700 tabular-nums">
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

  const handlePayment = (e) => {
    e.preventDefault();
    recordCustomerPayment(customer.id, payAmount, {
      paymentMethod,
      referenceId: referenceId.trim() || undefined,
      status: payStatus,
      notes: notes.trim() || undefined,
      receipt,
    });
    setPayOpen(false);
    setReferenceId('');
    setNotes('');
    setReceipt(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={
          <button
            type="button"
            onClick={() => navigate('/customers')}
            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Customers
          </button>
        }
        title={customer.name}
        subtitle={`${customer.segment} · Contact: ${customer.contactName}`}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => printDocument({
                title: `Ledger ${customer.name}`,
                html: documentHtml({
                  business: activeBusiness,
                  title: `Customer ledger · ${customer.name}`,
                  meta: [
                    ['Contact', customer.contactName],
                    ['Phone', customer.phone],
                    ['Outstanding', formatMoney(customer.outstandingBalance)],
                  ],
                  columns: [
                    { label: 'Invoice' },
                    { label: 'Date' },
                    { label: 'Status' },
                    { label: 'Total', right: true },
                  ],
                  rows: customerSales.map((row) => [row.id, row.date, row.status, formatMoney(calcSaleTotals(row).total)]),
                  note: 'Payments are listed separately in this customer record. Outstanding is the balance saved for this customer.',
                }),
              })}
            >
              <Printer className="h-4 w-4" />
              Print ledger
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPayAmount(customer.outstandingBalance || 1000);
                setPayOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              Record Payment
            </Button>
            <Button onClick={() => navigate('/sales', { state: { openNew: true } })}>
              <Plus className="h-4 w-4" />
              New Invoice
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Invoiced Purchases"
          value={formatMoney(customer.totalPurchases)}
          trend={`${customer.ordersCount} orders`}
          trendLabel={`Last: ${customer.lastOrderDate}`}
          positive
          accent="emerald"
        />
        <StatCard
          label="Outstanding Balance"
          value={formatMoney(customer.outstandingBalance)}
          trend={customer.outstandingBalance === 0 ? 'Settled' : 'Due'}
          trendLabel={`Credit limit: ${formatMoney(customer.creditLimit)}`}
          positive={customer.outstandingBalance === 0}
          accent={customer.outstandingBalance > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Completed Payments Received"
          value={formatMoney(totalSettledReceived)}
          trend={`${customerPayments.filter((p) => p.status === 'Completed').length} settled`}
          trendLabel="Excludes pending transactions"
          positive
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Card>
          <CardHeader title="Contact & Account Profile" />
          <div className="space-y-3 text-xs text-slate-600">
            <div className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 text-slate-400 shrink-0" />
              <span>{customer.phone}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 text-slate-400 shrink-0" />
              <span>{customer.email}</span>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
              <span>{customer.address || customer.city}</span>
            </div>
            {customer.notes && (
              <div className="mt-4 pt-3 border-t border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Account Notes
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">{customer.notes}</p>
              </div>
            )}
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Payment Transaction History</h3>
            <DataTable
              columns={paymentColumns}
              data={customerPayments}
              emptyTitle="No payments recorded yet"
              emptyDescription="Record a payment to view it in this customer's transaction ledger."
              onRowClick={(row) => setSelectedTx(row)}
            />
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Invoice History</h3>
            <DataTable
              columns={invoiceColumns}
              data={customerSales}
              emptyTitle="No invoices recorded yet"
              emptyDescription="Create a new invoice to track sales for this customer."
            />
          </div>
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Customer Payment"
        subtitle={`Current outstanding balance: ${formatMoney(customer.outstandingBalance)}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handlePayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Amount
              </label>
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
                Reference ID
              </label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="e.g., RST-4419"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Status
              </label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional memo..."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Receipt Attachment (Optional)
              </label>
              <ReceiptUpload value={receipt} onChange={setReceipt} />
            </div>
          </div>
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Confirm Receipt</Button>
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
