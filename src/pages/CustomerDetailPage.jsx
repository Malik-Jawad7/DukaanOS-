import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, Plus, Wallet } from 'lucide-react';
import { useApp, calcSaleTotals } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { customers, sales, formatMoney, recordCustomerPayment } = useApp();

  const customer = customers.find((c) => c.id === id);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(customer?.outstandingBalance || 0);

  const customerSales = useMemo(
    () => sales.filter((s) => s.customerId === id),
    [sales, id]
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

  const columns = [
    {
      key: 'id',
      header: 'Invoice #',
      render: (row) => <span className="font-semibold text-slate-900 tabular-nums">{row.id}</span>,
    },
    {
      key: 'date',
      header: 'Date',
    },
    {
      key: 'paymentMethod',
      header: 'Payment Method',
    },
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

  const handlePayment = (e) => {
    e.preventDefault();
    recordCustomerPayment(customer.id, payAmount);
    setPayOpen(false);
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
            {customer.outstandingBalance > 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setPayAmount(customer.outstandingBalance);
                  setPayOpen(true);
                }}
              >
                <Wallet className="h-4 w-4" />
                Record Payment
              </Button>
            )}
            <Button onClick={() => navigate('/sales', { state: { openNew: true } })}>
              <Plus className="h-4 w-4" />
              New Invoice
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Purchases"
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
          label="Credit Utilization"
          value={`${Math.min(
            100,
            Math.round((customer.outstandingBalance / Math.max(1, customer.creditLimit)) * 100)
          )}%`}
          trend="Approved"
          trendLabel="Active credit line"
          positive
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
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

        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Invoice History</h3>
          <DataTable
            columns={columns}
            data={customerSales}
            emptyTitle="No invoices recorded yet"
            emptyDescription="Create a new invoice to track sales for this customer."
          />
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Customer Payment"
        subtitle={`Current balance due: ${formatMoney(customer.outstandingBalance)}`}
      >
        <form onSubmit={handlePayment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Amount
            </label>
            <input
              type="number"
              required
              min={1}
              max={customer.outstandingBalance}
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Confirm Receipt</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
