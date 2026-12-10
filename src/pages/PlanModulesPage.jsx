import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import PageHeader from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Field, { inputClass } from '../components/ui/Field';

function useLoader(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => api(path).then(setData).catch((err) => setError(err.message));
  useEffect(() => { load(); }, [path]);
  return { data, error, setError, reload: load };
}

export function WarehousesPage() {
  const { products } = useApp();
  const { data, error, setError, reload } = useLoader('/api/warehouses');
  const [name, setName] = useState('');
  const [transfer, setTransfer] = useState({ productId: '', fromWarehouseId: '', toWarehouseId: '', qty: 1 });
  const warehouses = data?.warehouses || [];

  const create = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/api/warehouses', { method: 'POST', body: { name } });
      setName('');
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const move = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/api/inventory/transfers', { method: 'POST', body: { ...transfer, qty: Number(transfer.qty) } });
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Warehouses" subtitle="Stock locations inside this one branch. Transfers stay in this workspace." />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Locations" subtitle={`${warehouses.length} warehouse${warehouses.length === 1 ? '' : 's'}`} />
          <ul className="space-y-2 text-sm">
            {warehouses.map((row) => (
              <li key={row.id} className="flex justify-between rounded-lg border border-slate-100 px-3 py-2">
                <span>{row.name}{row.isDefault ? ' · default' : ''}</span>
                <span className="text-slate-500">{row.units} units</span>
              </li>
            ))}
            {warehouses.length === 0 && <li className="text-slate-500">No warehouse yet. Add the shop floor first. Existing stock is copied into it.</li>}
          </ul>
          <form onSubmit={create} className="mt-4 flex gap-2">
            <input className={inputClass} required placeholder="Warehouse name" value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit">Add</Button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Transfer stock" subtitle="Move units between two warehouses. The product total does not change." />
          <form onSubmit={move} className="space-y-3">
            <Field label="Product">
              <select required className={inputClass} value={transfer.productId} onChange={(e) => setTransfer({ ...transfer, productId: e.target.value })}>
                <option value="">Choose</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </Field>
            <Field label="From">
              <select required className={inputClass} value={transfer.fromWarehouseId} onChange={(e) => setTransfer({ ...transfer, fromWarehouseId: e.target.value })}>
                <option value="">Choose</option>
                {warehouses.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </Field>
            <Field label="To">
              <select required className={inputClass} value={transfer.toWarehouseId} onChange={(e) => setTransfer({ ...transfer, toWarehouseId: e.target.value })}>
                <option value="">Choose</option>
                {warehouses.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </Field>
            <Field label="Quantity">
              <input className={inputClass} type="number" min="1" required value={transfer.qty} onChange={(e) => setTransfer({ ...transfer, qty: e.target.value })} />
            </Field>
            <Button type="submit">Transfer</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

export function BranchesPage() {
  const { data, error, setError, reload } = useLoader('/api/branches');
  const [form, setForm] = useState({ name: '', location: '' });
  const branches = data?.branches || [];
  const create = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/api/branches', { method: 'POST', body: form });
      setForm({ name: '', location: '' });
      reload();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="space-y-6">
      <PageHeader title="Branches" subtitle="Each branch belongs to this business. Totals on the dashboard stay workspace-wide." />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <Card>
        <ul className="space-y-2 text-sm">
          {branches.map((row) => (
            <li key={row.id} className="rounded-lg border border-slate-100 px-3 py-2">{row.name}{row.location ? ` · ${row.location}` : ''}</li>
          ))}
          {branches.length === 0 && <li className="text-slate-500">No branch record yet. Add the first location.</li>}
        </ul>
        <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input className={inputClass} required placeholder="Branch name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={inputClass} placeholder="City" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <Button type="submit">Add branch</Button>
        </form>
      </Card>
    </div>
  );
}

export function AuditPage() {
  const { data, error } = useLoader('/api/audit');
  const events = data?.events || [];
  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" subtitle="Changes recorded for this workspace. Other businesses are not included." />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <Card>
        <ul className="divide-y divide-slate-100 text-sm">
          {events.map((row) => (
            <li key={row.id} className="flex justify-between gap-3 py-2">
              <span>{row.action}{row.detail ? ` · ${row.detail}` : ''}</span>
              <span className="shrink-0 text-slate-500">{row.createdAt?.slice(0, 16).replace('T', ' ')}</span>
            </li>
          ))}
          {events.length === 0 && <li className="py-6 text-center text-slate-500">No audited actions yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
