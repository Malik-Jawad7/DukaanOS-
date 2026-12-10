import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Printer, Search, ShoppingBag, Trash2, CheckCircle2, Clock, FileText } from 'lucide-react';
import { useApp, localToday } from '../context/AppContext';
import { documentHtml, printDocument, recordedSplit } from '../lib/printDocument';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function PurchasesPage() {
  const location = useLocation();
  const { purchases, suppliers, products, addPurchase, addSupplier, receivePurchase, returnPurchase, formatMoney, activeBusiness } = useApp();

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [selectedPO, setSelectedPO] = useState(null);

  const [supplierId, setSupplierId] = useState('');
  const [newSupplierName, setNewSupplierName] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [notes, setNotes] = useState('');
  const [charges, setCharges] = useState(0);
  const [receiveLater, setReceiveLater] = useState(false);
  const [items, setItems] = useState([]);
  const [productQuery, setProductQuery] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (location.state?.openNew) {
      setCreateOpen(true);
    }
  }, [location.state]);

  const filteredPurchases = useMemo(() => {
    return purchases.filter((po) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q || po.id.toLowerCase().includes(q) || po.supplierName.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'All' || po.paymentStatus === statusFilter;
      const matchFrom = !fromDate || po.date >= fromDate;
      const matchTo = !toDate || po.date <= toDate;
      return matchQ && matchStatus && matchFrom && matchTo;
    });
  }, [purchases, search, statusFilter, fromDate, toDate]);

  const summary = useMemo(() => {
    const totalSpend = purchases.reduce((sum, p) => sum + p.totalCost, 0);
    const unpaidCount = purchases.filter((p) => p.paymentStatus !== 'Paid').length;
    const unpaidSpend = purchases
      .filter((p) => p.paymentStatus !== 'Paid')
      .reduce((sum, p) => sum + p.totalCost, 0);
    return { totalSpend, unpaidCount, unpaidSpend };
  }, [purchases]);

  const goodsCost = items.reduce((sum, line) => sum + Math.max(0, Number(line.qty || 0)) * Number(line.unitCost || 0), 0);
  const draftTotalCost = goodsCost + Math.max(0, Number(charges) || 0);
  const productMatches = products
    .filter((product) => {
      const query = productQuery.trim().toLowerCase();
      if (!query) return false;
      return [product.name, product.sku, product.barcode].some((value) => String(value || '').toLowerCase().includes(query));
    })
    .slice(0, 8);

  const addProduct = (product) => {
    setFormError('');
    setItems((prev) => {
      const existing = prev.find((line) => line.productId === product.id);
      if (existing) return prev.map((line) => (line.productId === product.id ? { ...line, qty: line.qty + 1 } : line));
      return [...prev, { productId: product.id, qty: 1, unitCost: product.purchasePrice }];
    });
    setProductQuery('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const resolvedItems = items
      .map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        if (!prod) return null;
        const qty = Math.floor(Number(line.qty));
        return {
          productId: prod.id,
          name: prod.name,
          qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
          unitCost: Number(line.unitCost ?? prod.purchasePrice),
        };
      })
      .filter((line) => line && line.qty > 0);

    if (resolvedItems.length === 0) {
      setFormError('Add at least one product.');
      return;
    }
    let nextSupplierId = supplierId;
    let supplierName = suppliers.find((supplier) => supplier.id === supplierId)?.name || '';
    if (!nextSupplierId && newSupplierName.trim()) {
      const created = await addSupplier({ name: newSupplierName.trim() });
      if (!created) return;
      nextSupplierId = created.id;
      supplierName = created.name;
    }
    if (!nextSupplierId) {
      setFormError('Select a supplier or enter a new supplier name.');
      return;
    }
    const saved = await addPurchase({
      date: localToday(),
      supplierId: nextSupplierId,
      supplierName,
      items: resolvedItems,
      charges: Math.max(0, Number(charges) || 0),
      paymentStatus,
      notes,
      receiveLater,
    });
    if (!saved) return;
    setCreateOpen(false);
    setNotes('');
    setCharges(0);
    setReceiveLater(false);
    setItems([]);
    setNewSupplierName('');
    setSupplierId('');
  };

  const columns = [
    {
      key: 'id',
      header: 'Purchase Order',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400">{row.date}</p>
        </div>
      ),
    },
    {
      key: 'supplierName',
      header: 'Supplier',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.supplierName}</p>
          <p className="text-[11px] text-slate-500">{row.items.length} SKU(s) ordered</p>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Products',
      render: (row) => (
        <span className="text-xs text-slate-600 line-clamp-1 max-w-xs">
          {row.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'totalCost',
      header: 'Total Cost',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatMoney(row.totalCost)}
        </span>
      ),
    },
    {
      key: 'paymentStatus',
      header: 'Payment Status',
      render: (row) => <Badge dot>{row.paymentStatus}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchases & Restocking"
        subtitle="Create supplier purchase orders and automatically replenish stock levels"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Purchase
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Purchase Volume"
          value={formatMoney(summary.totalSpend)}
          trend={`${purchases.length} POs`}
          trendLabel="Procurement ledger"
          icon={ShoppingBag}
          positive
        />
        <StatCard
          label="Settled Orders"
          value={`${purchases.length - summary.unpaidCount} / ${purchases.length}`}
          trend="Verified"
          trendLabel="Paid in full"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
        <StatCard
          label="Open Supplier Bills"
          value={formatMoney(summary.unpaidSpend)}
          trend={`${summary.unpaidCount} pending`}
          trendLabel="Unpaid & partial POs"
          icon={Clock}
          positive={summary.unpaidCount === 0}
          accent="amber"
        />
      </div>

      {/* Filters */}
      <Card padding="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search purchase order or supplier..."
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
            <option value="All">All Payment Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
          </select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filteredPurchases}
        onRowClick={(row) => setSelectedPO(row)}
      />

      {/* Create Purchase Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Purchase Order"
        subtitle="Select supplier, add products, quantities, and unit purchase cost"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Select a supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.paymentTerms})
                  </option>
                ))}
              </select>
              {!supplierId && (
                <input
                  type="text"
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  placeholder="Or type a new supplier name"
                  className="mt-2 w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                />
              )}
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
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Purchase items</span>
            <input
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Search products to add"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
            {productQuery.trim() && (
              <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {productMatches.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No matching products in this workspace.</p>}
                {productMatches.map((product) => (
                  <button key={product.id} type="button" onClick={() => addProduct(product)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50">
                    <span className="font-medium text-slate-900">{product.name}</span>
                    <span className="text-xs text-slate-500">{formatMoney(product.purchasePrice)}</span>
                  </button>
                ))}
              </div>
            )}
            {items.length === 0 && <p className="text-sm text-slate-500">No products on this purchase yet.</p>}

            {items.map((line, index) => (
              <div
                key={index}
                className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200/80"
              >
                <div className="col-span-12 sm:col-span-5">
                  <select
                    value={line.productId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const prod = products.find((p) => p.id === pid);
                      setItems((prev) =>
                        prev.map((item, idx) =>
                          idx === index
                            ? { ...item, productId: pid, unitCost: prod?.purchasePrice || 0 }
                            : item
                        )
                      );
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    value={line.qty}
                    onChange={(e) => {
                      const qty = Math.max(1, Number(e.target.value));
                      setItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, qty } : item))
                      );
                    }}
                    placeholder="Qty"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-right tabular-nums focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <input
                    type="number"
                    min={0}
                    value={line.unitCost}
                    onChange={(e) => {
                      const unitCost = Math.max(0, Number(e.target.value));
                      setItems((prev) =>
                        prev.map((item, idx) => (idx === index ? { ...item, unitCost } : item))
                      );
                    }}
                    placeholder="Cost"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-right tabular-nums focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="col-span-3 sm:col-span-2 text-right text-xs font-semibold text-slate-900 tabular-nums">
                  {formatMoney(line.qty * line.unitCost)}
                </div>
                <div className="col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== index))}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Extra charges</label>
              <input
                type="number"
                min={0}
                value={charges}
                onChange={(e) => setCharges(Math.max(0, Number(e.target.value)))}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={receiveLater} onChange={(e) => setReceiveLater(e.target.checked)} />
                Receive stock later. Stock increases only when goods are received.
              </label>
              <label className="block text-xs font-medium text-slate-700 mb-1">Receiving notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Delivery note or batch"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Total Purchase Cost</span>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {formatMoney(draftTotalCost)}
              </span>
            </div>
          </div>

          {formError && <p className="text-sm text-rose-600">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Purchase & Add Stock</Button>
          </div>
        </form>
      </Modal>

      {/* PO Detail Modal */}
      <Modal
        open={Boolean(selectedPO)}
        onClose={() => setSelectedPO(null)}
        title={selectedPO ? `Purchase Order ${selectedPO.id}` : ''}
        subtitle={selectedPO ? `${selectedPO.supplierName} · ${selectedPO.date}` : ''}
      >
        {selectedPO && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <FileText className="h-4 w-4 text-slate-400" />
                <span>{selectedPO.notes || 'Standard restock order'}</span>
              </div>
              <Badge dot>{selectedPO.paymentStatus}</Badge>
            </div>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Product</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Qty</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Unit Cost</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedPO.items.map((item, i) => (
                    <tr key={i}>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900">{item.name}</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">{item.qty}</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">
                        {formatMoney(item.unitCost)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums">
                        {formatMoney(item.qty * item.unitCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <span className="text-xs font-medium text-slate-500">Total Bill Amount</span>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {formatMoney(selectedPO.totalCost)}
              </span>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {!selectedPO.stockReceived && selectedPO.paymentStatus !== 'Returned' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const purchase = await receivePurchase(selectedPO.id);
                    if (purchase) setSelectedPO(purchase);
                  }}
                >
                  Receive goods
                </Button>
              )}
              {selectedPO.paymentStatus !== 'Returned' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const purchase = await returnPurchase(selectedPO.id, 'Returned from the purchase');
                    if (purchase) setSelectedPO(purchase);
                  }}
                >
                  Return
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const supplier = suppliers.find((item) => item.id === selectedPO.supplierId);
                  const recorded = recordedSplit(selectedPO.totalCost, selectedPO.paymentStatus === 'Unpaid' ? 'Pending' : selectedPO.paymentStatus);
                  const goods = selectedPO.items.reduce((sum, item) => sum + item.qty * item.unitCost, 0);
                  const extra = Math.max(0, selectedPO.totalCost - goods);
                  printDocument({
                    title: `Purchase ${selectedPO.id}`,
                    paper: 'a4',
                    html: documentHtml({
                      business: activeBusiness,
                      title: `Purchase order ${selectedPO.id}`,
                      meta: [
                        ['Purchase date', selectedPO.date],
                        ['Supplier', selectedPO.supplierName],
                        ['Payment status', selectedPO.paymentStatus],
                        ['Supplier payable', supplier ? formatMoney(supplier.outstandingPayable) : ''],
                        ['Receiving', selectedPO.stockReceived ? 'Stock was added once for this purchase' : 'Stock is waiting to be received'],
                      ],
                      columns: [
                        { label: 'Product' },
                        { label: 'Qty', right: true },
                        { label: 'Unit cost', right: true },
                        { label: 'Amount', right: true },
                      ],
                      rows: selectedPO.items.map((item) => [item.name, item.qty, formatMoney(item.unitCost), formatMoney(item.qty * item.unitCost)]),
                      totals: [
                        ...(extra > 0 ? [['Extra charges', formatMoney(extra)]] : []),
                        ['Grand total', formatMoney(selectedPO.totalCost)],
                        ['Amount recorded as paid', formatMoney(recorded.paid)],
                        ['Remaining on this order', formatMoney(recorded.balance)],
                      ],
                      note: selectedPO.notes || '',
                    }),
                  });
                }}
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
