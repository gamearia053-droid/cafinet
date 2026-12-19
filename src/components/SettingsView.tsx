import { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, Copy, Download, Monitor, Save, XCircle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { IntegrationStatus, ShopSettings } from '../types';

interface Props {
  settings: ShopSettings;
  integrations: IntegrationStatus | null;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

export function SettingsView({ settings, integrations, onNotify }: Props) {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);
  const { isInstallable, isInstalled, install } = usePWAInstall();

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'shop_profile'), {
        shopName: (form.shopName || 'دفتر خدمات کافی‌نت‌یار').trim().slice(0, 120),
        managerName: (form.managerName || '').trim().slice(0, 120),
        phone: (form.phone || '').trim().slice(0, 30),
        address: (form.address || '').trim().slice(0, 300),
        economicCode: (form.economicCode || '').trim().slice(0, 40),
        postalCode: (form.postalCode || '').trim().slice(0, 20),
        taxPercent: Math.max(0, Math.min(30, Number(form.taxPercent) || 0)),
        autoIssueInvoice: Boolean(form.autoIssueInvoice),
        invoiceFooter: (form.invoiceFooter || '').trim().slice(0, 400),
        baleBotUsername: (form.baleBotUsername || '').trim().slice(0, 80),
        welcomeMessage: (form.welcomeMessage || '').trim().slice(0, 600),
        paymentProvider: form.paymentProvider || 'zarinpal',
        cardNumber: (form.cardNumber || '').trim().slice(0, 30),
        cardHolder: (form.cardHolder || '').trim().slice(0, 100),
        aiSystemTone: (form.aiSystemTone || '').trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      onNotify('تنظیمات دفتر و فاکتور با موفقیت ذخیره شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/shop_profile');
    } finally {
      setSaving(false);
    }
  }

  function copyValue(val: string, label: string) {
    navigator.clipboard.writeText(val);
    onNotify(`${label} کپی شد.`);
  }

  const secretItems = [
    {
      name: 'هوش مصنوعی',
      envVar: 'GEMINI_API_KEY',
      ok: Boolean(integrations?.geminiConfigured),
      desc: 'دستیار نگارش اداری، پاسخ خودکار و تحلیل مدارک',
    },
    {
      name: 'ربات پیام‌رسان بله',
      envVar: 'BALE_BOT_TOKEN',
      ok: Boolean(integrations?.baleConfigured),
      desc: 'دریافت مدارک، پیام‌ها و ارسال لینک پرداخت در بله',
    },
    {
      name: 'امضای امن وب‌هوک بله',
      envVar: 'BALE_WEBHOOK_SECRET',
      ok: Boolean(integrations?.webhookSecretConfigured),
      desc: 'اعتبارسنجی درخواست‌های ورودی وب‌هوک بله (اختیاری)',
    },
    {
      name: 'درگاه بانکی زرین‌پال',
      envVar: 'ZARINPAL_MERCHANT_ID',
      ok: Boolean(integrations?.zarinpalConfigured),
      desc: integrations?.zarinpalSandbox
        ? 'ساخت لینک پرداخت و تأیید تراکنش (حالت تست / سندباکس)'
        : 'ساخت لینک پرداخت و تأیید تراکنش (حالت عملیاتی)',
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Windows Desktop Install Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">نصب به صورت نرم‌افزار دسکتاپ ویندوز</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              این برنامه به عنوان نرم‌افزار همیشه آنلاین (PWA) روی ویندوز، منوی استارت و تسک‌بار نصب می‌شود و در یک پنجره مستقل بدون نوار مرورگر اجرا می‌گردد.
            </p>
          </div>
        </div>
        {isInstalled ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-4 h-4" />
            نصب شده روی دستگاه
          </div>
        ) : isInstallable ? (
          <button
            onClick={install}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            نصب روی ویندوز
          </button>
        ) : (
          <div className="text-xs text-slate-500 max-w-[240px] sm:text-left">
            در مرورگر Chrome یا Edge از منوی آدرس گزینه <strong>Install App</strong> را انتخاب کنید.
          </div>
        )}
      </section>

      {/* Integration Status (No API key input UI — read-only status) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">وضعیت اتصال سرویس‌های سرور</h2>
          <p className="text-xs text-slate-500 mt-1">
            کلیدهای محرمانه در بخش <strong>Settings &gt; Secrets</strong> تنظیم می‌شوند و به صورت امن روی سرور نگهداری می‌گردند.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {secretItems.map((item) => (
            <div key={item.envVar} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  {item.name}
                  <span className="text-slate-300 mx-2">·</span>
                  <span className="font-mono text-xs text-slate-500">{item.envVar}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0">
                {item.ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-emerald-700">تنظیم‌شده</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-amber-500" />
                    <span className="text-amber-700">تنظیم‌نشده</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {integrations && (
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="min-w-0">
                <div className="text-slate-500">آدرس وب‌هوک بله</div>
                <div className="font-mono text-slate-800 truncate mt-0.5" dir="ltr">
                  {integrations.webhookUrl}
                </div>
              </div>
              <button
                onClick={() => copyValue(integrations.webhookUrl, 'آدرس وب‌هوک')}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="min-w-0">
                <div className="text-slate-500">آدرس بازگشت درگاه بانکی</div>
                <div className="font-mono text-slate-800 truncate mt-0.5" dir="ltr">
                  {integrations.callbackUrl}
                </div>
              </div>
              <button
                onClick={() => copyValue(integrations.callbackUrl, 'آدرس بازگشت درگاه')}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Shop & Invoicing Profile Form */}
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">مشخصات دفتر و صدور خودکار فاکتور</h2>
          <p className="text-xs text-slate-500 mt-1">
            این اطلاعات روی تمام فاکتورهای رسمی چاپی و پیام‌های ارسالی درج می‌شود.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">نام دفتر / کافی‌نت</label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">نام مدیر</label>
            <input
              value={form.managerName || ''}
              onChange={(e) => setForm({ ...form, managerName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">تلفن تماس دفتر</label>
            <input
              dir="ltr"
              value={form.phone || ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">کد پستی</label>
            <input
              dir="ltr"
              value={form.postalCode || ''}
              onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">کد اقتصادی / شناسه صنفی</label>
            <input
              dir="ltr"
              value={form.economicCode || ''}
              onChange={(e) => setForm({ ...form, economicCode: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">درصد مالیات بر ارزش افزوده (٪)</label>
            <input
              type="number"
              min={0}
              max={30}
              value={form.taxPercent}
              onChange={(e) => setForm({ ...form, taxPercent: Number(e.target.value) })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">نشانی کامل دفتر</label>
          <input
            value={form.address || ''}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">روش پرداخت پیش‌فرض</label>
            <select
              value={form.paymentProvider}
              onChange={(e) =>
                setForm({
                  ...form,
                  paymentProvider: e.target.value as ShopSettings['paymentProvider'],
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-teal-600"
            >
              <option value="zarinpal">درگاه بانکی زرین‌پال</option>
              <option value="bale_pay">پرداخت بله</option>
              <option value="card_to_card">کارت به کارت</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">آیدی ربات بله (نمایشی)</label>
            <input
              dir="ltr"
              placeholder="my_cafenet_bot"
              value={form.baleBotUsername || ''}
              onChange={(e) => setForm({ ...form, baleBotUsername: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">شماره کارت جهت تسویه جایگزین</label>
            <input
              dir="ltr"
              value={form.cardNumber || ''}
              onChange={(e) => setForm({ ...form, cardNumber: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">نام صاحب کارت</label>
            <input
              value={form.cardHolder || ''}
              onChange={(e) => setForm({ ...form, cardHolder: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">پاورقی فاکتور رسمی</label>
          <textarea
            rows={2}
            value={form.invoiceFooter || ''}
            onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">لحن دستیار هوش مصنوعی</label>
          <input
            value={form.aiSystemTone || ''}
            onChange={(e) => setForm({ ...form, aiSystemTone: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.autoIssueInvoice}
            onChange={(e) => setForm({ ...form, autoIssueInvoice: e.target.checked })}
            className="w-4 h-4 accent-teal-700"
          />
          فعال‌سازی صدور خودکار فاکتور به محض ثبت هر سفارش جدید
        </label>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </div>
      </form>
    </div>
  );
}
