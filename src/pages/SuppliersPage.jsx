import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Truck, Clock, CheckCircle2, ChevronRight, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function SuppliersPage() {
  const navigate = useNavigate();
  const { suppliers, addSupplier, formatMoney } = useApp();

  const [search, setSearch] = useState('');
  const [payableFilter, setPayableFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    city: 'Lahore',
    category: 'Pantry & Staples',
    paymentTerms: 'Net 15',
    leadTimeDays: 2,
  });

  const filtered = useMemo(() => {
    return suppliers.filter((s) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      const matchPay =
        payableFilter === 'All' ||
        (payableFilter === 'Due' && s.outstandingPayable > 0) ||
        (payableFilter === 'Settled' && s.outstandingPayable === 0);
      return matchQ && matchPay;
    });
  }, [suppliers, search, payableFilter]);

  const summary = useMemo(() => {
    const totalSupplied = suppliers.reduce((s, r) => s + r.totalSupplied, 0);
    const totalPayable = suppliers.reduce((s, r) => s + r.outstandingPayable, 0);
    return { totalSupplied, totalPayable };
  }, [suppliers]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    addSupplier({ ...form, leadTimeDays: Number(form.leadTimeDays || 2) });
    setModalOpen(false);
    setForm({
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      city: 'Lahore',
      category: 'Pantry & Staples',
      paymentTerms: 'Net 15',
      leadTimeDays: 2,
    });
  };

  const columns = [
    {
      key: 'name',
      header: 'Supplier',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.name}</p>
          <p className="text-[11px] text-slate-500">
            {row.contactPerson} · {row.city}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category & Terms',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{row.category}</p>
          <p className="text-[11px] text-slate-400">
            {row.paymentTerms} · {row.leadTimeDays}d lead time
          </p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contact',
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Phone className="h-3 w-3 text-slate-400" /> {row.phone}
        </span>
      ),
    },
    {
      key: 'totalSupplied',
      header: 'Total Purchased',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatMoney(row.totalSupplied)}
        </span>
      ),
    },
    {
      key: 'outstandingPayable',
      header: 'Outstanding Payables',
      align: 'right',
      render: (row) =>
        row.outstandingPayable > 0 ? (
          <span className="font-semibold text-rose-600 tabular-nums">
            {formatMoney(row.outstandingPayable)}
          </span>
        ) : (
          <Badge variant="success" dot>
            Paid
          </Badge>
        ),
    },
    {
      key: 'chevron',
      header: '',
      align: 'right',
      render: () => <ChevronRight className="h-4 w-4 text-slate-400 inline" />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        subtitle="Vendor directory, purchase history, and outstanding supplier payables"
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Supplier
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Verified Suppliers"
          value={suppliers.length}
          trend={suppliers.length ? 'In this workspace' : 'None yet'}
          trendLabel="Vendor directory"
          icon={Truck}
          positive
        />
        <StatCard
          label="Cumulative Procurement"
          value={formatMoney(summary.totalSupplied)}
          trend={suppliers.length ? `${suppliers.length} vendors` : 'No vendors'}
          trendLabel="Total supplied value"
          icon={CheckCircle2}
          positive
          accent="emerald"
        />
        <StatCard
          label="Outstanding Payables"
          value={formatMoney(summary.totalPayable)}
          trend={`${suppliers.filter((s) => s.outstandingPayable > 0).length} vendors`}
          trendLabel="Bills awaiting settlement"
          icon={Clock}
          positive={summary.totalPayable === 0}
          accent="amber"
        />
      </div>

      <Card padding="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier name, contact person, or category..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={payableFilter}
            onChange={(e) => setPayableFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Suppliers</option>
            <option value="Due">Payable Due</option>
            <option value="Settled">Settled</option>
          </select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        onRowClick={(row) => navigate(`/suppliers/${row.id}`)}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add New Supplier"
        subtitle="Register a vendor in your procurement directory"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                required
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Terms</label>
              <select
                value={form.paymentTerms}
                onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Net 15">Net 15</option>
                <option value="Net 30">Net 30</option>
                <option value="Prepaid / Same Day">Prepaid / Same Day</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Time (Days)</label>
              <input
                type="number"
                min={1}
                value={form.leadTimeDays}
                onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Supplier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
