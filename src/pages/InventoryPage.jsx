import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Plus,
  Search,
  Boxes,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Barcode,
  Tag,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PRODUCT_CATEGORIES } from '../data/mockData';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

const EMPTY_FORM = {
  id: '',
  name: '',
  category: PRODUCT_CATEGORIES[0],
  sku: '',
  barcode: '',
  purchasePrice: '',
  sellingPrice: '',
  stock: '',
  minStock: 15,
  unit: 'Pack',
};

export default function InventoryPage() {
  const location = useLocation();
  const { products, movements, saveProduct, adjustStock, formatMoney } = useApp();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(Boolean(location.state?.openNew));
  const [form, setForm] = useState(EMPTY_FORM);
  const [adjustProductId, setAdjustProductId] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  useEffect(() => {
    if (location.state?.openNew) {
      setForm(EMPTY_FORM);
      setModalOpen(true);
    }
  }, [location.state]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q);
      const matchCat = categoryFilter === 'All' || p.category === categoryFilter;
      const matchStock =
        stockFilter === 'All' ||
        (stockFilter === 'Low' && p.stock > 0 && p.stock <= p.minStock) ||
        (stockFilter === 'Out' && p.stock === 0) ||
        (stockFilter === 'Healthy' && p.stock > p.minStock);
      return matchQ && matchCat && matchStock;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const stats = useMemo(() => {
    const totalSKUs = products.length;
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const inventoryValue = products.reduce((sum, p) => sum + p.stock * p.purchasePrice, 0);
    const lowOrOut = products.filter((p) => p.stock <= p.minStock).length;
    const byCategory = new Map();
    for (const product of products) {
      byCategory.set(product.category, (byCategory.get(product.category) || 0) + Number(product.stock || 0));
    }
    let topCategory = 'None yet';
    let topUnits = 0;
    for (const [name, units] of byCategory) {
      if (units > topUnits) {
        topCategory = name;
        topUnits = units;
      }
    }
    const topShare = totalUnits > 0 ? Math.round((topUnits / totalUnits) * 100) : 0;
    return { totalSKUs, totalUnits, inventoryValue, lowOrOut, topCategory, topShare };
  }, [products]);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (product) => {
    setForm({ ...product });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim()) return;
    saveProduct({
      ...form,
      purchasePrice: Number(form.purchasePrice || 0),
      sellingPrice: Number(form.sellingPrice || 0),
      stock: Number(form.stock || 0),
      minStock: Number(form.minStock || 10),
    });
    setModalOpen(false);
  };

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.name}</p>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Tag className="h-3 w-3" /> {row.category}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'sku',
      header: 'SKU & Barcode',
      render: (row) => (
        <div className="text-xs">
          <p className="font-mono font-medium text-slate-800">{row.sku}</p>
          <p className="font-mono text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
            <Barcode className="h-3 w-3" /> {row.barcode}
          </p>
        </div>
      ),
    },
    {
      key: 'purchasePrice',
      header: 'Cost Price',
      align: 'right',
      render: (row) => (
        <span className="text-slate-600 tabular-nums">{formatMoney(row.purchasePrice)}</span>
      ),
    },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      render: (row) => {
        const margin =
          row.sellingPrice > 0
            ? Math.round(((row.sellingPrice - row.purchasePrice) / row.sellingPrice) * 100)
            : 0;
        return (
          <div>
            <span className="font-semibold text-slate-900 tabular-nums">
              {formatMoney(row.sellingPrice)}
            </span>
            <p className="text-[11px] text-emerald-600 font-medium tabular-nums">{margin}% margin</p>
          </div>
        );
      },
    },
    {
      key: 'stock',
      header: 'Current Stock',
      align: 'right',
      render: (row) => (
        <div className="tabular-nums">
          <span className="font-semibold text-slate-900">{row.stock}</span>{' '}
          <span className="text-xs text-slate-500">{row.unit}s</span>
          <p className="text-[11px] text-slate-400">Min: {row.minStock}</p>
        </div>
      ),
    },
    {
      key: 'indicator',
      header: 'Status',
      render: (row) => {
        if (row.stock === 0) return <Badge variant="danger" dot>Out of Stock</Badge>;
        if (row.stock <= row.minStock) return <Badge variant="warning" dot>Low Stock</Badge>;
        return <Badge variant="success" dot>In Stock</Badge>;
      },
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
            openEdit(row);
          }}
        >
          <Edit3 className="h-3.5 w-3.5" />
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Catalog"
        subtitle="Manage SKUs, barcodes, unit margins, and real-time safety stock alerts"
        actions={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Active SKUs"
          value={stats.totalSKUs}
          trend={`${PRODUCT_CATEGORIES.length} categories`}
          trendLabel="Tracked catalog"
          icon={Boxes}
          positive
        />
        <StatCard
          label="Stock Valuation (Cost)"
          value={formatMoney(stats.inventoryValue)}
          trend={`${stats.totalUnits} units`}
          trendLabel="On-hand inventory"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
        <StatCard
          label="Low / Out of Stock"
          value={stats.lowOrOut}
          trend={stats.lowOrOut > 0 ? 'Reorder suggested' : 'Healthy'}
          trendLabel="Below min threshold"
          icon={AlertTriangle}
          positive={stats.lowOrOut === 0}
          accent="amber"
        />
        <StatCard
          label="Top Category"
          value={stats.topCategory}
          trend={stats.totalUnits > 0 ? `${stats.topShare}% of units` : 'No stock yet'}
          trendLabel="On-hand units"
          icon={Tag}
          positive
        />
      </div>

      <Card padding="p-4">
        <form
          className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_120px_minmax(0,1fr)_auto] md:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const productId = adjustProductId || products[0]?.id;
            if (!productId) return;
            adjustStock({ productId, delta: Number(adjustDelta), reason: adjustReason }).then((result) => {
              if (result) {
                setAdjustDelta('');
                setAdjustReason('');
              }
            });
          }}
        >
          <label className="block text-xs font-medium text-slate-700">
            Stock adjustment
            <select
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={adjustProductId || products[0]?.id || ''}
              onChange={(event) => setAdjustProductId(event.target.value)}
            >
              {products.length === 0 && <option value="">Add a product first</option>}
              {products.map((product) => (
                <option key={product.id} value={product.id}>{product.name} · {product.stock} on hand</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Change
            <input
              type="number"
              required
              value={adjustDelta}
              onChange={(event) => setAdjustDelta(event.target.value)}
              placeholder="+5 or -2"
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Reason
            <input
              required
              value={adjustReason}
              onChange={(event) => setAdjustReason(event.target.value)}
              placeholder="Count correction"
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </label>
          <Button type="submit" variant="secondary" disabled={!products.length}>Apply</Button>
        </form>
      </Card>

      {/* Filter Bar */}
      <Card padding="p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product name, SKU, or barcode..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Stock Levels</option>
            <option value="Healthy">In Stock</option>
            <option value="Low">Low Stock</option>
            <option value="Out">Out of Stock</option>
          </select>
        </div>
      </Card>

      <Card>
        <CardHeader title="Stock movements" subtitle="Every sale, receipt, return, and adjustment in this workspace" />
        {movements.length === 0 ? (
          <p className="text-sm text-slate-500">No stock movements yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {movements.slice(0, 8).map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="font-medium text-slate-900">{row.productName}</span>
                  <span className="ml-2 text-slate-500">{row.reason}</span>
                </span>
                <span className="tabular-nums font-semibold text-slate-900">{row.delta > 0 ? `+${row.delta}` : row.delta}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <DataTable
        columns={columns}
        data={filteredProducts}
        onRowClick={openEdit}
      />

      {/* Add / Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Product Details' : 'Add New Product'}
        subtitle="Configure pricing, barcode, and stock alert thresholds"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Tapal Danedar Tea 900g"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="Pack, Bottle, Piece..."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="BEV-TD-900"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Barcode (EAN/UPC)</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder="8961014209001"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Purchase Price</label>
              <input
                type="number"
                required
                min={0}
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price</label>
              <input
                type="number"
                required
                min={0}
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Stock</label>
              <input
                type="number"
                required
                min={0}
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Low Stock Alert Threshold
              </label>
              <input
                type="number"
                min={0}
                value={form.minStock}
                onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{form.id ? 'Save Changes' : 'Add Product'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
