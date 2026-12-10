import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Printer, Search, ShoppingBag, Trash2, CheckCircle2, Clock, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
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
  const { purchases, suppliers, products, addPurchase, receivePurchase, returnPurchase, formatMoney, activeBusiness } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.openNew));
  const [selectedPO, setSelectedPO] = useState(null);

  // Create PO form state
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([
    { productId: products[0]?.id || '', qty: 20, unitCost: products[0]?.purchasePrice || 0 },
  ]);

  useEffect(() => {
    if (location.state?.openNew) {
      setCreateOpen(true);
    }
  }, [location.state]);

  useEffect(() => {
    if (supplierId && suppliers.some((supplier) => supplier.id === supplierId)) return;
    if (suppliers[0]) setSupplierId(suppliers[0].id);
  }, [suppliers, supplierId]);

  const filteredPurchases = useMemo(() => {
    return purchases.filter((po) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q || po.id.toLowerCase().includes(q) || po.supplierName.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'All' || po.paymentStatus === statusFilter;
      return matchQ && matchStatus;
    });
  }, [purchases, search, statusFilter]);

  const summary = useMemo(() => {
    const totalSpend = purchases.reduce((sum, p) => sum + p.totalCost, 0);
    const unpaidCount = purchases.filter((p) => p.paymentStatus !== 'Paid').length;
    const unpaidSpend = purchases
      .filter((p) => p.paymentStatus !== 'Paid')
      .reduce((sum, p) => sum + p.totalCost, 0);
    return { totalSpend, unpaidCount, unpaidSpend };
  }, [purchases]);

  const draftTotalCost = items.reduce(
    (sum, line) => sum + Math.max(1, Number(line.qty || 1)) * Number(line.unitCost || 0),
    0
  );

  const handleAddLine = () => {
    const prod = products.find((p) => !items.some((i) => i.productId === p.id)) || products[0];
    if (!prod) return;
    setItems((prev) => [
      ...prev,
      { productId: prod.id, qty: 10, unitCost: prod.purchasePrice },
    ]);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const supplier = suppliers.find((s) => s.id === supplierId);
    const resolvedItems = items
      .map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        if (!prod) return null;
        return {
          productId: prod.id,
          name: prod.name,
          qty: Math.max(1, Number(line.qty || 1)),
          unitCost: Number(line.unitCost || prod.purchasePrice),
        };
      })
      .filter(Boolean);

    if (resolvedItems.length === 0) return;

    addPurchase({
      supplierId,
      supplierName: supplier?.name || 'Supplier',
      items: resolvedItems,
      totalCost: resolvedItems.reduce((s, i) => s + i.qty * i.unitCost, 0),
      paymentStatus,
      notes,
    });

    setCreateOpen(false);
    setNotes('');
    setItems([
      { productId: products[0]?.id || '', qty: 20, unitCost: products[0]?.purchasePrice || 0 },
    ]);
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
                {suppliers.length === 0 && <option value="">No suppliers yet</option>}
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.paymentTerms})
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
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Purchase Items
              </span>
              <Button variant="secondary" size="sm" onClick={handleAddLine}>
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            </div>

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
                    disabled={items.length === 1}
                    onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== index))}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Receiving Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Warehouse bay, delivery terms, or batch note..."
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
                  printDocument({
                    title: `Purchase ${selectedPO.id}`,
                    html: documentHtml({
                      business: activeBusiness,
                      title: `Purchase order ${selectedPO.id}`,
                      meta: [
                        ['Purchase date', selectedPO.date],
                        ['Supplier', selectedPO.supplierName],
                        ['Payment status', selectedPO.paymentStatus],
                        ['Supplier payable', supplier ? formatMoney(supplier.outstandingPayable) : ''],
                        ['Receiving', 'Stock was added when this purchase was saved'],
                      ],
                      columns: [
                        { label: 'Product' },
                        { label: 'Qty', right: true },
                        { label: 'Unit cost', right: true },
                        { label: 'Amount', right: true },
                      ],
                      rows: selectedPO.items.map((item) => [item.name, item.qty, formatMoney(item.unitCost), formatMoney(item.qty * item.unitCost)]),
                      totals: [
                        ['Total purchase', formatMoney(selectedPO.totalCost)],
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
