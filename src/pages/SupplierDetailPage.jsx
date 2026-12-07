import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, Plus, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { suppliers, purchases, formatMoney, settleSupplierPayable } = useApp();

  const supplier = suppliers.find((s) => s.id === id);
  const [settleOpen, setSettleOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(supplier?.outstandingPayable || 0);

  const supplierOrders = useMemo(
    () => purchases.filter((p) => p.supplierId === id),
    [purchases, id]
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

  const columns = [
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

  const handleSettle = (e) => {
    e.preventDefault();
    settleSupplierPayable(supplier.id, payAmount);
    setSettleOpen(false);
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
            {supplier.outstandingPayable > 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setPayAmount(supplier.outstandingPayable);
                  setSettleOpen(true);
                }}
              >
                <Wallet className="h-4 w-4" />
                Pay Balance
              </Button>
            )}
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
          label="Delivery Lead Time"
          value={`${supplier.leadTimeDays} Days`}
          trend={`${supplier.rating} / 5.0`}
          trendLabel="Reliability score"
          positive
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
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

        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Purchase History</h3>
          <DataTable
            columns={columns}
            data={supplierOrders}
            emptyTitle="No purchase orders recorded"
            emptyDescription="Create a purchase order to replenish stock from this vendor."
          />
        </div>
      </div>

      <Modal
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        title="Settle Supplier Payable"
        subtitle={`Current payable: ${formatMoney(supplier.outstandingPayable)}`}
      >
        <form onSubmit={handleSettle} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Amount</label>
            <input
              type="number"
              required
              min={1}
              max={supplier.outstandingPayable}
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setSettleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
