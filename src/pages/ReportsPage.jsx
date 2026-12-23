import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { ArrowUpRight, FileSpreadsheet, Lock, Printer, TrendingUp, ShoppingBag, Boxes, Wallet } from 'lucide-react';
import { requiredPlanLabel } from '../../shared/plans.js';
import { useApp, calcSaleTotals } from '../context/AppContext';
import { documentHtml, printDocument } from '../lib/printDocument';
import { buildActivitySeries } from '../lib/series';
import PageHeader from '../components/ui/PageHeader';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import { Card, CardHeader } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';

const REPORT_TABS = [
  { id: 'pnl', label: 'Profit & Loss', icon: TrendingUp, feature: 'analytics' },
  { id: 'sales', label: 'Sales Report', icon: TrendingUp, feature: 'sales' },
  { id: 'purchases', label: 'Purchase Report', icon: ShoppingBag, feature: 'purchases' },
  { id: 'inventory', label: 'Inventory Report', icon: Boxes, feature: 'inventory' },
  { id: 'expenses', label: 'Expense Report', icon: Wallet, feature: 'expenses' },
];

export default function ReportsPage() {
  const { sales, purchases, products, expenses, formatMoney, pushToast, entitlements, activeBusiness } = useApp();
  const reportTabs = REPORT_TABS.map((tab) => ({
    ...tab,
    locked: !entitlements?.[tab.feature],
  }));
  const firstUnlocked = reportTabs.find((tab) => !tab.locked)?.id || 'sales';
  const [activeTab, setActiveTab] = useState(firstUnlocked);
  const currentTab = reportTabs.find((tab) => tab.id === activeTab) || reportTabs[0];
  const [dateRange, setDateRange] = useState('90D');
  const [customRange, setCustomRange] = useState({ from: '2026-10-01', to: '2026-12-07' });

  const chartSeries = useMemo(() => {
    const activity = buildActivitySeries(sales, purchases, expenses, dateRange, customRange, products);
    return activity.points.map((row) => ({
      ...row,
      netProfit: row.sales - row.cogs - row.expenses,
    }));
  }, [sales, purchases, expenses, products, dateRange, customRange]);

  const pnlTotals = useMemo(() => {
    const revenue = chartSeries.reduce((s, r) => s + r.sales, 0);
    const cogs = chartSeries.reduce((s, r) => s + r.cogs, 0);
    const opex = chartSeries.reduce((s, r) => s + r.expenses, 0);
    const gross = revenue - cogs;
    const net = gross - opex;
    return { revenue, cogs, opex, gross, net };
  }, [chartSeries]);

  const handleExport = () => {
    if (!entitlements?.export) {
      pushToast('Export is not on this plan', 'Upgrade to Growth or Business to download this workspace.', 'error');
      return;
    }
    const rows = activeTab === 'purchases' ? purchases : activeTab === 'inventory' ? products : activeTab === 'expenses' ? expenses : sales;
    const header = Object.keys(rows[0] || { empty: '' }).join(',');
    const body = rows.map((row) => Object.values(row).map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dukaanos-${activeTab}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast('CSV downloaded', 'The file contains this workspace only.');
  };

  const printReport = () => {
    const tab = REPORT_TABS.find((item) => item.id === activeTab);
    if (activeTab === 'pnl') {
      printDocument({
        title: 'Profit and loss',
        html: documentHtml({
          business: activeBusiness,
          title: `Profit and loss · ${dateRange}`,
          totals: [
            ['Revenue', formatMoney(pnlTotals.revenue)],
            ['Estimated cost of goods', formatMoney(pnlTotals.cogs)],
            ['Expenses', formatMoney(pnlTotals.opex)],
            ['Net', formatMoney(pnlTotals.net)],
          ],
          note: 'Printed from the figures currently shown for this workspace.',
        }),
      });
      return;
    }
    const columns = activeTab === 'inventory'
      ? [{ label: 'Product' }, { label: 'SKU' }, { label: 'Stock', right: true }]
      : [{ label: 'Document' }, { label: 'Date' }, { label: 'Party' }, { label: 'Status' }, { label: 'Amount', right: true }];
    const rows = activeTab === 'purchases'
      ? purchases.map((row) => [row.id, row.date, row.supplierName, row.paymentStatus, formatMoney(row.totalCost)])
      : activeTab === 'inventory'
        ? products.map((row) => [row.name, row.sku, row.stock])
        : activeTab === 'expenses'
          ? expenses.map((row) => [row.id, row.date, row.title, row.category, formatMoney(row.amount)])
          : sales.map((row) => [row.id, row.date, row.customerName, row.status, formatMoney(calcSaleTotals(row).total)]);
    printDocument({
      title: tab?.label || 'Report',
      html: documentHtml({
        business: activeBusiness,
        title: tab?.label || 'Report',
        columns,
        rows,
        note: 'Printed from saved records in this workspace. Use the browser print dialog to save a PDF.',
      }),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial & Operations Reports"
        subtitle="Generate P&L statements, sales/purchase breakdowns, stock valuation, and expense audits"
        actions={
          <>
            <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              customRange={customRange}
              onCustomChange={setCustomRange}
            />
            <Button variant="secondary" onClick={handleExport}>
              <FileSpreadsheet className="h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="secondary" onClick={printReport}>
              <Printer className="h-4 w-4" />
              Print / Save PDF
            </Button>
          </>
        }
      />

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {reportTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0F172A] text-white shadow-2xs'
                  : tab.locked
                    ? 'bg-slate-50 text-slate-500 border border-dashed border-slate-300 hover:bg-slate-100'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab.locked ? <Lock className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
              {tab.label}
              {tab.locked && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">
                  Upgrade
                </span>
              )}
            </button>
          );
        })}
      </div>

      {currentTab?.locked && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
                <Lock className="h-3.5 w-3.5" />
                Locked on your current plan
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-slate-950">{currentTab.label}</h2>
              <p className="mt-1 text-sm text-slate-600">
                Available on {requiredPlanLabel(currentTab.feature)} or Business ($100/mo). Your existing records stay safe.
              </p>
            </div>
            <Link
              to="/billing"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Upgrade plan <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {activeTab === 'pnl' && entitlements.analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Income vs. Cost & Net Profit"
                subtitle={`Period: ${dateRange}`}
              />
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatMoney(v, true)}
                      width={74}
                    />
                    <Tooltip
                      formatter={(val, name) => [formatMoney(val), name]}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="sales" name="Revenue" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cogs" name="Est. COGS" fill="#1E293B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="netProfit" name="Net Profit" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardHeader title="Statement of Profit & Loss" subtitle="Accrual summary" />
              <div className="space-y-3 text-sm">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-600">Gross Sales Revenue</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatMoney(pnlTotals.revenue)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-600">Estimated Cost of Goods Sold (78%)</span>
                  <span className="font-medium text-rose-600 tabular-nums">
                    -{formatMoney(pnlTotals.cogs)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-200 bg-slate-50 px-2.5 rounded-lg">
                  <span className="font-semibold text-slate-800">Gross Profit</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {formatMoney(pnlTotals.gross)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-600">Operating Expenses</span>
                  <span className="font-medium text-rose-600 tabular-nums">
                    -{formatMoney(pnlTotals.opex)}
                  </span>
                </div>
                <div className="flex justify-between py-3 bg-emerald-50/70 border border-emerald-200 px-3 rounded-xl">
                  <span className="font-bold text-slate-900">Net Profit</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {formatMoney(pnlTotals.net)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 pt-1">
                  Net Margin:{' '}
                  <span className="font-semibold text-slate-800">
                    {Math.round((pnlTotals.net / Math.max(1, pnlTotals.revenue)) * 100)}%
                  </span>
                </p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Sales Report */}
      {activeTab === 'sales' && (
        <DataTable
          columns={[
            { key: 'id', header: 'Invoice #', render: (r) => <span className="font-semibold">{r.id}</span> },
            { key: 'date', header: 'Date' },
            { key: 'customerName', header: 'Customer' },
            { key: 'paymentMethod', header: 'Method' },
            {
              key: 'subtotal',
              header: 'Subtotal',
              align: 'right',
              render: (r) => <span className="tabular-nums">{formatMoney(calcSaleTotals(r).subtotal)}</span>,
            },
            {
              key: 'tax',
              header: 'Tax',
              align: 'right',
              render: (r) => <span className="tabular-nums">{formatMoney(calcSaleTotals(r).taxAmount)}</span>,
            },
            {
              key: 'total',
              header: 'Net Total',
              align: 'right',
              render: (r) => (
                <span className="font-semibold text-emerald-700 tabular-nums">
                  {formatMoney(calcSaleTotals(r).total)}
                </span>
              ),
            },
            { key: 'status', header: 'Status', render: (r) => <Badge dot>{r.status}</Badge> },
          ]}
          data={sales}
        />
      )}

      {/* Purchase Report */}
      {activeTab === 'purchases' && (
        <DataTable
          columns={[
            { key: 'id', header: 'PO #', render: (r) => <span className="font-semibold">{r.id}</span> },
            { key: 'date', header: 'Date' },
            { key: 'supplierName', header: 'Supplier' },
            { key: 'items', header: 'SKUs', render: (r) => `${r.items.length} items` },
            {
              key: 'totalCost',
              header: 'Total Cost',
              align: 'right',
              render: (r) => <span className="font-semibold tabular-nums">{formatMoney(r.totalCost)}</span>,
            },
            { key: 'paymentStatus', header: 'Status', render: (r) => <Badge dot>{r.paymentStatus}</Badge> },
          ]}
          data={purchases}
        />
      )}

      {/* Inventory Report */}
      {activeTab === 'inventory' && (
        <DataTable
          columns={[
            { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
            { key: 'name', header: 'Product', render: (r) => <span className="font-semibold">{r.name}</span> },
            { key: 'category', header: 'Category' },
            { key: 'stock', header: 'Stock', align: 'right', render: (r) => `${r.stock} ${r.unit}s` },
            {
              key: 'stockVal',
              header: 'Cost Valuation',
              align: 'right',
              render: (r) => (
                <span className="font-semibold tabular-nums">
                  {formatMoney(r.stock * r.purchasePrice)}
                </span>
              ),
            },
            {
              key: 'retailVal',
              header: 'Retail Value',
              align: 'right',
              render: (r) => (
                <span className="font-semibold text-emerald-700 tabular-nums">
                  {formatMoney(r.stock * r.sellingPrice)}
                </span>
              ),
            },
          ]}
          data={products}
        />
      )}

      {/* Expense Report */}
      {activeTab === 'expenses' && (
        <DataTable
          columns={[
            { key: 'id', header: 'Ref #', render: (r) => <span className="font-semibold">{r.id}</span> },
            { key: 'date', header: 'Date' },
            { key: 'title', header: 'Expense' },
            { key: 'category', header: 'Category', render: (r) => <Badge variant="neutral">{r.category}</Badge> },
            { key: 'vendor', header: 'Vendor' },
            {
              key: 'amount',
              header: 'Amount',
              align: 'right',
              render: (r) => <span className="font-semibold tabular-nums">{formatMoney(r.amount)}</span>,
            },
          ]}
          data={expenses}
        />
      )}
    </div>
  );
}
