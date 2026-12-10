import React from 'react';
import { Printer, CheckCircle2 } from 'lucide-react';
import { useApp, calcSaleTotals } from '../../context/AppContext';
import { documentHtml, printDocument, recordedSplit } from '../../lib/printDocument';
import Badge from './Badge';
import Button from './Button';

export default function InvoicePreview({ sale, onMarkPaid, onReturn }) {
  const { activeBusiness, customers, products, formatMoney } = useApp();
  if (!sale) return null;

  const { subtotal, discount, taxAmount, total } = calcSaleTotals(sale);
  const recorded = recordedSplit(total, sale.status);
  const customer = customers.find((item) => item.id === sale.customerId);

  const printInvoice = () => {
    printDocument({
      title: `Invoice ${sale.id}`,
      html: documentHtml({
        business: activeBusiness,
        title: `Sales invoice ${sale.id}`,
        meta: [
          ['Invoice date', sale.date],
          ['Customer', sale.customerName],
          ['Payment method', sale.paymentMethod],
          ['Payment status', sale.status],
          ['Customer outstanding', customer ? formatMoney(customer.outstandingBalance) : ''],
        ],
        columns: [
          { label: 'Product' },
          { label: 'SKU' },
          { label: 'Qty', right: true },
          { label: 'Unit price', right: true },
          { label: 'Amount', right: true },
        ],
        rows: (sale.items || []).map((item) => {
          const product = products.find((entry) => entry.id === item.productId);
          return [item.name, product?.sku || product?.barcode || '', item.qty, formatMoney(item.unitPrice), formatMoney(item.qty * item.unitPrice)];
        }),
        totals: [
          ['Subtotal', formatMoney(subtotal)],
          ['Discount', formatMoney(discount)],
          [`Tax (${sale.taxRate || 0}%)`, formatMoney(taxAmount)],
          ['Grand total', formatMoney(total)],
          ['Amount recorded as paid', formatMoney(recorded.paid)],
          ['Remaining on this invoice', formatMoney(recorded.balance)],
        ],
        note: 'Paid and remaining amounts follow the invoice status saved on this sale. A receipt upload does not verify the payment.',
      }),
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Tax Invoice
            </p>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">{activeBusiness.name}</h3>
            <p className="text-xs text-slate-500">{activeBusiness.address}</p>
            <p className="text-xs text-slate-500">Tax ID: {activeBusiness.taxId}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-sm font-bold text-slate-900 tabular-nums">{sale.id}</p>
            <p className="text-xs text-slate-500 mt-0.5">Issued: {sale.date}</p>
            <div className="mt-2">
              <Badge dot>{sale.status}</Badge>
            </div>
          </div>
        </div>

        {/* Bill to */}
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div>
            <p className="text-slate-400 uppercase tracking-wider font-semibold text-[10px]">
              Billed To
            </p>
            <p className="font-semibold text-slate-900 mt-1">{sale.customerName}</p>
          </div>
          <div className="text-right">
            <p className="text-slate-400 uppercase tracking-wider font-semibold text-[10px]">
              Payment Method
            </p>
            <p className="font-semibold text-slate-900 mt-1">{sale.paymentMethod}</p>
          </div>
        </div>

        {/* Line items */}
        <div className="overflow-x-auto border border-slate-100 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Item</th>
                <th className="px-3 py-2 font-semibold text-right">Qty</th>
                <th className="px-3 py-2 font-semibold text-right">Price</th>
                <th className="px-3 py-2 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sale.items.map((item, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-medium text-slate-800">{item.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{item.qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                    {formatMoney(item.unitPrice)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-900">
                    {formatMoney(item.qty * item.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end">
          <div className="w-full sm:w-64 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatMoney(subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Discount</span>
              <span className="tabular-nums text-rose-600">-{formatMoney(discount)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Tax ({sale.taxRate}%)</span>
              <span className="tabular-nums">{formatMoney(taxAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total</span>
              <span className="tabular-nums text-emerald-700">{formatMoney(total)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={printInvoice}
        >
          <Printer className="h-3.5 w-3.5" />
          Print / Save PDF
        </Button>
        {sale.status !== 'Paid' && sale.status !== 'Returned' && onMarkPaid && (
          <Button size="sm" onClick={() => onMarkPaid(sale.id)}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            Mark as Paid
          </Button>
        )}
        {sale.status !== 'Returned' && onReturn && (
          <Button variant="secondary" size="sm" onClick={() => onReturn(sale.id)}>
            Return
          </Button>
        )}
      </div>
    </div>
  );
}
