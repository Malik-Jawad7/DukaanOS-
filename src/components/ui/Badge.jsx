import React from 'react';

const VARIANT_STYLES = {
  success: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
  warning: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
  info: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20',
  neutral: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/15',
  navy: 'bg-slate-900 text-white',
};

const DOT_STYLES = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-sky-500',
  neutral: 'bg-slate-400',
  navy: 'bg-emerald-400',
};

export function statusToVariant(status) {
  const normalized = String(status || '').toLowerCase();
  if (['paid', 'approved', 'in stock', 'active', 'completed'].includes(normalized)) return 'success';
  if (['partial', 'pending', 'low stock'].includes(normalized)) return 'warning';
  if (['overdue', 'unpaid', 'out of stock', 'cancelled'].includes(normalized)) return 'danger';
  return 'neutral';
}

export default function Badge({ children, variant, dot = false, className = '' }) {
  const resolved = variant || statusToVariant(children);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
        VARIANT_STYLES[resolved] || VARIANT_STYLES.neutral
      } ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[resolved] || DOT_STYLES.neutral}`} />}
      {children}
    </span>
  );
}
