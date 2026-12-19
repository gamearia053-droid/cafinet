import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, ExternalLink, Plus, Sparkles } from 'lucide-react';
import {
  formatJalaliDate,
  formatNumberFa,
  formatToman,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  QUICK_PORTALS,
  SOURCE_META,
  safeHttpsUrl,
  type InvoiceRecord,
  type NavSection,
  type OrderRecord,
  type ServiceItem,
} from '../types';

interface Props {
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  services: ServiceItem[];
  onNavigate: (section: NavSection) => void;
  onOpenNewOrder: () => void;
  onSelectOrder: (order: OrderRecord) => void;
  onSeedStarterServices: () => Promise<void>;
  seeding: boolean;
}

export function DashboardView({
  orders,
  invoices,
  services,
  onNavigate,
  onOpenNewOrder,
  onSelectOrder,
  onSeedStarterServices,
  seeding,
}: Props) {
  const stats = useMemo(() => {
    const paidInvoices = invoices.filter((i) => i.paymentStatus === 'paid');
    const totalRevenue = paidInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
    const activeOrders = orders.filter(
      (o) => o.status !== 'completed' && o.status !== 'cancelled'
    ).length;
    const baleOrders = orders.filter((o) => o.source === 'bale').length;
    return {
      totalRevenue,
      activeOrders,
      totalInvoices: invoices.length,
      baleOrders,
    };
  }, [orders, invoices]);

  const categoryChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of orders) {
      const cat = o.category || 'سایر';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [orders]);

  const recentOrders = orders.slice(0, 7);

  return (
    <div className="space-y-6">
      {/* Top 4 KPI strip — clean single-elevation flat panels */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">درآمد تسویه‌شده</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatToman(stats.totalRevenue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            از {formatNumberFa(invoices.filter((i) => i.paymentStatus === 'paid').length)} فاکتور پرداخت‌شده
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">سفارش‌های فعال</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumberFa(stats.activeOrders)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            از مجموع {formatNumberFa(orders.length)} سفارش ثبت‌شده
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">فاکتورهای صادرشده</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumberFa(stats.totalInvoices)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            آماده چاپ و ارسال در بله
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">ورودی ربات بله</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumberFa(stats.baleOrders)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            سفارش مستقیم از پیام‌رسان بله
          </div>
        </div>
      </div>

      {/* Onboarding CTA if catalog is empty */}
      {services.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              راه‌اندازی سریع کاتالوگ خدمات کافی‌نت
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              ۸ خدمت پرتکرار (ثنا، وام ازدواج، اظهارنامه مالیاتی، تعویض پلاک، کنکور، املاک، سوءپیشینه و تایپ) را با یک کلیک اضافه کنید.
            </p>
          </div>
          <button
            onClick={onSeedStarterServices}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'در حال افزودن...' : 'افزودن خدمات پیشنهادی'}
          </button>
        </div>
      )}

      {/* Main grid: Recent Orders + Category Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">آخرین سفارش‌ها</h2>
            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={onOpenNewOrder}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                سفارش جدید
              </button>
              <button
                onClick={() => onNavigate('orders')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                مشاهده همه
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-600 mb-4">هنوز سفارشی ثبت نشده است.</p>
              <button
                onClick={onOpenNewOrder}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                ثبت اولین سفارش
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                    <th className="py-2.5 px-4 text-right font-medium">کد پیگیری</th>
                    <th className="py-2.5 px-4 text-right font-medium">مشتری / خدمت</th>
                    <th className="py-2.5 px-4 text-right font-medium">منبع</th>
                    <th className="py-2.5 px-4 text-right font-medium">وضعیت</th>
                    <th className="py-2.5 px-4 text-left font-medium">مبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((order) => {
                    const st = ORDER_STATUS_META[order.status];
                    const pay = PAYMENT_STATUS_META[order.paymentStatus];
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onSelectOrder(order)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          {order.trackingCode}
                        </td>
                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="font-medium text-slate-900 truncate">
                            {order.customerName}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {order.serviceTitle}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {SOURCE_META[order.source]}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className={`font-medium ${st.colorClass}`}>{st.label}</span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span className={pay.colorClass}>{pay.label}</span>
                        </td>
                        <td className="py-3 px-4 text-left text-xs font-medium text-slate-900 whitespace-nowrap tabular-nums">
                          {formatToman(order.finalAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">توزیع سفارش‌ها بر اساس دسته</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              به‌روزرسانی تا {formatJalaliDate(new Date())}
            </p>
          </div>
          {categoryChartData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[220px]">
              پس از ثبت سفارش‌ها، نمودار آماری نمایش داده می‌شود.
            </div>
          ) : (
            <div className="flex-1 min-h-[240px]" dir="ltr">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={categoryChartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [`${formatNumberFa(Number(value))} سفارش`, 'تعداد']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                    }}
                  />
                  <Bar dataKey="count" fill="#0F766E" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Quick Online Portals Launcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">دسترسی سریع به سامانه‌های آنلاین</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              باز کردن مستقیم درگاه‌های پرتکرار کافی‌نت برای انجام سریع‌تر سفارش‌ها
            </p>
          </div>
          <button
            onClick={() => onNavigate('services')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            مدیریت خدمات
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {QUICK_PORTALS.map((portal) => {
            const safeUrl = safeHttpsUrl(portal.url);
            return (
              <a
                key={portal.name}
                href={safeUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-slate-200 hover:border-teal-600/50 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">{portal.name}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{portal.note}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-teal-700 shrink-0" />
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
