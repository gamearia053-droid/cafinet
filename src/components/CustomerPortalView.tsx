import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { signInWithPopup, type User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Search, Upload } from 'lucide-react';
import { auth, db, googleProvider } from '../firebase';
import {
  formatToman,
  generateTrackingCode,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
  type ServiceItem,
} from '../types';

interface Props {
  user: User | null;
  onBackToAdmin: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

interface PublicStatus {
  trackingCode: string;
  serviceTitle: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  finalAmount: number;
  invoiceNumber?: string;
}

export function CustomerPortalView({ user, onBackToAdmin, onNotify }: Props) {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [nationalCode, setNationalCode] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<PublicStatus | null>(null);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'services'), where('active', '==', true), limit(40));
    getDocs(q)
      .then((snap) => {
        setServices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceItem, 'id'>) })));
      })
      .catch(() => {});
  }, []);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const code = lookupCode.trim().toUpperCase();
    setLookupError('');
    setLookupResult(null);
    if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
      setLookupError('فرمت کد پیگیری صحیح نیست (مثال: CY-AB12CD).');
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'publicOrders', code));
      if (!snap.exists()) {
        setLookupError('سفارشی با این کد پیگیری یافت نشد.');
        return;
      }
      setLookupResult(snap.data() as PublicStatus);
    } catch {
      setLookupError('خطا در استعلام وضعیت سفارش.');
    }
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedService) return;
    if (!user) {
      try {
        await signInWithPopup(auth, googleProvider);
      } catch {
        onNotify('برای ثبت سفارش و ارسال مدرک ابتدا وارد حساب کاربری شوید.', 'err');
      }
      return;
    }
    if (customerName.trim().length < 2 || customerPhone.trim().length < 7) {
      onNotify('نام کامل و شماره همراه معتبر وارد کنید.', 'err');
      return;
    }

    setSubmitting(true);
    try {
      const trackingCode = generateTrackingCode();
      await setDoc(doc(db, 'orders', trackingCode), {
        trackingCode,
        customerName: customerName.trim().slice(0, 120),
        customerPhone: customerPhone.trim().slice(0, 20),
        nationalCode: nationalCode.trim().slice(0, 10),
        serviceId: selectedService.id,
        serviceTitle: selectedService.title,
        category: selectedService.category,
        source: 'portal',
        status: 'pending',
        paymentStatus: 'unpaid',
        amount: selectedService.price,
        discount: 0,
        finalAmount: selectedService.price,
        notes: notes.trim().slice(0, 1000),
        requiredDocs: (selectedService.requiredDocs || []).slice(0, 10),
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'publicOrders', trackingCode), {
        trackingCode,
        serviceTitle: selectedService.title,
        status: 'pending',
        paymentStatus: 'unpaid',
        finalAmount: selectedService.price,
        updatedAt: serverTimestamp(),
      });

      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        const up = await fetch('/api/uploads', { method: 'POST', body: fd });
        const data = (await up.json()) as {
          fileName?: string;
          mimeType?: string;
          sizeBytes?: number;
          downloadUrl?: string;
        };
        if (up.ok && data.downloadUrl) {
          await addDoc(collection(db, `orders/${trackingCode}/documents`), {
            fileName: data.fileName || file.name,
            mimeType: data.mimeType || file.type,
            sizeBytes: data.sizeBytes || file.size,
            downloadUrl: data.downloadUrl,
            docType: 'مدرک مشتری',
            uploadedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      setCreatedCode(trackingCode);
      setFile(null);
      setNotes('');
      onNotify(`سفارش شما با کد پیگیری ${trackingCode} ثبت شد.`);
    } catch {
      onNotify('ثبت سفارش با خطا مواجه شد. لطفاً مجدداً تلاش کنید.', 'err');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="font-bold text-lg text-slate-900 whitespace-nowrap">پورتال آنلاین کافی‌نت‌یار</div>
          <button
            onClick={onBackToAdmin}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به پنل مدیریت
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Tracking Lookup */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">پیگیری سریع وضعیت سفارش</h2>
          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2 max-w-lg">
            <input
              dir="ltr"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="CY-XXXXXX"
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              استعلام
            </button>
          </form>
          {lookupError && <p className="mt-3 text-xs text-rose-600">{lookupError}</p>}
          {lookupResult && (
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="font-mono font-semibold text-slate-900">{lookupResult.trackingCode}</span>
              <span className="text-slate-700">{lookupResult.serviceTitle}</span>
              <span className={`font-medium ${ORDER_STATUS_META[lookupResult.status].colorClass}`}>
                {ORDER_STATUS_META[lookupResult.status].label}
              </span>
              <span className={`font-medium ${PAYMENT_STATUS_META[lookupResult.paymentStatus].colorClass}`}>
                {PAYMENT_STATUS_META[lookupResult.paymentStatus].label}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatToman(lookupResult.finalAmount)}
              </span>
            </div>
          )}
        </section>

        {createdCode && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-emerald-900">سفارش شما با موفقیت ثبت شد</div>
              <p className="text-xs text-emerald-800 mt-0.5">
                کد پیگیری شما: <span className="font-mono font-bold">{createdCode}</span>
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">انتخاب خدمت آنلاین</h2>
            {services.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                هنوز خدمتی در پورتال فعال نشده است.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {services.map((s) => {
                  const active = selectedService?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => setSelectedService(s)}
                      className={`text-right p-5 rounded-xl border transition-colors bg-white ${
                        active ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs text-slate-500">{s.category}</div>
                      <div className="text-sm font-semibold text-slate-900 mt-1">{s.title}</div>
                      {s.description && (
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">{s.description}</p>
                      )}
                      <div className="mt-3 text-sm font-bold text-teal-700 tabular-nums">
                        {formatToman(s.price)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 h-fit">
            <h2 className="text-base font-semibold text-slate-900 mb-4">ثبت درخواست و بارگذاری مدرک</h2>
            {!selectedService ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                لطفاً ابتدا یکی از خدمات را از فهرست سمت راست انتخاب کنید تا مدارک مورد نیاز و فرم ثبت سفارش نمایش داده شود.
              </p>
            ) : (
              <form onSubmit={handleSubmitOrder} className="space-y-4">
                <div className="pb-3 border-b border-slate-100">
                  <div className="text-sm font-semibold text-slate-900">{selectedService.title}</div>
                  <div className="text-xs font-bold text-teal-700 mt-1 tabular-nums">
                    {formatToman(selectedService.price)}
                  </div>
                </div>
                {(selectedService.requiredDocs || []).length > 0 && (
                  <div className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">مدارک لازم: </span>
                    {selectedService.requiredDocs!.join('، ')}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">نام و نام خانوادگی</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">شماره همراه</label>
                  <input
                    required
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">کد ملی (اختیاری)</label>
                  <input
                    dir="ltr"
                    maxLength={10}
                    value={nationalCode}
                    onChange={(e) => setNationalCode(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">توضیحات</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <label className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-dashed border-slate-300 text-xs text-slate-700 hover:border-teal-600 cursor-pointer">
                  <Upload className="w-4 h-4 text-slate-400" />
                  <span className="truncate">{file ? file.name : 'بارگذاری تصویر مدرک یا PDF'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
                >
                  {!user ? 'ورود با گوگل و ثبت سفارش' : submitting ? 'در حال ثبت...' : 'ارسال درخواست'}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
