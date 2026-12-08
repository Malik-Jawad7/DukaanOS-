import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { documentHtml, printDocument } from '../lib/printDocument';
import { PAYMENT_METHODS, PAYMENT_STATUSES } from '../data/paymentMockData';
import PageHeader from '../components/ui/PageHeader';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import { Card } from '../components/ui/Card';
import DataTable from '../components/ui/DataTable';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import TransactionDetailModal from '../components/payments/TransactionDetailModal';

const TABS = [
  { id: 'all', label: 'All Transactions' },
  { id: 'received', label: 'Received Payments' },
  { id: 'sent', label: 'Sent Payments' },
];

function getCutoffDate(range) {
  const anchor = new Date('2026-12-07T00:00:00');
  if (range === '7D') {
    anchor.setDate(anchor.getDate() - 7);
    return anchor.toISOString().slice(0, 10);
  }
  if (range === '30D') {
    anchor.setDate(anchor.getDate() - 30);
    return anchor.toISOString().slice(0, 10);
  }
  if (range === '90D') {
    anchor.setDate(anchor.getDate() - 90);
    return anchor.toISOString().slice(0, 10);
  }
  return '2026-01-01';
}

export default function TransactionHistoryPage() {
  const { payments, formatMoney, pushToast, activeBusiness } = useApp();

  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateRange, setDateRange] = useState('30D');
  const [customRange, setCustomRange] = useState({ from: '2026-11-01', to: '2026-12-07' });
  const [selectedTx, setSelectedTx] = useState(null);

  const filtered = useMemo(() => {
    const cutoff = getCutoffDate(dateRange);
    return payments.filter((p) => {
      if (tab !== 'all' && p.direction !== tab) return false;
      if (methodFilter !== 'All' && p.paymentMethod !== methodFilter) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;

      if (dateRange === 'CUSTOM') {
        if (customRange.from && p.date < customRange.from) return false;
        if (customRange.to && p.date > customRange.to) return false;
      } else if (p.date < cutoff) {
        return false;
      }

      const q = search.trim().toLowerCase();
      if (q) {
        const hit =
          p.id.toLowerCase().includes(q) ||
          p.partyName.toLowerCase().includes(q) ||
          (p.referenceId || '').toLowerCase().includes(q) ||
          (p.linkedDocId || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      return true;
    });
  }, [payments, tab, methodFilter, statusFilter, dateRange, customRange, search]);

  const handleExportCSV = () => {
    const headers = [
      'Transaction ID',
      'Date',
      'Time',
      'Direction',
      'Party',
      'Payment Method',
      'Reference ID',
      'Transaction Amount',
      'Amount Received',
      'Amount Paid',
      'Status',
      'Linked Document',
    ];
    const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((tx) =>
      [
        tx.id,
        tx.date,
        tx.time || '',
        tx.direction,
        tx.partyName,
        tx.paymentMethod,
        tx.referenceId || '',
        tx.transactionAmount,
        tx.amountReceived,
        tx.amountPaid,
        tx.status,
        tx.linkedDocId || '',
      ]
        .map(escape)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dukaanos-transactions-${dateRange.toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    pushToast('CSV Exported', `Downloaded ${filtered.length} transaction(s).`);
  };

  const columns = [
    {
      key: 'id',
      header: 'Transaction',
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <div
            className={`h-7 w-7 rounded-md flex items-center justify-center shrink-0 ${
              row.direction === 'received'
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {row.direction === 'received' ? (
              <ArrowDownLeft className="h-3.5 w-3.5" />
            ) : (
              <ArrowUpRight className="h-3.5 w-3.5" />
            )}
          </div>
          <div>
            <p className="font-semibold text-slate-900 tabular-nums">{row.id}</p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {row.date} {row.time ? `· ${row.time}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'partyName',
      header: 'Customer / Recipient',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.partyName}</p>
          <p className="text-[11px] text-slate-500 capitalize">
            {row.partyType} {row.linkedDocId ? `· ${row.linkedDocId}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method & Ref ID',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{row.paymentMethod}</p>
          <p className="text-[11px] font-mono text-slate-400">{row.referenceId || '—'}</p>
        </div>
      ),
    },
    {
      key: 'transactionAmount',
      header: 'Amount',
      align: 'right',
      render: (row) => {
        const isRec = row.direction === 'received';
        return (
          <div className="tabular-nums">
            <p className={`font-semibold ${isRec ? 'text-emerald-700' : 'text-slate-900'}`}>
              {isRec ? `+${formatMoney(row.transactionAmount)}` : `-${formatMoney(row.transactionAmount)}`}
            </p>
            {row.status !== 'Completed' && (
              <p className="text-[10px] text-slate-400">Settled: {formatMoney(0)}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'receipt',
      header: 'Receipt',
      render: (row) =>
        row.receipt ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
            <FileCheck2 className="h-3.5 w-3.5" /> View
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge dot>{row.status}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTx(row);
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaction History"
        subtitle="Unified ledger of all incoming customer receipts and outgoing supplier payments"
        actions={
          <>
            <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              customRange={customRange}
              onCustomChange={setCustomRange}
            />
            <Button variant="secondary" onClick={handleExportCSV}>
              <FileSpreadsheet className="h-4 w-4" />
              Export CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() => printDocument({
                title: 'Transaction history',
                html: documentHtml({
                  business: activeBusiness,
                  title: 'Transaction history',
                  columns: [
                    { label: 'Reference' },
                    { label: 'Date' },
                    { label: 'Party' },
                    { label: 'Method' },
                    { label: 'Status' },
                    { label: 'Amount', right: true },
                  ],
                  rows: filtered.map((row) => [
                    row.id,
                    row.date,
                    row.partyName,
                    row.paymentMethod,
                    row.status,
                    formatMoney(row.transactionAmount),
                  ]),
                  note: 'Printed from the payments currently shown. A reference is not a verified bank payment.',
                }),
              })}
            >
              <Printer className="h-4 w-4" />
              Print
            </Button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1 shadow-2xs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Showing <span className="font-semibold text-slate-900">{filtered.length}</span> transaction(s)
        </p>
      </div>

      {/* Filters */}
      <Card padding="p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer, recipient, invoice/PO, or reference ID..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Payment Methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-emerald-500"
          >
            <option value="All">All Statuses</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        emptyTitle="No transactions found"
        emptyDescription="Try expanding your date range or resetting the payment filters."
        onRowClick={(row) => setSelectedTx(row)}
      />

      <TransactionDetailModal
        transaction={selectedTx}
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
