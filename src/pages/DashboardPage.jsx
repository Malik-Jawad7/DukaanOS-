import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  TrendingUp,
  ShoppingBag,
  CircleDollarSign,
  Landmark,
  Wallet,
  Banknote,
  Plus,
  PackagePlus,
  Receipt,
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import { useApp, calcSaleTotals } from '../context/AppContext';
import { SALES_PURCHASES_SERIES } from '../data/mockData';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { activeBusiness, products, sales, purchases, expenses, payments, formatMoney } = useApp();
  const [dateRange, setDateRange] = useState('30D');
  const [customRange, setCustomRange] = useState({ from: '2026-11-01', to: '2026-12-07' });

  const chartData = useMemo(() => {
    return SALES_PURCHASES_SERIES[dateRange] || SALES_PURCHASES_SERIES['30D'];
  }, [dateRange]);

  const metrics = useMemo(() => {
    const chartSales = chartData.reduce((acc, row) => acc + row.sales, 0);
    const chartPurchases = chartData.reduce((acc, row) => acc + row.purchases, 0);
    const chartExpenses = chartData.reduce((acc, row) => acc + row.expenses, 0);

    // Blend live session entries for immediate responsiveness when user adds records
    const liveSalesDelta = sales.slice(0, Math.max(0, sales.length - 8)).reduce((s, r) => s + calcSaleTotals(r).total, 0);
    const livePurchasesDelta = purchases
      .slice(0, Math.max(0, purchases.length - 5))
      .reduce((s, r) => s + r.totalCost, 0);
    const liveExpensesDelta = expenses
      .slice(0, Math.max(0, expenses.length - 7))
      .reduce((s, r) => s + r.amount, 0);

    // Completed payment inflows/outflows (distinct from invoiced sales revenue)
    const settledInflowDelta = payments
      .slice(0, Math.max(0, payments.length - 12))
      .filter((p) => p.direction === 'received' && p.status === 'Completed')
      .reduce((s, p) => s + p.amountReceived, 0);
    const settledOutflowDelta = payments
      .slice(0, Math.max(0, payments.length - 12))
      .filter((p) => p.direction === 'sent' && p.status === 'Completed')
      .reduce((s, p) => s + p.amountPaid, 0);

    const totalSales = chartSales + liveSalesDelta;
    const totalPurchases = chartPurchases + livePurchasesDelta;
    const totalExpenses = chartExpenses + liveExpensesDelta;
    // Estimate Cost of Goods Sold from catalog margin (~78% COGS) rather than raw inventory restock purchases
    const avgCogsRatio = 0.78;
    const estimatedCogs = Math.round(totalSales * avgCogsRatio);
    const grossProfit = totalSales - estimatedCogs;
    const netProfit = grossProfit - totalExpenses;

    return {
      totalSales,
      totalPurchases,
      grossProfit,
      netProfit,
      totalExpenses,
      cashBalance: activeBusiness.cashBalance + settledInflowDelta - settledOutflowDelta - liveExpensesDelta,
    };
  }, [chartData, sales, purchases, expenses, payments, activeBusiness]);

  const topProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => b.soldUnits * b.sellingPrice - a.soldUnits * a.sellingPrice)
      .slice(0, 5);
  }, [products]);

  const lowStockProducts = useMemo(() => {
    return products.filter((p) => p.stock <= p.minStock).sort((a, b) => a.stock - b.stock);
  }, [products]);

  const recentTransactions = useMemo(() => {
    const saleEntries = sales.slice(0, 4).map((s) => ({
      id: s.id,
      date: s.date,
      party: s.customerName,
      kind: 'Sale',
      amount: calcSaleTotals(s).total,
      status: s.status,
      route: '/sales',
    }));
    const purchaseEntries = purchases.slice(0, 2).map((p) => ({
      id: p.id,
      date: p.date,
      party: p.supplierName,
      kind: 'Purchase',
      amount: -p.totalCost,
      status: p.paymentStatus,
      route: '/purchases',
    }));
    const expenseEntries = expenses.slice(0, 2).map((e) => ({
      id: e.id,
      date: e.date,
      party: e.title,
      kind: 'Expense',
      amount: -e.amount,
      status: e.status,
      route: '/expenses',
    }));
    return [...saleEntries, ...purchaseEntries, ...expenseEntries]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 6);
  }, [sales, purchases, expenses]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Overview"
        subtitle={`Financial pulse & operations for ${activeBusiness.name}`}
        actions={
          <>
            <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              customRange={customRange}
              onCustomChange={setCustomRange}
            />
            <Button onClick={() => navigate('/sales', { state: { openNew: true } })}>
              <Plus className="h-4 w-4" />
              New Sale
            </Button>
          </>
        }
      />

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales', { state: { openNew: true } })}
          className="flex items-center justify-between gap-2 bg-white hover:bg-emerald-50/40 border border-slate-200 hover:border-emerald-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">Create Invoice</p>
              <p className="text-[11px] text-slate-500">Record a sale</p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-600" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/purchases', { state: { openNew: true } })}
          className="flex items-center justify-between gap-2 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">New Purchase</p>
              <p className="text-[11px] text-slate-500">Restock from supplier</p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-700" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/inventory', { state: { openNew: true } })}
          className="flex items-center justify-between gap-2 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <PackagePlus className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">Add Product</p>
              <p className="text-[11px] text-slate-500">New SKU & price</p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-700" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/expenses', { state: { openNew: true } })}
          className="flex items-center justify-between gap-2 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">Log Expense</p>
              <p className="text-[11px] text-slate-500">Track overhead</p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-amber-600" />
        </button>
      </div>

      {/* 6 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <StatCard
          label="Total Sales"
          value={formatMoney(metrics.totalSales)}
          trend="+14.2%"
          trendLabel={`vs prior ${dateRange}`}
          icon={TrendingUp}
          positive
          accent="emerald"
        />
        <StatCard
          label="Total Purchases"
          value={formatMoney(metrics.totalPurchases)}
          trend="+6.8%"
          trendLabel="Inventory restocked"
          icon={ShoppingBag}
          positive
        />
        <StatCard
          label="Gross Profit"
          value={formatMoney(metrics.grossProfit)}
          trend={`${Math.round((metrics.grossProfit / Math.max(1, metrics.totalSales)) * 100)}% margin`}
          trendLabel="Sales less COGS"
          icon={CircleDollarSign}
          positive={metrics.grossProfit >= 0}
          accent="emerald"
        />
        <StatCard
          label="Net Profit"
          value={formatMoney(metrics.netProfit)}
          trend="+11.4%"
          trendLabel="After operating expenses"
          icon={Landmark}
          positive={metrics.netProfit >= 0}
          accent="emerald"
        />
        <StatCard
          label="Total Expenses"
          value={formatMoney(metrics.totalExpenses)}
          trend="-2.1%"
          trendLabel="Operating overhead"
          icon={Wallet}
          positive
          accent="amber"
        />
        <StatCard
          label="Cash Balance"
          value={formatMoney(metrics.cashBalance)}
          trend="Liquid"
          trendLabel="Bank & POS registers"
          icon={Banknote}
          positive
          accent="navy"
        />
      </div>

      {/* Main Chart + Low Stock Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Sales vs. Purchases Performance"
            subtitle={`Cashflow comparison across ${dateRange === 'CUSTOM' ? 'selected dates' : dateRange}`}
            action={
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Sales
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-800" /> Purchases
                </span>
              </div>
            }
          />
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoney(v, true)}
                  width={74}
                />
                <Tooltip
                  formatter={(value, name) => [formatMoney(value), name === 'sales' ? 'Sales' : 'Purchases']}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#F8FAFC' }}
                  labelStyle={{ color: '#94A3B8', marginBottom: '4px' }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fill="url(#salesFill)"
                />
                <Area
                  type="monotone"
                  dataKey="purchases"
                  stroke="#1E293B"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Low Stock Alerts */}
        <Card className="flex flex-col">
          <CardHeader
            title="Low Stock Alerts"
            subtitle={`${lowStockProducts.length} SKUs need attention`}
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/inventory')}>
                View All
              </Button>
            }
          />
          <div className="space-y-3 flex-1">
            {lowStockProducts.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                All products are well stocked above minimum thresholds.
              </div>
            ) : (
              lowStockProducts.map((item) => {
                const out = item.stock === 0;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/70"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                          out ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
                        }`}
                      >
                        <AlertTriangle className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {item.sku} · Min {item.minStock} {item.unit}s
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge variant={out ? 'danger' : 'warning'} dot>
                        {out ? 'Out of Stock' : `${item.stock} left`}
                      </Badge>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="w-full mt-4"
            onClick={() => navigate('/purchases', { state: { openNew: true } })}
          >
            Create Restock PO
          </Button>
        </Card>
      </div>

      {/* Recent Transactions & Top Selling Products */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Recent Transactions"
            subtitle="Latest sales, supplier bills, and operating expenses"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/sales')}>
                Sales Ledger <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => (
              <div
                key={tx.id}
                onClick={() => navigate(tx.route)}
                className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">{tx.id}</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {tx.kind}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate mt-0.5">{tx.party}</p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-semibold tabular-nums ${
                      tx.amount >= 0 ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${formatMoney(tx.amount)}` : formatMoney(tx.amount)}
                  </p>
                  <div className="mt-1">
                    <Badge>{tx.status}</Badge>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Top Selling Products"
            subtitle="Ranked by gross revenue contribution"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/inventory')}>
                Inventory <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <div className="space-y-3.5">
            {topProducts.map((prod, idx) => {
              const revenue = prod.soldUnits * prod.sellingPrice;
              const maxRev = topProducts[0].soldUnits * topProducts[0].sellingPrice;
              const pct = Math.max(12, Math.round((revenue / maxRev) * 100));
              return (
                <div key={prod.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-semibold text-slate-400 w-4">0{idx + 1}</span>
                      <span className="font-semibold text-slate-900 truncate">{prod.name}</span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="font-semibold text-slate-900">{formatMoney(revenue)}</span>
                      <span className="text-slate-400 ml-1.5">({prod.soldUnits} sold)</span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
