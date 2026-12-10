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
import { useApp, calcSaleTotals, localToday } from '../context/AppContext';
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
  const { sales, customers, products, activeBusiness, addSale, addCustomer, updateSaleStatus, returnSale, formatMoney, entitlements } = useApp();
  const [barcode, setBarcode] = useState('');
  const [barcodeError, setBarcodeError] = useState('');

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [previewSale, setPreviewSale] = useState(sales[0] || null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [discount, setDiscount] = useState(0);
  const [lineItems, setLineItems] = useState([]);
  const [productQuery, setProductQuery] = useState('');
  const [formError, setFormError] = useState('');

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
      const matchFrom = !fromDate || s.date >= fromDate;
      const matchTo = !toDate || s.date <= toDate;
      return matchQuery && matchStatus && matchMethod && matchFrom && matchTo;
    });
  }, [sales, search, statusFilter, methodFilter, fromDate, toDate]);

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
        const qty = Math.floor(Number(line.qty));
        const unitPrice = Number(line.unitPrice);
        return {
          productId: prod.id,
          name: prod.name,
          qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
          unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : prod.sellingPrice,
        };
      })
      .filter(Boolean);

    return {
      date: localToday(),
      customerId: selectedCustomerId,
      customerName: selectedCustomerId ? (cust?.name || 'Customer') : (newCustomerName.trim() || 'Walk-in Customer'),
      items: resolvedItems,
      discount: Number(discount || 0),
      taxRate: activeBusiness.taxRate,
      paymentMethod,
      status: paymentStatus,
      ...(mode === 'pos' ? { channel: 'pos' } : {}),
    };
  }, [selectedCustomerId, newCustomerName, lineItems, discount, paymentMethod, paymentStatus, customers, products, activeBusiness]);

  const draftTotals = calcSaleTotals(draftSalePreview);

  const addProduct = (product) => {
    setFormError('');
    setLineItems((prev) => {
      const existing = prev.find((line) => line.productId === product.id);
      const nextQty = (existing?.qty || 0) + 1;
      if (nextQty > product.stock) {
        setFormError(`${product.name} has ${product.stock} in stock.`);
        return prev;
      }
      if (existing) {
        return prev.map((line) => (line.productId === product.id ? { ...line, qty: nextQty } : line));
      }
      return [...prev, { productId: product.id, qty: 1, unitPrice: product.sellingPrice }];
    });
    setProductQuery('');
  };

  const handleCreateSale = async (e) => {
    e.preventDefault();
    setFormError('');
    if (draftSalePreview.items.length === 0) {
      setFormError('Add at least one product.');
      return;
    }
    for (const line of draftSalePreview.items) {
      const product = products.find((item) => item.id === line.productId);
      if (!line.qty || line.qty < 1) {
        setFormError('Enter a quantity of at least 1.');
        return;
      }
      if (product && line.qty > product.stock) {
        setFormError(`${product.name} has ${product.stock} in stock.`);
        return;
      }
    }
    let customerId = selectedCustomerId;
    if (!customerId && newCustomerName.trim()) {
      const createdCustomer = await addCustomer({ name: newCustomerName.trim() });
      if (!createdCustomer) return;
      customerId = createdCustomer.id;
    }
    const created = await addSale({
      ...draftSalePreview,
      customerId,
      customerName: customerId ? (customers.find((item) => item.id === customerId)?.name || draftSalePreview.customerName) : draftSalePreview.customerName,
    });
    if (!created) return;
    setPreviewSale(created);
    setPreviewModalOpen(true);
    setCreateOpen(false);
    setDiscount(0);
    setLineItems([]);
    setNewCustomerName('');
    setSelectedCustomerId('');
  };

  const productMatches = products
    .filter((product) => {
      const query = productQuery.trim().toLowerCase();
      if (!query) return false;
      return [product.name, product.sku, product.barcode, product.category].some((value) => String(value || '').toLowerCase().includes(query));
    })
    .slice(0, 8);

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
              setLineItems([{ productId: data.product.id, qty: 1, unitPrice: data.product.sellingPrice }]);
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
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" className="h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white" />
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" className="h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white" />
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
        title={mode === 'pos' ? 'New sale' : 'Create New Sale Invoice'}
        subtitle="Choose a customer, add products, then confirm the total"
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
                <option value="">Walk-in customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {!selectedCustomerId && (
                <input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Or type a new customer name"
                  className="mt-2 w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                />
              )}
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
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Products</label>
            <input
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Search by name, SKU, or barcode"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
            {productQuery.trim() && (
              <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {productMatches.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No matching products in this workspace.</p>}
                {productMatches.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProduct(product)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="font-medium text-slate-900">{product.name}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{formatMoney(product.sellingPrice)} · {product.stock} in stock</span>
                  </button>
                ))}
              </div>
            )}
            {lineItems.length === 0 && <p className="text-sm text-slate-500">No products in this sale yet.</p>}
            <div className="space-y-2">
              {lineItems.map((line, index) => {
                const prod = products.find((p) => p.id === line.productId);
                const overStock = prod && line.qty > prod.stock;
                return (
                  <div
                    key={line.productId}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200/80"
                  >
                    <div className="col-span-12 sm:col-span-5">
                      <p className="text-sm font-medium text-slate-900">{prod?.name || 'Product'}</p>
                      <p className={`text-[11px] ${overStock ? 'text-rose-600' : 'text-slate-500'}`}>
                        {prod ? `${prod.stock} in stock` : 'Not in this workspace'}
                      </p>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        min={1}
                        aria-label="Quantity"
                        value={line.qty}
                        onChange={(e) => {
                          const qty = Math.floor(Number(e.target.value));
                          setLineItems((prev) => prev.map((item, idx) => (idx === index ? { ...item, qty: Number.isFinite(qty) ? qty : 0 } : item)));
                        }}
                        className="w-full h-10 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-right tabular-nums focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        aria-label="Selling price"
                        value={line.unitPrice}
                        onChange={(e) => {
                          const unitPrice = Number(e.target.value);
                          setLineItems((prev) => prev.map((item, idx) => (idx === index ? { ...item, unitPrice } : item)));
                        }}
                        className="w-full h-10 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-right tabular-nums focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-2 text-right text-sm font-semibold text-slate-800 tabular-nums">
                      {formatMoney((Number(line.unitPrice) || 0) * (Number(line.qty) || 0))}
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setLineItems((prev) => prev.filter((_, idx) => idx !== index))}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Remove product"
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
              <div className="flex justify-between text-lg font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Grand total</span>
                <span className="tabular-nums text-emerald-700">{formatMoney(draftTotals.total)}</span>
              </div>
            </div>
          </div>

          {formError && <p className="text-sm text-rose-600">{formError}</p>}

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
