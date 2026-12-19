import { Printer, Send, X, CheckCircle2 } from 'lucide-react';
import {
  formatJalaliDate,
  formatNumberFa,
  formatToman,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
  type InvoiceRecord,
  type ShopSettings,
} from '../types';

interface Props {
  invoice: InvoiceRecord;
  settings: ShopSettings;
  baleChatId?: string;
  onClose: () => void;
  onSendToBale?: () => Promise<void>;
  sendingBale?: boolean;
}

export function InvoicePrintModal({
  invoice,
  settings,
  baleChatId,
  onClose,
  onSendToBale,
  sendingBale,
}: Props) {
  const statusMeta = PAYMENT_STATUS_META[invoice.paymentStatus];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto no-print-bg">
      <div className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 overflow-hidden my-auto">
        <div className="no-print flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              فاکتور رسمی خدمت
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {invoice.invoiceNumber} · کد پیگیری {invoice.trackingCode}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {baleChatId && onSendToBale && (
              <button
                onClick={onSendToBale}
                disabled={sendingBale}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingBale ? 'در حال ارسال...' : 'ارسال در بله'}
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              چاپ / ذخیره PDF
            </button>
            <button
              onClick={onClose}
              aria-label="بستن"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="print-surface p-8 bg-white text-slate-900">
          {/* Header */}
          <div className="flex items-start justify-between gap-6 pb-6 border-b border-slate-200">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{settings.shopName}</h1>
              <div className="mt-2 space-y-1 text-xs text-slate-600">
                {settings.address && <p>{settings.address}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  {settings.phone && <span>تلفن: {settings.phone}</span>}
                  {settings.postalCode && <span>کد پستی: {settings.postalCode}</span>}
                  {settings.economicCode && <span>کد اقتصادی: {settings.economicCode}</span>}
                </div>
              </div>
            </div>
            <div className="text-left shrink-0 space-y-1 text-xs">
              <div className="text-slate-500">شماره فاکتور</div>
              <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {invoice.invoiceNumber}
              </div>
              <div className="text-slate-500 pt-1">تاریخ صدور</div>
              <div className="font-medium text-slate-800 tabular-nums">
                {formatJalaliDate(invoice.issuedAt, true)}
              </div>
            </div>
          </div>

          {/* Buyer & Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b border-slate-200 text-sm">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500">مشخصات خریدار</div>
              <div className="font-semibold text-slate-900">{invoice.customerName}</div>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                {invoice.customerPhone && <span>همراه: {invoice.customerPhone}</span>}
                {invoice.nationalCode && <span>کد ملی: {invoice.nationalCode}</span>}
              </div>
            </div>
            <div className="space-y-1.5 sm:text-left">
              <div className="text-xs font-medium text-slate-500">اطلاعات پیگیری و پرداخت</div>
              <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {invoice.trackingCode}
              </div>
              <div className="text-xs flex sm:justify-end items-center gap-2">
                <span className={statusMeta.colorClass + ' font-medium'}>
                  {invoice.paymentStatus === 'paid' && (
                    <CheckCircle2 className="w-3.5 h-3.5 inline ml-1 -mt-0.5" />
                  )}
                  {statusMeta.label}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600">
                  {PAYMENT_METHOD_META[invoice.paymentMethod]}
                </span>
              </div>
              {invoice.refId && (
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  شماره مرجع: {invoice.refId}
                </div>
              )}
            </div>
          </div>

          {/* Items Table */}
          <div className="py-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-300 text-xs text-slate-600">
                  <th className="py-2.5 text-right font-medium w-12">ردیف</th>
                  <th className="py-2.5 text-right font-medium">شرح خدمت</th>
                  <th className="py-2.5 text-center font-medium w-20">تعداد</th>
                  <th className="py-2.5 text-left font-medium w-36">مبلغ واحد</th>
                  <th className="py-2.5 text-left font-medium w-36">جمع کل</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100">
                  <td className="py-4 text-right text-slate-600 tabular-nums">۱</td>
                  <td className="py-4 text-right font-medium text-slate-900">
                    {invoice.serviceTitle}
                  </td>
                  <td className="py-4 text-center text-slate-600 tabular-nums">
                    {formatNumberFa(1)}
                  </td>
                  <td className="py-4 text-left text-slate-700 tabular-nums">
                    {formatToman(invoice.unitPrice)}
                  </td>
                  <td className="py-4 text-left font-medium text-slate-900 tabular-nums">
                    {formatToman(invoice.unitPrice)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Totals */}
            <div className="mt-6 flex justify-end">
              <div className="w-full max-w-xs space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>جمع جزء</span>
                  <span className="tabular-nums">{formatToman(invoice.unitPrice)}</span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>تخفیف</span>
                    <span className="tabular-nums">- {formatToman(invoice.discount)}</span>
                  </div>
                )}
                {invoice.taxPercent > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>مالیات ({formatNumberFa(invoice.taxPercent)}٪)</span>
                    <span className="tabular-nums">{formatToman(invoice.taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-3 border-t border-slate-300 text-base font-bold text-slate-900">
                  <span>مبلغ قابل پرداخت</span>
                  <span className="tabular-nums">{formatToman(invoice.totalAmount)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-6 border-t border-slate-200 flex items-end justify-between gap-6">
            <div className="text-xs text-slate-500 max-w-md leading-relaxed">
              {settings.invoiceFooter || 'با تشکر از اعتماد شما.'}
              {settings.workingHours && (
                <div className="mt-1.5 text-slate-600">ساعات کاری: {settings.workingHours}</div>
              )}
              {(settings.cardNumber || settings.shebaNumber) && invoice.paymentStatus !== 'paid' && (
                <div className="mt-2 space-y-1 text-slate-700 tabular-nums">
                  {settings.cardNumber && (
                    <div>
                      شماره کارت جهت تسویه: <span className="font-mono">{settings.cardNumber}</span>
                      {settings.cardHolder ? ` (${settings.cardHolder})` : ''}
                    </div>
                  )}
                  {settings.shebaNumber && (
                    <div>
                      شماره شبا: <span className="font-mono">{settings.shebaNumber}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="text-center shrink-0 min-w-[140px]">
              <div className="h-12 border-b border-dashed border-slate-300 mb-1.5" />
              <div className="text-xs text-slate-500">مهر و امضای {settings.managerName || 'مدیریت'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
