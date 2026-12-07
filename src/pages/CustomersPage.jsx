import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Users, CreditCard, Phone, Mail, ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';

export default function CustomersPage() {
  const navigate = useNavigate();
  const { customers, addCustomer, formatMoney } = useApp();

  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    contactName: '',
    phone: '',
    email: '',
    city: 'Lahore',
    address: '',
    segment: 'Wholesale',
    creditLimit: 50000,
    notes: '',
  });

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q);
      const matchBal =
        balanceFilter === 'All' ||
        (balanceFilter === 'Outstanding' && c.outstandingBalance > 0) ||
        (balanceFilter === 'Settled' && c.outstandingBalance === 0);
      return matchQ && matchBal;
    });
  }, [customers, search, balanceFilter]);

  const summary = useMemo(() => {
    const totalSales = customers.reduce((s, c) => s + c.totalPurchases, 0);
    const totalReceivables = customers.reduce((s, c) => s + c.outstandingBalance, 0);
    const withBalance = customers.filter((c) => c.outstandingBalance > 0).length;
    return { totalSales, totalReceivables, withBalance };
  }, [customers]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    addCustomer({ ...form, creditLimit: Number(form.creditLimit || 0) });
    setModalOpen(false);
    setForm({
      name: '',
      contactName: '',
      phone: '',
      email: '',
      city: 'Lahore',
      address: '',
      segment: 'Wholesale',
      creditLimit: 50000,
      notes: '',
    });
  };

  const columns = [
    {
      key: 'name',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.name}</p>
          <p className="text-[11px] text-slate-500">
            {row.contactName} · {row.city}
          </p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact Information',
      render: (row) => (
        <div className="space-y-0.5 text-xs text-slate-600">
          <p className="inline-flex items-center gap-1.5">
            <Phone className="h-3 w-3 text-slate-400" /> {row.phone}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Mail className="h-3 w-3 text-slate-400" /> {row.email}
          </p>
        </div>
      ),
    },
    {
      key: 'segment',
      header: 'Segment',
      render: (row) => <Badge variant="neutral">{row.segment}</Badge>,
    },
    {
      key: 'totalPurchases',
      header: 'Total Purchases',
      align: 'right',
      render: (row) => (
        <div className="tabular-nums">
          <p className="font-semibold text-slate-900">{formatMoney(row.totalPurchases)}</p>
          <p className="text-[11px] text-slate-400">{row.ordersCount} orders</p>
        </div>
      ),
    },
    {
      key: 'outstandingBalance',
      header: 'Outstanding Balance',
      align: 'right',
      render: (row) =>
        row.outstandingBalance > 0 ? (
          <span className="font-semibold text-amber-700 tabular-nums">
            {formatMoney(row.outstandingBalance)}
          </span>
        ) : (
          <Badge variant="success" dot>
            Settled
          </Badge>
        ),
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      render: () => <ChevronRight className="h-4 w-4 text-slate-400 inline" />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        subtitle="Manage customer accounts, credit limits, and outstanding receivables"
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Customer
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Customers"
          value={customers.length}
          trend="Active accounts"
          trendLabel="Retail & wholesale"
          icon={Users}
          positive
        />
        <StatCard
          label="Lifetime Customer Sales"
          value={formatMoney(summary.totalSales)}
          trend={customers.length ? `${customers.length} accounts` : 'No customers'}
          trendLabel="Cumulative revenue"
          icon={CreditCard}
          positive
          accent="emerald"
        />
        <StatCard
          label="Total Outstanding Balance"
          value={formatMoney(summary.totalReceivables)}
          trend={`${summary.withBalance} accounts`}
          trendLabel="Open credit balances"
          icon={CreditCard}
          positive={summary.totalReceivables === 0}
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
              placeholder="Search customer name, contact, city, or phone..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={balanceFilter}
            onChange={(e) => setBalanceFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Balances</option>
            <option value="Outstanding">Has Balance Due</option>
            <option value="Settled">Settled (0 Due)</option>
          </select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        onRowClick={(row) => navigate(`/customers/${row.id}`)}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add New Customer"
        subtitle="Create a retail or wholesale customer profile"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Business / Customer Name</label>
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
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Segment</label>
              <select
                value={form.segment}
                onChange={(e) => setForm({ ...form, segment: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Wholesale">Wholesale</option>
                <option value="Key Account">Key Account</option>
                <option value="Retail VIP">Retail VIP</option>
                <option value="Hospitality">Hospitality</option>
                <option value="Corporate">Corporate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Credit Limit</label>
              <input
                type="number"
                min={0}
                value={form.creditLimit}
                onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
