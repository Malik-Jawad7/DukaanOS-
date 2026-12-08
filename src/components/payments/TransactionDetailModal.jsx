import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import Modal from '../ui/Modal';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { useApp } from '../../context/AppContext';
import { documentHtml, printDocument } from '../../lib/printDocument';
import { formatFileSize } from './ReceiptUpload';
import { getGatewayReadinessStatus } from '../../services/paymentGateway';

export default function TransactionDetailModal({ transaction, open, onClose }) {
  const { formatMoney, updatePaymentStatus, pushToast, activeBusiness, customers, suppliers } = useApp();

  if (!transaction) return null;

  const isReceived = transaction.direction === 'received';
  const gatewayInfo = getGatewayReadinessStatus(transaction.paymentMethod);

  const party = isReceived
    ? customers.find((item) => item.id === transaction.partyId)
    : suppliers.find((item) => item.id === transaction.partyId);

  const printVoucher = () => {
    printDocument({
      title: `${isReceived ? 'Receipt' : 'Voucher'} ${transaction.id}`,
      html: documentHtml({
        business: activeBusiness,
        title: isReceived ? `Customer receipt ${transaction.id}` : `Supplier payment voucher ${transaction.id}`,
        meta: [
          ['Date', `${transaction.date}${transaction.time ? ` ${transaction.time}` : ''}`],
          [isReceived ? 'Customer' : 'Supplier', transaction.partyName],
          ['Payment method', transaction.paymentMethod],
          ['Reference', transaction.referenceId],
          ['Related document', transaction.linkedDocId],
          ['Recorded status', transaction.status],
          [isReceived ? 'Customer outstanding' : 'Supplier payable', party ? formatMoney(isReceived ? party.outstandingBalance : party.outstandingPayable) : ''],
        ],
        totals: [
          [isReceived ? 'Amount received' : 'Amount paid', formatMoney(transaction.transactionAmount)],
        ],
        note: transaction.notes || 'A reference number or uploaded file is stored with this record. It does not verify the payment with a bank.',
      }),
    });
  };

  const handleDownloadReceipt = () => {
    const rec = transaction.receipt;
    if (!rec?.previewUrl) return;
    const a = document.createElement('a');
    a.href = rec.previewUrl;
    a.download = rec.name || `${transaction.id}-receipt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    pushToast('Receipt file downloaded', 'The file is the attachment saved with this payment. It does not verify the payment.');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Transaction ${transaction.id}`}
      subtitle={`${isReceived ? 'Received from' : 'Sent to'} ${transaction.partyName}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Top Accounting Summary */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                isReceived ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-900 text-white'
              }`}
            >
              {isReceived ? (
                <ArrowDownLeft className="h-5 w-5" />
              ) : (
                <ArrowUpRight className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {isReceived ? 'Payment Received' : 'Payment Sent'} · {transaction.paymentMethod}
              </p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {formatMoney(transaction.transactionAmount)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge dot>{transaction.status}</Badge>
          </div>
        </div>

        {/* Separated Accounting Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 bg-white">
            <p className="text-slate-400 font-medium">Transaction Amount</p>
            <p className="text-sm font-bold text-slate-900 tabular-nums mt-1">
              {formatMoney(transaction.transactionAmount)}
            </p>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-white">
            <p className="text-slate-400 font-medium">Amount Received (Settled)</p>
            <p className="text-sm font-bold text-emerald-700 tabular-nums mt-1">
              {formatMoney(transaction.amountReceived)}
            </p>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-white">
            <p className="text-slate-400 font-medium">Amount Paid (Settled)</p>
            <p className="text-sm font-bold text-slate-900 tabular-nums mt-1">
              {formatMoney(transaction.amountPaid)}
            </p>
          </div>
        </div>

        {transaction.status === 'Pending' && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            Pending transactions are excluded from settled totals and do not reduce customer or supplier outstanding balances until marked Completed.
          </div>
        )}

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs border-t border-slate-100 pt-4">
          <div>
            <p className="text-slate-400 font-medium">Counterparty</p>
            <p className="text-slate-900 font-semibold mt-0.5">{transaction.partyName}</p>
            {transaction.partyContact && (
              <p className="text-slate-500 mt-0.5">{transaction.partyContact}</p>
            )}
          </div>
          <div>
            <p className="text-slate-400 font-medium">Reference ID</p>
            <p className="font-mono font-semibold text-slate-900 mt-0.5">
              {transaction.referenceId || '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Payment Channel</p>
            <p className="text-slate-800 mt-0.5">
              {transaction.channelDetails || transaction.paymentMethod}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Date & Time</p>
            <p className="text-slate-800 tabular-nums mt-0.5">
              {transaction.date} {transaction.time ? `at ${transaction.time}` : ''}
            </p>
          </div>
          {transaction.linkedDocId && (
            <div>
              <p className="text-slate-400 font-medium">Linked Document</p>
              <p className="font-mono font-semibold text-slate-800 mt-0.5">
                {transaction.linkedDocId}
              </p>
            </div>
          )}
          <div className="sm:col-span-2">
            <p className="text-slate-400 font-medium">Notes</p>
            <p className="text-slate-700 mt-0.5 leading-relaxed">
              {transaction.notes || 'No notes recorded.'}
            </p>
          </div>
        </div>

        {/* Receipt Attachment Section */}
        <div className="border-t border-slate-100 pt-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900">Receipt Attachment</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={printVoucher}>
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </Button>
              {transaction.receipt?.previewUrl && (
                <Button variant="secondary" size="sm" onClick={handleDownloadReceipt}>
                  <Download className="h-3.5 w-3.5" />
                  Download attachment
                </Button>
              )}
            </div>
          </div>

          {!transaction.receipt ? (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-3">
              No receipt file attached to this transaction.
            </p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="flex items-center gap-2.5 text-xs">
                <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="font-semibold text-slate-900">{transaction.receipt.name}</span>
                <span className="text-slate-500">
                  ({formatFileSize(transaction.receipt.size)})
                </span>
                {transaction.receipt.isMockSample && (
                  <Badge variant="neutral">Sample Attachment</Badge>
                )}
              </div>
              {transaction.receipt.previewUrl &&
                transaction.receipt.type?.startsWith('image/') && (
                  <div className="rounded-lg overflow-hidden border border-slate-200 bg-white flex justify-center max-h-60">
                    <img
                      src={transaction.receipt.previewUrl}
                      alt="Uploaded payment receipt"
                      className="max-h-60 w-auto object-contain"
                    />
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Gateway Readiness Notice */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-600">
          <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-slate-800">{gatewayInfo.providerName}</p>
            <p className="mt-0.5">{gatewayInfo.message}</p>
          </div>
        </div>

        {/* Status Transition Actions for Pending Transactions */}
        {transaction.status === 'Pending' && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                updatePaymentStatus(transaction.id, 'Failed');
                onClose();
              }}
            >
              <XCircle className="h-3.5 w-3.5 text-rose-600" />
              Mark Failed
            </Button>
            <Button
              size="sm"
              onClick={() => {
                updatePaymentStatus(transaction.id, 'Completed');
                onClose();
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Completed
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
