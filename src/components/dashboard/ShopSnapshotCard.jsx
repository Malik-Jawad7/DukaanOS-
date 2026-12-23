import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Sparkles,
  Truck,
  Wallet,
} from 'lucide-react';

function MiniBars({ bars, tone = 'emerald' }) {
  const color = tone === 'amber' ? 'bg-amber-400/70' : tone === 'sky' ? 'bg-sky-400/70' : 'bg-emerald-400/75';
  const dimColor = tone === 'amber' ? 'bg-amber-400/20' : tone === 'sky' ? 'bg-sky-400/20' : 'bg-emerald-400/20';
  return (
    <div className="flex h-6 items-end gap-1" aria-hidden="true">
      {bars.map((height, idx) => (
        <span
          key={idx}
          style={{ height: `${height}%` }}
          className={`w-1.5 rounded-full transition-all duration-300 ${idx >= bars.length - 2 ? color : dimColor}`}
        />
      ))}
    </div>
  );
}

/**
 * Premium dark-navy "Today in your shop" SaaS dashboard card.
 * Renders real workspace metrics when `metrics` is provided (signed-in view),
 * or an honest, zero-misleading-numbers live workspace preview when signed out.
 */
export default function ShopSnapshotCard({
  workspaceName,
  metrics,
  formatMoney,
  dateLabel,
  ctaTo,
  ctaLabel = 'Open dashboard',
  compact = false,
  lockedMetrics = {},
  footerLabel,
}) {
  const isLive = Boolean(metrics && formatMoney);
  const lowStockCount = isLive ? Number(metrics.stockAlerts || 0) : 0;
  const payablesLocked = Boolean(isLive && lockedMetrics?.payables);
  const cashLocked = Boolean(isLive && lockedMetrics?.cash);

  const cards = [
    {
      key: 'sales',
      label: "Today's Sales",
      icon: Banknote,
      value: isLive ? formatMoney(metrics.salesToday || 0) : 'Live total',
      badge: isLive
        ? `${metrics.salesTodayCount || 0} ${metrics.salesTodayCount === 1 ? 'invoice' : 'invoices'}`
        : 'Per invoice',
      note: isLive ? (dateLabel || 'Updated from sales ledger') : 'Auto-summed from your sales',
      tone: 'emerald',
      bars: [28, 42, 36, 58, 52, 74, 88],
      to: isLive ? '/sales' : undefined,
    },
    {
      key: 'stock',
      label: 'Stock Alerts',
      icon: AlertTriangle,
      value: isLive ? `${lowStockCount} ${lowStockCount === 1 ? 'SKU' : 'SKUs'}` : 'Threshold watch',
      badge: isLive ? (lowStockCount === 0 ? 'Healthy' : 'Needs restock') : 'Auto-alert',
      note: isLive
        ? `${metrics.productCount || 0} active ${metrics.productCount === 1 ? 'product' : 'products'} tracked`
        : 'Flags items at or below min stock',
      tone: isLive && lowStockCount > 0 ? 'amber' : 'emerald',
      bars: lowStockCount > 0 ? [35, 50, 45, 70, 62, 85, 95] : [40, 32, 38, 28, 30, 22, 20],
      to: isLive ? '/inventory' : undefined,
    },
    {
      key: 'payables',
      label: 'Supplier Payables',
      icon: payablesLocked ? Lock : Truck,
      value: payablesLocked ? 'Growth plan' : (isLive ? formatMoney(metrics.supplierPayables || 0) : 'Open bills'),
      badge: payablesLocked ? 'Upgrade' : (isLive ? (metrics.supplierPayables > 0 ? 'Due to vendors' : 'All settled') : 'Vendor ledger'),
      note: payablesLocked ? 'Unlock suppliers & purchases' : (isLive ? 'Outstanding purchase balances' : 'Tracks what you owe suppliers'),
      tone: payablesLocked ? 'amber' : (isLive && metrics.supplierPayables > 0 ? 'sky' : 'emerald'),
      bars: payablesLocked ? [20, 20, 20, 20, 20, 20, 20] : [48, 38, 56, 44, 50, 36, 42],
      to: isLive ? (payablesLocked ? '/billing' : '/suppliers') : undefined,
    },
    {
      key: 'cash',
      label: 'Cash Balance',
      icon: cashLocked ? Lock : Wallet,
      value: cashLocked ? 'Growth plan' : (isLive ? formatMoney(metrics.cashBalance || 0) : 'Register cash'),
      badge: cashLocked ? 'Upgrade' : (isLive ? 'On hand' : 'Real-time'),
      note: cashLocked ? 'Unlock payments ledger' : (isLive ? 'Opening, paid sales & completed payments' : 'Reconciles cash in & cash out'),
      tone: cashLocked ? 'amber' : 'emerald',
      bars: cashLocked ? [20, 20, 20, 20, 20, 20, 20] : [32, 46, 52, 60, 58, 72, 82],
      to: isLive ? (cashLocked ? '/billing' : '/payments') : undefined,
    },
  ];

  const toneStyles = {
    emerald: {
      iconBox: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25',
      badge: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/20',
      hover: 'hover:border-emerald-400/40',
    },
    amber: {
      iconBox: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25',
      badge: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/20',
      hover: 'hover:border-amber-400/40',
    },
    sky: {
      iconBox: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25',
      badge: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/20',
      hover: 'hover:border-sky-400/40',
    },
  };

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border border-slate-700/70 bg-[#0B1324] text-white shadow-[0_24px_70px_-24px_rgba(2,6,23,0.75)] ${
        compact ? 'p-5 sm:p-6' : 'p-5 sm:p-7'
      }`}
    >
      {/* Subtle ambient navy + emerald glow */}
      <div
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-sky-500/10 blur-3xl"
        aria-hidden="true"
      />

      {/* Top chrome / header */}
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {isLive ? 'Live Workspace' : 'Workspace Preview'}
          </div>
          <h2 className={`mt-3 font-display font-bold tracking-tight text-white ${compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-[26px]'}`}>
            Today in your shop
          </h2>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            {isLive
              ? `${workspaceName || 'Your business'} · Private tenant metrics${dateLabel ? ` · ${dateLabel}` : ''}`
              : 'Your private dashboard updates automatically once you record transactions.'}
          </p>
        </div>
        {ctaTo && (
          <Link
            to={ctaTo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:border-emerald-400/40 hover:bg-emerald-500/10"
          >
            {ctaLabel}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* 4 Core KPI cards */}
      <div
        className={`relative mt-5 grid grid-cols-1 gap-3 ${
          compact ? 'sm:grid-cols-2 xl:grid-cols-4' : 'min-[460px]:grid-cols-2'
        }`}
      >
        {cards.map((card) => {
          const styles = toneStyles[card.tone] || toneStyles.emerald;
          const Icon = card.icon;
          const body = (
            <div
              className={`group flex h-full flex-col justify-between rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xs transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] ${styles.hover}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-slate-300">{card.label}</p>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${styles.iconBox}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-2">
                <p
                  className={`font-display font-bold tracking-tight text-white tabular-nums ${
                    isLive ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
                  }`}
                >
                  {card.value}
                </p>
                <MiniBars bars={card.bars} tone={card.tone} />
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${styles.badge}`}>
                  {isLive && card.key === 'stock' && lowStockCount === 0 && (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  {card.badge}
                </span>
                <span className="truncate text-[11px] text-slate-400">{card.note}</span>
              </div>
            </div>
          );

          if (card.to) {
            return (
              <Link key={card.key} to={card.to} className="block focus:outline-none">
                {body}
              </Link>
            );
          }
          return <div key={card.key}>{body}</div>;
        })}
      </div>

      {/* Footer status strip */}
      <div className="relative mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-slate-950/40 px-3.5 py-2.5 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          {isLive
            ? 'Isolated to this workspace only. Other businesses cannot access these figures.'
            : 'No fabricated demo figures. Every workspace starts clean with isolated data.'}
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-emerald-300/90">
          <Sparkles className="h-3 w-3" />
          {footerLabel || (isLive ? 'Private multi-tenant ledger' : 'Free plan unlocks all Business modules')}
        </span>
      </div>
    </div>
  );
}
