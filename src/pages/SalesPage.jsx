import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Plus,
  Search,
  Eye,
  Trash2,
  Receipt,
  CreditCard,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useApp, calcSaleTotals } from '../context/AppContext';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import InvoicePreview from '../components/ui/InvoicePreview';
import { SALE_PAYMENT_METHODS as PAYMENT_METHODS } from '../../shared/paymentMethods.js';

export default function SalesPage({ mode = 'invoice' }) {
  const location = useLocation();
  const { sales, customers, products, activeBusiness, addSale, updateSaleStatus, returnSale, formatMoney, entitlements } = useApp();
  const [barcode, setBarcode] = useState('');
  const [barcodeError, setBarcodeError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [previewSale, setPreviewSale] = useState(sales[0] || null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  // Create Sale Form state
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id || '');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [discount, setDiscount] = useState(0);
  const [lineItems, setLineItems] = useState([
    { productId: products[0]?.id || '', qty: 2 },
  ]);

  useEffect(() => {
    if (location.state?.openNew) {
      setCreateOpen(true);
    }
  }, [location.state]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const matchQuery =
        !search.trim() ||
        s.id.toLowerCase().includes(search.toLowerCase()) ||
        s.customerName.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'All' || s.status === statusFilter;
      const matchMethod = methodFilter === 'All' || s.paymentMethod === methodFilter;
      return matchQuery && matchStatus && matchMethod;
    });
  }, [sales, search, statusFilter, methodFilter]);

  const overview = useMemo(() => {
    const totalRevenue = sales.reduce((sum, s) => sum + calcSaleTotals(s).total, 0);
    const paidCount = sales.filter((s) => s.status === 'Paid').length;
    const pendingAmount = sales
      .filter((s) => s.status !== 'Paid')
      .reduce((sum, s) => sum + calcSaleTotals(s).total, 0);
    const avgOrder = sales.length ? Math.round(totalRevenue / sales.length) : 0;
    return { totalRevenue, paidCount, pendingAmount, avgOrder };
  }, [sales]);

  const draftSalePreview = useMemo(() => {
    const cust = customers.find((c) => c.id === selectedCustomerId);
    const resolvedItems = lineItems
      .map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        if (!prod) return null;
        return {
          productId: prod.id,
          name: prod.name,
          qty: Math.max(1, Number(line.qty || 1)),
          unitPrice: prod.sellingPrice,
        };
      })
      .filter(Boolean);

    return {
      id: 'DRAFT-PREVIEW',
      date: new Date().toISOString().slice(0, 10),
      customerId: selectedCustomerId,
      customerName: cust?.name || 'Walk-in Customer',
      items: resolvedItems,
      discount: Number(discount || 0),
      taxRate: activeBusiness.taxRate,
      paymentMethod,
      status: paymentStatus,
      ...(mode === 'pos' ? { channel: 'pos' } : {}),
    };
  }, [selectedCustomerId, lineItems, discount, paymentMethod, paymentStatus, customers, products, activeBusiness]);

  const draftTotals = calcSaleTotals(draftSalePreview);

  const handleAddLine = () => {
    const nextProd = products.find((p) => !lineItems.some((l) => l.productId === p.id)) || products[0];
    if (!nextProd) return;
    setLineItems((prev) => [...prev, { productId: nextProd.id, qty: 1 }]);
  };

  const handleCreateSale = async (e) => {
    e.preventDefault();
    if (draftSalePreview.items.length === 0) return;
    const created = await addSale(draftSalePreview);
    if (!created) return;
    setPreviewSale(created);
    setCreateOpen(false);
    setDiscount(0);
    setLineItems([{ productId: products[0]?.id || '', qty: 1 }]);
  };

  const columns = [
    {
      key: 'id',
      header: 'Invoice #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400">{row.date}</p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.customerName}</p>
          <p className="text-[11px] text-slate-500">{row.items.length} line item(s)</p>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Payment Method',
      render: (row) => <span className="text-xs text-slate-600">{row.paymentMethod}</span>,
    },
    {
      key: 'total',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatMoney(calcSaleTotals(row).total)}
        </span>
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
            setPreviewSale(row);
            setPreviewModalOpen(true);
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          Invoice
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'pos' ? 'Point of sale' : 'Sales & Invoicing'}
        subtitle={mode === 'pos' ? 'Scan a barcode, then record the sale. Starter invoices do not include this register.' : 'Create invoices, track payments, and preview receipts'}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Sale Invoice
          </Button>
        }
      />

      {(mode === 'pos' || entitlements?.pos) && (
        <form
          className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end"
          onSubmit={async (event) => {
            event.preventDefault();
            setBarcodeError('');
            try {
              const data = await api(`/api/products/barcode/${encodeURIComponent(barcode.trim())}`);
              setLineItems([{ productId: data.product.id, qty: 1 }]);
              setCreateOpen(true);
              setBarcode('');
            } catch (err) {
              setBarcodeError(err.message);
            }
          }}
        >
          <label className="flex-1 text-sm">
            <span className="font-medium text-slate-800">Barcode</span>
            <input className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 px-3" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Scan or type" />
          </label>
          <Button type="submit">Find product</Button>
          {barcodeError && <p className="text-sm text-rose-600 sm:mb-2">{barcodeError}</p>}
        </form>
      )}

      {/* Sales Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Gross Sales Value"
          value={formatMoney(overview.totalRevenue)}
          trend={`${sales.length} invoices`}
          trendLabel="Active ledger"
          icon={Receipt}
          positive
          accent="emerald"
        />
        <StatCard
          label="Average Order Value"
          value={formatMoney(overview.avgOrder)}
          trend={sales.length ? `${sales.length} invoices` : 'No invoices'}
          trendLabel="Per transaction"
          icon={CreditCard}
          positive
        />
        <StatCard
          label="Settled Invoices"
          value={`${overview.paidCount} / ${sales.length}`}
          trend={`${Math.round((overview.paidCount / Math.max(1, sales.length)) * 100)}%`}
          trendLabel="Collection rate"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
        <StatCard
          label="Receivables Pending"
          value={formatMoney(overview.pendingAmount)}
          trend="Actionable"
          trendLabel="Partial, pending & overdue"
          icon={Clock}
          positive={overview.pendingAmount === 0}
          accent="amber"
        />
      </div>

      {/* Main Layout: Table + Side Invoice Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-4">
          <Card padding="p-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by invoice ID or customer..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="All">All Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Pending">Pending</option>
                <option value="Overdue">Overdue</option>
              </select>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="All">All Methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          <DataTable
            columns={columns}
            data={filteredSales}
            onRowClick={(row) => setPreviewSale(row)}
          />
        </div>

        <div className="xl:sticky xl:top-22">
          <Card>
            <CardHeader
              title="Live Invoice Preview"
              subtitle="Select any row to inspect or print"
            />
            <InvoicePreview
              sale={previewSale}
              onMarkPaid={(id) => {
                updateSaleStatus(id, 'Paid');
                setPreviewSale((prev) => (prev?.id === id ? { ...prev, status: 'Paid' } : prev));
              }}
              onReturn={async (id) => {
                const sale = await returnSale(id, 'Returned from the invoice');
                if (sale) setPreviewSale(sale);
              }}
            />
          </Card>
        </div>
      </div>

      {/* Create Sale Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Sale Invoice"
        subtitle="Select customer, products, discount and payment terms"
        maxWidth="max-w-3xl"
      >
        <form id="create-sale-form" onSubmit={handleCreateSale} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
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
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          {/* Line items builder */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Line Items
              </label>
              <Button variant="secondary" size="sm" onClick={handleAddLine}>
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            </div>

            <div className="space-y-2">
              {lineItems.map((line, index) => {
                const prod = products.find((p) => p.id === line.productId);
                return (
                  <div
                    key={index}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200/80"
                  >
                    <div className="col-span-12 sm:col-span-6">
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLineItems((prev) =>
                            prev.map((item, idx) => (idx === index ? { ...item, productId: val } : item))
                          );
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatMoney(p.sellingPrice)}) · Stock: {p.stock}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={line.qty}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value));
                          setLineItems((prev) =>
                            prev.map((item, idx) => (idx === index ? { ...item, qty } : item))
                          );
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-right tabular-nums focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-3 text-right text-xs font-semibold text-slate-800 tabular-nums">
                      {formatMoney((prod?.sellingPrice || 0) * line.qty)}
                    </div>
                    <div className="col-span-2 sm:col-span-1 text-right">
                      <button
                        type="button"
                        disabled={lineItems.length === 1}
                        onClick={() => setLineItems((prev) => prev.filter((_, idx) => idx !== index))}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Discount & live invoice summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Discount Amount ({activeBusiness.currency})
              </label>
              <input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatMoney(draftTotals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="tabular-nums text-rose-600">-{formatMoney(draftTotals.discount)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax ({activeBusiness.taxRate}%)</span>
                <span className="tabular-nums">{formatMoney(draftTotals.taxAmount)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Invoice Total</span>
                <span className="tabular-nums text-emerald-700">{formatMoney(draftTotals.total)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Issue Sale Invoice</Button>
          </div>
        </form>
      </Modal>

      {/* Mobile/Popup Invoice Preview Modal */}
      <Modal
        open={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        title={`Invoice ${previewSale?.id || ''}`}
        maxWidth="max-w-xl"
      >
        <InvoicePreview
          sale={previewSale}
          onMarkPaid={(id) => {
            updateSaleStatus(id, 'Paid');
            setPreviewSale((prev) => (prev?.id === id ? { ...prev, status: 'Paid' } : prev));
          }}
          onReturn={async (id) => {
            const sale = await returnSale(id, 'Returned from the invoice');
            if (sale) setPreviewSale(sale);
          }}
        />
      </Modal>
    </div>
  );
}
