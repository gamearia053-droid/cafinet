import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Printer } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatJalaliDate,
  formatToman,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
  type InvoiceRecord,
  type PaymentStatus,
} from '../types';

interface Props {
  invoices: InvoiceRecord[];
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

export function InvoicesView({ invoices, onPrintInvoice, onNotify }: Props) {
  const [filter, setFilter] = useState<'all' | PaymentStatus>('all');
  const [search, setSearch] = useState('');

  const filtered = invoices.filter((inv) => {
    const matchesStatus = filter === 'all' || inv.paymentStatus === filter;
    const q = search.trim().toLowerCase();
    const matchesText =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.trackingCode.toLowerCase().includes(q) ||
      inv.customerName.toLowerCase().includes(q) ||
      inv.serviceTitle.toLowerCase().includes(q);
    return matchesStatus && matchesText;
  });

  async function markPaid(inv: InvoiceRecord) {
    try {
      const refId = inv.refId || `SET-${Date.now().toString().slice(-6)}`;
      await updateDoc(doc(db, 'invoices', inv.id), {
        paymentStatus: 'paid',
        refId,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'orders', inv.orderId), {
        paymentStatus: 'paid',
        refId,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      onNotify(`فاکتور ${inv.invoiceNumber} تسویه شد.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${inv.id}`);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="جستجو شماره فاکتور، کد پیگیری یا نام مشتری..."
          className="w-full sm:w-80 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
        />
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', 'paid', 'unpaid', 'pending'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                filter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? 'همه' : PAYMENT_STATUS_META[st].label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-600">
            {invoices.length === 0
              ? 'هنوز فاکتوری صادر نشده است. با ثبت سفارش یا زدن دکمه «صدور فاکتور» در پرونده سفارش، فاکتور خودکار ایجاد می‌شود.'
              : 'فاکتوری با این فیلتر یافت نشد.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                  <th className="py-3 px-4 text-right font-medium">شماره فاکتور</th>
                  <th className="py-3 px-4 text-right font-medium">کد پیگیری</th>
                  <th className="py-3 px-4 text-right font-medium">مشتری / خدمت</th>
                  <th className="py-3 px-4 text-right font-medium">روش پرداخت</th>
                  <th className="py-3 px-4 text-right font-medium">تاریخ صدور</th>
                  <th className="py-3 px-4 text-right font-medium">وضعیت</th>
                  <th className="py-3 px-4 text-left font-medium">مبلغ کل</th>
                  <th className="py-3 px-4 text-left font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const payMeta = PAYMENT_STATUS_META[inv.paymentStatus];
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {inv.trackingCode}
                      </td>
                      <td className="py-3.5 px-4 max-w-[230px]">
                        <div className="font-medium text-slate-900 truncate">{inv.customerName}</div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">{inv.serviceTitle}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {PAYMENT_METHOD_META[inv.paymentMethod]}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatJalaliDate(inv.issuedAt)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${payMeta.colorClass}`}>
                        {payMeta.label}
                      </td>
                      <td className="py-3.5 px-4 text-left text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatToman(inv.totalAmount)}
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {inv.paymentStatus !== 'paid' && (
                            <button
                              onClick={() => markPaid(inv)}
                              title="ثبت تسویه"
                              className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => onPrintInvoice(inv)}
                            title="مشاهده و چاپ فاکتور"
                            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
