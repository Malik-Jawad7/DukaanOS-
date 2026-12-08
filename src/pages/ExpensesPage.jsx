import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, Printer, Search, Wallet, Receipt, TrendingDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { documentHtml, printDocument } from '../lib/printDocument';
import { EXPENSE_CATEGORIES } from '../data/mockData';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function ExpensesPage() {
  const location = useLocation();
  const { expenses, addExpense, formatMoney, activeBusiness } = useApp();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(Boolean(location.state?.openNew));

  const [form, setForm] = useState({
    title: '',
    category: EXPENSE_CATEGORIES[0],
    vendor: '',
    paymentMethod: 'Bank Transfer',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
  });

  useEffect(() => {
    if (location.state?.openNew) setModalOpen(true);
  }, [location.state]);

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q);
      const matchCat = categoryFilter === 'All' || e.category === categoryFilter;
      return matchQ && matchCat;
    });
  }, [expenses, search, categoryFilter]);

  const categoryTotals = useMemo(() => {
    const map = {};
    EXPENSE_CATEGORIES.forEach((c) => {
      map[c] = 0;
    });
    expenses.forEach((e) => {
      map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map)
      .map(([name, total]) => ({ name: name.split('&')[0].trim(), fullName: name, total }))
      .sort((a, b) => b.total - a.total);
  }, [expenses]);

  const totalExpenses = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.amount) return;
    addExpense({ ...form, amount: Number(form.amount) });
    setModalOpen(false);
    setForm({
      title: '',
      category: EXPENSE_CATEGORIES[0],
      vendor: '',
      paymentMethod: 'Bank Transfer',
      amount: '',
      date: new Date().toISOString().slice(0, 10),
    });
  };

  const columns = [
    {
      key: 'id',
      header: 'Ref #',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
          <p className="text-[11px] text-slate-400">{row.date}</p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Description',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.title}</p>
          <p className="text-[11px] text-slate-500">Vendor: {row.vendor}</p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => <Badge variant="neutral">{row.category}</Badge>,
    },
    {
      key: 'paymentMethod',
      header: 'Method',
      render: (row) => <span className="text-xs text-slate-600">{row.paymentMethod}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">{formatMoney(row.amount)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge dot>{row.status}</Badge>,
    },
    {
      key: 'print',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => printDocument({
            title: `Expense ${row.id}`,
            html: documentHtml({
              business: activeBusiness,
              title: `Expense voucher ${row.id}`,
              meta: [
                ['Date', row.date],
                ['Category', row.category],
                ['Vendor', row.vendor],
                ['Payment method', row.paymentMethod],
                ['Status', row.status],
              ],
              totals: [['Amount', formatMoney(row.amount)]],
              note: row.title,
            }),
          })}
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        subtitle="Track operating overhead, categorize costs, and review monthly spend"
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Monthly Operating Spend"
          value={formatMoney(totalExpenses)}
          trend={`${expenses.length} entries`}
          trendLabel="Current cycle"
          icon={Wallet}
          positive
          accent="amber"
        />
        <StatCard
          label="Largest Category"
          value={categoryTotals[0]?.fullName || 'Payroll'}
          trend={formatMoney(categoryTotals[0]?.total || 0)}
          trendLabel="Top overhead driver"
          icon={TrendingDown}
          positive
        />
        <StatCard
          label="Expense Categories"
          value={EXPENSE_CATEGORIES.length}
          trend="100% tagged"
          trendLabel="Audit ready"
          icon={Receipt}
          positive
          accent="emerald"
        />
      </div>

      {/* Monthly Expense Summary by Category */}
      <Card>
        <CardHeader
          title="Monthly Expense Summary by Category"
          subtitle="Click a bar or use the dropdown below to filter the ledger"
        />
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryTotals} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatMoney(v, true)}
                width={74}
              />
              <Tooltip
                formatter={(val) => [formatMoney(val), 'Spend']}
                contentStyle={{
                  backgroundColor: '#0F172A',
                  border: 'none',
                  borderRadius: '10px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="total" fill="#0F172A" radius={[6, 6, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Filter Bar */}
      <Card padding="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense title, vendor, or ref..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <DataTable columns={columns} data={filtered} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Log Operating Expense"
        subtitle="Record a business expense for P&L and tax tracking"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Expense Title</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Warehouse Electricity Bill"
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
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor / Payee</label>
              <input
                type="text"
                required
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                placeholder="e.g., LESCO / PSO"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount</label>
              <input
                type="number"
                required
                min={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Expense</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
