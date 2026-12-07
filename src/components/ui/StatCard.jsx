import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

export default function StatCard({
  label,
  value,
  trend,
  trendLabel,
  icon: Icon,
  positive = true,
  accent = 'neutral',
}) {
  const accentBg =
    accent === 'emerald'
      ? 'bg-emerald-50 text-emerald-600'
      : accent === 'navy'
        ? 'bg-slate-900 text-white'
        : accent === 'amber'
          ? 'bg-amber-50 text-amber-600'
          : accent === 'rose'
            ? 'bg-rose-50 text-rose-600'
            : 'bg-slate-100 text-slate-700';

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs hover:border-slate-300 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</p>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
              accent === 'emerald' ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {value}
          </p>
        </div>
        {Icon && (
          <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${accentBg}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {(trend !== undefined || trendLabel) && (
        <div className="mt-3.5 flex items-center gap-2 text-xs">
          {trend !== undefined && (
            <span
              className={`inline-flex items-center gap-0.5 font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${
                positive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
              }`}
            >
              {positive ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {trend}
            </span>
          )}
          {trendLabel && <span className="text-slate-500 truncate">{trendLabel}</span>}
        </div>
      )}
    </div>
  );
}
