import { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  GitBranch,
  Monitor,
  RefreshCw,
  Save,
  XCircle,
} from 'lucide-react';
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
  const [desktopVersion, setDesktopVersion] = useState<string>('');
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const desktopApi =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            cafenetDesktop?: {
              isDesktopApp?: boolean;
              getDesktopVersion?: () => Promise<string>;
              checkForUpdates?: () => Promise<void>;
            };
          }
        ).cafenetDesktop
      : undefined;

  useEffect(() => {
    if (desktopApi?.isDesktopApp && desktopApi.getDesktopVersion) {
      desktopApi
        .getDesktopVersion()
        .then((v) => setDesktopVersion(v || ''))
        .catch(() => {});
    }
  }, [desktopApi]);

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
        workingHours: (form.workingHours || '').trim().slice(0, 120),
        invoicePrefix: (form.invoicePrefix || 'INV').trim().slice(0, 12),
        taxPercent: Math.max(0, Math.min(30, Number(form.taxPercent) || 0)),
        autoIssueInvoice: Boolean(form.autoIssueInvoice),
        invoiceFooter: (form.invoiceFooter || '').trim().slice(0, 400),
        baleBotUsername: (form.baleBotUsername || '').trim().slice(0, 80),
        welcomeMessage: (form.welcomeMessage || '').trim().slice(0, 600),
        autoReplyMessage: (form.autoReplyMessage || '').trim().slice(0, 600),
        paymentProvider: form.paymentProvider || 'zarinpal',
        cardNumber: (form.cardNumber || '').trim().slice(0, 30),
        cardHolder: (form.cardHolder || '').trim().slice(0, 100),
        shebaNumber: (form.shebaNumber || '').trim().slice(0, 32),
        aiSystemTone: (form.aiSystemTone || '').trim().slice(0, 400),
        windowsAppName: (form.windowsAppName || 'کافی‌نت‌یار').trim().slice(0, 80),
        windowsAppUrl: (form.windowsAppUrl || '').trim().slice(0, 300),
        windowsMinimizeToTray: Boolean(form.windowsMinimizeToTray ?? true),
        windowsAutoLaunch: Boolean(form.windowsAutoLaunch ?? false),
        updatedAt: serverTimestamp(),
      });
      onNotify('تمام اطلاعات و تنظیمات سیستم با موفقیت ذخیره شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/shop_profile');
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadWindowsConfig() {
    const fallbackUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const configObj = {
      appName: (form.windowsAppName || form.shopName || 'کافی‌نت‌یار').trim(),
      serverUrl: (form.windowsAppUrl || fallbackUrl).trim(),
      minimizeToTray: Boolean(form.windowsMinimizeToTray ?? true),
      autoLaunch: Boolean(form.windowsAutoLaunch ?? false),
    };
    const blob = new Blob([JSON.stringify(configObj, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'windows-config.json';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('فایل windows-config.json برای نسخه ویندوز دانلود شد.');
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
      {/* In-app Windows Auto-Update Card (shown inside Electron Desktop App) */}
      {desktopApi?.isDesktopApp && (
        <section className="bg-white border border-teal-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                بروزرسانی خودکار نسخه ویندوز
                {desktopVersion && (
                  <span className="mr-2 text-xs font-mono font-normal text-slate-500">
                    (v{desktopVersion})
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                هر نسخه جدیدی که در گیت‌هاب منتشر شود، مستقیم از همین‌جا بدون نیاز به دانلود دستی دریافت و نصب می‌شود.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => desktopApi.checkForUpdates?.()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
            بررسی و بروزرسانی
          </button>
        </section>
      )}

      {/* GitHub Windows .exe Export Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <GitBranch className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                ساخت فایل نصبی ویندوز (.exe) از طریق GitHub
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                فایل‌های Electron و گردش کار خودکار GitHub Actions به پروژه اضافه شده‌اند تا بدون نیاز به نصب ابزار اضافی، خروجی نصبی (<span className="font-mono">Setup.exe</span>) و قابل‌حمل (<span className="font-mono">Portable.exe</span>) بسازید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadWindowsConfig}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <FileJson className="w-4 h-4" />
            دانلود windows-config.json
          </button>
        </div>

        <ol className="text-xs text-slate-700 space-y-2 list-decimal pr-5 leading-relaxed pt-2 border-t border-slate-100">
          <li>از دکمه <strong>GitHub</strong> پروژه را به مخزن (Repository) خودتان منتقل کنید.</li>
          <li>
            در گیت‌هاب وارد تب <strong>Actions</strong> شوید، گزینه{' '}
            <span className="font-mono font-medium">Build Windows Desktop (.exe)</span> را بزنید و روی{' '}
            <strong>Run workflow</strong> کلیک کنید.
          </li>
          <li>
            پس از پایان ساخت (۲ تا ۴ دقیقه)، از بخش <strong>Artifacts</strong> فایل{' '}
            <span className="font-mono font-medium">CafenetYar-Windows-exe</span> را دانلود کنید.
          </li>
          <li>
            در نرم‌افزار ویندوز، از منوی <strong>فایل ← بارگذاری فایل تنظیمات</strong> فایل{' '}
            <span className="font-mono">windows-config.json</span> دانلودشده را انتخاب کنید.
          </li>
        </ol>
      </section>

      {/* Instant PWA Desktop Install Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">نصب سریع وب‌اپلیکیشن روی ویندوز</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              علاوه بر خروجی <span className="font-mono">.exe</span> گیت‌هاب، می‌توانید همین نسخه آنلاین را مستقیم از مرورگر روی منوی استارت و تسک‌بار ویندوز نصب کنید.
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
            نصب سریع
          </button>
        ) : (
          <div className="text-xs text-slate-500 max-w-[240px] sm:text-left">
            در مرورگر Chrome یا Edge از نوار آدرس گزینه <strong>Install App</strong> را انتخاب کنید.
          </div>
        )}
      </section>

      {/* Complete In-App Settings Form */}
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* 1. Shop & Invoice Info */}
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">۱. اطلاعات کامل دفتر و فاکتور رسمی</h2>
            <p className="text-xs text-slate-500 mt-1">
              این مشخصات در تمام فاکتورهای چاپی، پیام‌های بله و پورتال مشتریان استفاده می‌شود.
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
              <label className="block text-xs font-medium text-slate-700 mb-1">ساعات کاری دفتر</label>
              <input
                value={form.workingHours || ''}
                onChange={(e) => setForm({ ...form, workingHours: e.target.value })}
                placeholder="شنبه تا پنج‌شنبه ۹ صبح تا ۱۹"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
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
              <label className="block text-xs font-medium text-slate-700 mb-1">پیشوند شماره فاکتور</label>
              <input
                dir="ltr"
                maxLength={12}
                value={form.invoicePrefix || 'INV'}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">پاورقی فاکتور رسمی</label>
            <textarea
              rows={2}
              value={form.invoiceFooter || ''}
              onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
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
        </div>

        {/* 2. Bale Bot & Payment Preferences */}
        <div className="space-y-4 pt-6 border-t border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">۲. اطلاعات ربات بله، پرداخت بانکی و هوش مصنوعی</h2>
            <p className="text-xs text-slate-500 mt-1">
              پیام‌های پیش‌فرض مشتری و اطلاعات بانکی قابل نمایش در فاکتورها را اینجا وارد کنید.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">آیدی ربات بله</label>
              <input
                dir="ltr"
                placeholder="my_cafenet_bot"
                value={form.baleBotUsername || ''}
                onChange={(e) => setForm({ ...form, baleBotUsername: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
              />
            </div>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">شماره کارت جهت تسویه</label>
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">شماره شبا (اختیاری)</label>
              <input
                dir="ltr"
                placeholder="IR..."
                maxLength={32}
                value={form.shebaNumber || ''}
                onChange={(e) => setForm({ ...form, shebaNumber: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">پیام خوشامدگویی ربات بله</label>
            <textarea
              rows={2}
              value={form.welcomeMessage || ''}
              onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">متن پاسخ خودکار ثبت درخواست</label>
            <textarea
              rows={2}
              value={form.autoReplyMessage || ''}
              onChange={(e) => setForm({ ...form, autoReplyMessage: e.target.value })}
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
        </div>

        {/* 3. Windows Executable Settings */}
        <div className="space-y-4 pt-6 border-t border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">۳. تنظیمات نرم‌افزار ویندوز (.exe)</h2>
            <p className="text-xs text-slate-500 mt-1">
              مشخصات پنجره و رفتار برنامه پس از اجرا روی ویندوز را تنظیم کنید و فایل <span className="font-mono">windows-config.json</span> را دانلود نمایید.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">نام نمایشی پنجره ویندوز</label>
              <input
                value={form.windowsAppName || 'کافی‌نت‌یار'}
                onChange={(e) => setForm({ ...form, windowsAppName: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">آدرس سرور آنلاین (برای نسخه .exe)</label>
              <input
                dir="ltr"
                type="url"
                placeholder="https://..."
                value={form.windowsAppUrl || ''}
                onChange={(e) => setForm({ ...form, windowsAppUrl: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.windowsMinimizeToTray ?? true)}
                onChange={(e) => setForm({ ...form, windowsMinimizeToTray: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              همیشه آنلاین در پس‌زمینه (با بستن پنجره در سینی سیستم کنار ساعت ویندوز باقی بماند)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.windowsAutoLaunch ?? false)}
                onChange={(e) => setForm({ ...form, windowsAutoLaunch: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              اجرای خودکار نرم‌افزار همزمان با روشن شدن ویندوز
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={handleDownloadWindowsConfig}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
          >
            <FileJson className="w-4 h-4" />
            دانلود تنظیمات ویندوز
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'در حال ذخیره...' : 'ذخیره تمام تنظیمات'}
          </button>
        </div>
      </form>

      {/* Integration Status Checklist (Read-only — secrets live on server) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">وضعیت کلیدهای محرمانه سرور</h2>
          <p className="text-xs text-slate-500 mt-1">
            برای امنیت حساب و درگاه شما، کلیدهای محرمانه فقط در بخش <strong>Settings &gt; Secrets</strong> سرور وارد می‌شوند و درون کد یا مرورگر ذخیره نمی‌گردند.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {secretItems.map((item) => (
            <div key={item.envVar} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  {item.name}
                  <span className="text-slate-300 mx-2">·</span>
                  <button
                    type="button"
                    onClick={() => copyValue(item.envVar, 'نام متغیر')}
                    className="font-mono text-xs text-slate-600 hover:text-teal-700 underline decoration-dotted"
                  >
                    {item.envVar}
                  </button>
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
                type="button"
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
                type="button"
                onClick={() => copyValue(integrations.callbackUrl, 'آدرس بازگشت درگاه')}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
