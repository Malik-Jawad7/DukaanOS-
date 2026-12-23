import React, { useEffect, useMemo, useState } from 'react';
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
  Plus,
  PackagePlus,
  Receipt,
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import { useApp, calcSaleTotals, localToday } from '../context/AppContext';
import { api } from '../lib/api';
import { buildActivitySeries } from '../lib/series';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import ShopSnapshotCard from '../components/dashboard/ShopSnapshotCard';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { activeBusiness, products, sales, purchases, expenses, payments, customers, suppliers, formatMoney, entitlements, subscription, accessMode, plansUnlocked } = useApp();
  const isFree = subscription?.planId === 'trial';
  const tier = plansUnlocked || isFree
    ? 'business'
    : (subscription?.planId === 'business' ? 'business' : subscription?.planId === 'growth' ? 'growth' : 'starter');
  const overviewTitle = {
    starter: 'Shop overview',
    growth: 'Operations',
    business: isFree ? 'Business overview (Free)' : 'Business overview',
  }[tier];
  const overviewSubtitle = {
    starter: `Dashboard, products, inventory, sales, customers, and basic reports for ${activeBusiness.name}`,
    growth: `POS, purchases, suppliers, payments, warehouses, and advanced reports for ${activeBusiness.name}`,
    business: `All modules unlocked — branches, staff roles, audit log, and analytics for ${activeBusiness.name}`,
  }[tier];
  const [dateRange, setDateRange] = useState('30D');
  const [customRange, setCustomRange] = useState(() => {
    const start = new Date();
    start.setDate(start.getDate() - 30);
    const from = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    return { from, to: localToday() };
  });

  const activity = useMemo(
    () => buildActivitySeries(sales, purchases, expenses, dateRange, customRange, products),
    [sales, purchases, expenses, dateRange, customRange, products]
  );
  const chartData = activity.points;

  const today = localToday();
  const [serverSummary, setServerSummary] = useState(null);

  useEffect(() => {
    if (!activeBusiness?.id) {
      setServerSummary(null);
      return;
    }
    let active = true;
    api(`/api/dashboard/summary?date=${encodeURIComponent(today)}`)
      .then((data) => {
        if (active) setServerSummary(data);
      })
      .catch(() => {
        if (active) setServerSummary(null);
      });
    return () => {
      active = false;
    };
  }, [activeBusiness?.id, today, sales.length, purchases.length, payments.length, products.length, customers.length, suppliers.length]);

  const todayBook = useMemo(() => {
    const settled = (total, status) => {
      if (status === 'Paid') return Number(total) || 0;
      if (status === 'Partial') return (Number(total) || 0) - Math.round((Number(total) || 0) * 0.5);
      return 0;
    };
    const todaySales = sales.filter((sale) => sale.date === today && sale.status !== 'Returned');
    const todayPurchases = purchases.filter((purchase) => purchase.date === today && purchase.paymentStatus !== 'Returned');
    const saleCash = sales.reduce((sum, sale) => {
      if (sale.status === 'Returned' || /^credit\b/i.test(sale.paymentMethod || '')) return sum;
      return sum + settled(calcSaleTotals(sale).total, sale.status);
    }, 0);
    const purchaseCash = purchases.reduce((sum, purchase) => {
      if (purchase.paymentStatus === 'Returned') return sum;
      const status = purchase.paymentStatus === 'Unpaid' ? 'Pending' : purchase.paymentStatus;
      return sum + settled(purchase.totalCost, status);
    }, 0);
    const inflow = payments
      .filter((payment) => payment.direction === 'received' && payment.status === 'Completed')
      .reduce((sum, payment) => sum + payment.amountReceived, 0);
    const outflow = payments
      .filter((payment) => payment.direction === 'sent' && payment.status === 'Completed')
      .reduce((sum, payment) => sum + payment.amountPaid, 0);
    return {
      salesTotal: todaySales.reduce((sum, sale) => sum + calcSaleTotals(sale).total, 0),
      salesCount: todaySales.length,
      purchasesTotal: todayPurchases.reduce((sum, purchase) => sum + Number(purchase.totalCost || 0), 0),
      purchasesCount: todayPurchases.length,
      productCount: products.length,
      lowStock: products.filter((product) => product.stock <= product.minStock).length,
      receivables: customers.reduce((sum, customer) => sum + Number(customer.outstandingBalance || 0), 0),
      payables: suppliers.reduce((sum, supplier) => sum + Number(supplier.outstandingPayable || 0), 0),
      cash: Number(activeBusiness.cashBalance || 0) + inflow - outflow + saleCash - purchaseCash,
    };
  }, [sales, purchases, payments, products, customers, suppliers, activeBusiness, today]);

  const snapshotMetrics = useMemo(() => {
    if (serverSummary) {
      return {
        salesToday: serverSummary.salesToday,
        salesTodayCount: serverSummary.salesTodayCount,
        stockAlerts: serverSummary.stockAlerts,
        productCount: serverSummary.productCount,
        supplierPayables: serverSummary.supplierPayables,
        cashBalance: serverSummary.cashBalance,
        customerReceivables: serverSummary.customerReceivables,
      };
    }
    return {
      salesToday: todayBook.salesTotal,
      salesTodayCount: todayBook.salesCount,
      stockAlerts: todayBook.lowStock,
      productCount: todayBook.productCount,
      supplierPayables: todayBook.payables,
      cashBalance: todayBook.cash,
      customerReceivables: todayBook.receivables,
    };
  }, [serverSummary, todayBook]);

  const metrics = useMemo(() => {
    const { sales: totalSales, purchases: totalPurchases, expenses: totalExpenses, cogs } = activity.totals;
    return {
      totalSales,
      totalPurchases,
      grossProfit: totalSales - cogs,
      netProfit: totalSales - cogs - totalExpenses,
      totalExpenses,
    };
  }, [activity]);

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
        title={overviewTitle}
        subtitle={overviewSubtitle}
        actions={
          <>
            <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              customRange={customRange}
              onCustomChange={setCustomRange}
            />
            {entitlements?.sales && (
              <Button onClick={() => navigate('/sales', { state: { openNew: true } })}>
                <Plus className="h-4 w-4" />
                New Sale
              </Button>
            )}
          </>
        }
      />
      {activeBusiness.isDemo && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Sample workspace. These records belong only to this demonstration account. A new business starts empty.
        </p>
      )}
      {subscription?.status === 'pending_payment' && !plansUnlocked && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          {subscription.planName} is saved for this workspace. Registration does not confirm payment, so its modules stay locked.
        </p>
      )}
      {subscription?.status === 'trialing' && !plansUnlocked && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          Free trial{subscription.daysLeft != null ? `, ${subscription.daysLeft} days left` : ''}. Only the trial modules are open.
        </p>
      )}
      {accessMode === 'readonly' && !plansUnlocked && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          This subscription is {subscription?.status || 'inactive'}. Saved records stay visible. New entries stay off until it is renewed.
        </p>
      )}

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {entitlements?.sales && <button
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
        </button>}

        {entitlements?.purchases && <button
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
        </button>}

        {entitlements?.inventory && <button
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
        </button>}

        {entitlements?.expenses && <button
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
        </button>}
      </div>

      <ShopSnapshotCard
        workspaceName={activeBusiness.name}
        metrics={snapshotMetrics}
        formatMoney={formatMoney}
        dateLabel={today}
        compact
        lockedMetrics={{
          payables: !entitlements?.suppliers,
          cash: !entitlements?.payments,
        }}
        footerLabel={`${subscription?.planName || 'Plan'} workspace`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          label="Purchases today"
          value={formatMoney(todayBook.purchasesTotal)}
          trend={todayBook.purchasesCount ? `${todayBook.purchasesCount} bills` : 'No purchases recorded today'}
          trendLabel={today}
          icon={ShoppingBag}
          positive
        />
        <StatCard
          label="Customer receivables"
          value={formatMoney(snapshotMetrics.customerReceivables)}
          trend={snapshotMetrics.customerReceivables ? 'Still owed by customers' : 'Nothing outstanding'}
          trendLabel="This workspace"
          icon={Receipt}
          positive={snapshotMetrics.customerReceivables === 0}
        />
      </div>

      {/* 6 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <StatCard
          label="Total Sales"
          value={formatMoney(metrics.totalSales)}
          trend={`${activity.totals.salesCount} invoices`}
          trendLabel="In this range"
          icon={TrendingUp}
          positive
          accent="emerald"
        />
        {entitlements?.purchases ? (
          <StatCard
            label="Total Purchases"
            value={formatMoney(metrics.totalPurchases)}
            trend={`${activity.totals.purchaseCount} orders`}
            trendLabel="In this range"
            icon={ShoppingBag}
            positive
          />
        ) : (
          <StatCard
            label="Products"
            value={String(products.length)}
            trend={`${customers.length} customers`}
            trendLabel="This location"
            icon={ShoppingBag}
            positive
          />
        )}
        {entitlements?.analytics && (
          <StatCard
            label="Gross Profit"
            value={formatMoney(metrics.grossProfit)}
            trend={`${Math.round((metrics.grossProfit / Math.max(1, metrics.totalSales)) * 100)}% margin`}
            trendLabel="Sales less COGS"
            icon={CircleDollarSign}
            positive={metrics.grossProfit >= 0}
            accent="emerald"
          />
        )}
        {entitlements?.analytics && (
          <StatCard
            label="Net Profit"
            value={formatMoney(metrics.netProfit)}
            trend={`${activity.totals.salesCount} invoices`}
            trendLabel="After operating expenses"
            icon={Landmark}
            positive={metrics.netProfit >= 0}
            accent="emerald"
          />
        )}
        <StatCard
          label="Total Expenses"
          value={formatMoney(metrics.totalExpenses)}
          trend={`${activity.totals.expenseCount} entries`}
          trendLabel="Operating overhead"
          icon={Wallet}
          positive
          accent="amber"
        />
        {tier === 'growth' && (
          <StatCard
            label="Suppliers"
            value={String(suppliers.length)}
            trend={`${lowStockProducts.length} low stock`}
            trendLabel="Warehouse alerts"
            icon={ShoppingBag}
            positive={lowStockProducts.length === 0}
          />
        )}
        {tier === 'business' && (
          <StatCard
            label="Workspace"
            value={activeBusiness.location || 'All branches'}
            trend="Consolidated"
            trendLabel="Staff and audit are in the menu"
            icon={Landmark}
            positive
          />
        )}
      </div>

      {/* Main Chart + Low Stock Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <CardHeader
            title={entitlements?.purchases ? 'Sales vs. Purchases' : 'Sales'}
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
                {entitlements?.purchases && (
                  <Area
                    type="monotone"
                    dataKey="purchases"
                    stroke="#1E293B"
                    strokeWidth={2}
                    fillOpacity={0}
                  />
                )}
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
              entitlements?.inventory ? (
                <Button variant="ghost" size="sm" onClick={() => navigate('/inventory')}>
                  View All
                </Button>
              ) : null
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
          {entitlements?.purchases && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full mt-4"
              onClick={() => navigate('/purchases', { state: { openNew: true } })}
            >
              Create Restock PO
            </Button>
          )}
        </Card>
      </div>

      {/* Recent Transactions & Top Selling Products */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Recent Transactions"
            subtitle="Latest sales, supplier bills, and operating expenses"
            action={
              entitlements?.sales ? (
                <Button variant="ghost" size="sm" onClick={() => navigate('/sales')}>
                  Sales Ledger <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              ) : null
            }
          />
          <div className="divide-y divide-slate-100">
            {recentTransactions.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">No sales or purchases recorded in this workspace yet.</p>
            )}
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
              entitlements?.inventory ? (
                <Button variant="ghost" size="sm" onClick={() => navigate('/inventory')}>
                  Inventory <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              ) : null
            }
          />
          <div className="space-y-3.5">
            {topProducts.map((prod, idx) => {
              const revenue = prod.soldUnits * prod.sellingPrice;
              const maxRev = topProducts[0].soldUnits * topProducts[0].sellingPrice;
              const pct = maxRev > 0 ? Math.max(8, Math.round((revenue / maxRev) * 100)) : 0;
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
