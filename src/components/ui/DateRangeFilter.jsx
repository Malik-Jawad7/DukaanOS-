import React from 'react';
import { Calendar } from 'lucide-react';

const RANGES = [
  { id: '7D', label: '7D' },
  { id: '30D', label: '30D' },
  { id: '90D', label: '90D' },
  { id: 'YTD', label: 'YTD' },
];

export default function DateRangeFilter({ value, onChange, customRange, onCustomChange }) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1 shadow-2xs">
      <span className="hidden sm:inline-flex items-center gap-1.5 px-2 text-xs text-slate-500">
        <Calendar className="h-3.5 w-3.5" />
      </span>
      {RANGES.map((range) => {
        const active = value === range.id;
        return (
          <button
            key={range.id}
            type="button"
            onClick={() => onChange(range.id)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-[#0F172A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {range.label}
          </button>
        );
      })}
      {onCustomChange && (
        <div className="hidden md:flex items-center gap-1 pl-1 border-l border-slate-200">
          <input
            type="date"
            value={customRange?.from || ''}
            onChange={(e) => {
              onChange('CUSTOM');
              onCustomChange({ ...customRange, from: e.target.value });
            }}
            className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:outline-none focus:border-emerald-500"
          />
          <span className="text-xs text-slate-400">–</span>
          <input
            type="date"
            value={customRange?.to || ''}
            onChange={(e) => {
              onChange('CUSTOM');
              onCustomChange({ ...customRange, to: e.target.value });
            }}
            className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:outline-none focus:border-emerald-500"
          />
        </div>
      )}
    </div>
  );
}
