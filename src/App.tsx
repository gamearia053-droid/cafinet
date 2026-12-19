import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bot,
  Briefcase,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import brandMarkImg from './assets/images/cafenet_brand_mark_1797677280877.jpg';
import heroDeskImg from './assets/images/hero_cafenet_desk_1797677281426.jpg';
import adminAvatarImg from './assets/images/avatar_admin_1797677281970.jpg';
import { AIAssistantView } from './components/AIAssistantView';
import { BaleBotView } from './components/BaleBotView';
import { CustomerPortalView } from './components/CustomerPortalView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InvoicePrintModal } from './components/InvoicePrintModal';
import { InvoicesView } from './components/InvoicesView';
import { OrdersView } from './components/OrdersView';
import { ServicesView } from './components/ServicesView';
import { SettingsView } from './components/SettingsView';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import {
  DEFAULT_SETTINGS,
  STARTER_SERVICES,
  type BotLogEntry,
  type CustomerRecord,
  type IntegrationStatus,
  type InvoiceRecord,
  type NavSection,
  type OrderRecord,
  type OrderSource,
  type ServiceItem,
  type ShopSettings,
} from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'میز کار', icon: LayoutDashboard },
  { id: 'orders', label: 'سفارش‌ها', icon: ClipboardList },
  { id: 'invoices', label: 'فاکتورها', icon: FileSpreadsheet },
  { id: 'bale', label: 'ربات بله', icon: Bot },
  { id: 'services', label: 'خدمات و تعرفه', icon: Briefcase },
  { id: 'customers', label: 'مشتریان', icon: Users },
  { id: 'ai', label: 'هوش مصنوعی', icon: Sparkles },
  { id: 'settings', label: 'تنظیمات', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [portalMode, setPortalMode] = useState(
    () => typeof window !== 'undefined' && window.location.search.includes('portal=1')
  );
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [botLogs, setBotLogs] = useState<BotLogEntry[]>([]);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [prefillOrder, setPrefillOrder] = useState<{
    customerName?: string;
    baleChatId?: string;
    source?: OrderSource;
    notes?: string;
  } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<InvoiceRecord | null>(null);
  const [sendingInvoiceBale, setSendingInvoiceBale] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);
  const [dbReachable, setDbReachable] = useState<boolean | null>(null);
  const [retryingDb, setRetryingDb] = useState(false);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const notify = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  const checkDb = useCallback(async () => {
    setRetryingDb(true);
    const ok = await testConnection();
    setDbReachable(ok);
    setRetryingDb(false);
    return ok;
  }, []);

  useEffect(() => {
    checkDb();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, [checkDb]);

  useEffect(() => {
    fetch('/api/integrations/status')
      .then((r) => r.json())
      .then((data: IntegrationStatus) => setIntegrations(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_callback') !== '1') return;
    const authority = params.get('Authority') || '';
    const status = params.get('Status') || '';
    const tracking = params.get('tracking') || '';
    if (!authority || !tracking) return;
    if (status !== 'OK') {
      notify(`پرداخت سفارش ${tracking} لغو شد یا ناموفق بود.`, 'err');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    const matchingOrder = orders.find((o) => o.trackingCode === tracking);
    if (!matchingOrder) return;
    fetch('/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authority,
        amountToman: Math.max(1000, Math.round(matchingOrder.finalAmount)),
      }),
    })
      .then((r) => r.json())
      .then(async (data: { verified?: boolean; refId?: string; error?: string }) => {
        if (data.verified) {
          const refId = data.refId || `ZP-${Date.now().toString().slice(-6)}`;
          const nextStatus = matchingOrder.status === 'awaiting_payment' ? 'in_progress' : matchingOrder.status;
          try {
            await updateDoc(doc(db, 'orders', matchingOrder.id), {
              paymentStatus: 'paid',
              status: nextStatus,
              refId,
              updatedAt: serverTimestamp(),
            });
            if (matchingOrder.invoiceId) {
              await updateDoc(doc(db, 'invoices', matchingOrder.invoiceId), {
                paymentStatus: 'paid',
                refId,
                updatedAt: serverTimestamp(),
              });
            }
            await setDoc(
              doc(db, 'publicOrders', matchingOrder.trackingCode),
              {
                trackingCode: matchingOrder.trackingCode,
                serviceTitle: matchingOrder.serviceTitle,
                status: nextStatus,
                paymentStatus: 'paid',
                finalAmount: matchingOrder.finalAmount,
                ...(matchingOrder.invoiceNumber ? { invoiceNumber: matchingOrder.invoiceNumber } : {}),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `orders/${matchingOrder.id}`);
          }
          notify(`پرداخت سفارش ${tracking} با کد مرجع ${refId} تأیید و ثبت شد.`);
        } else {
          notify(data.error || `تراکنش سفارش ${tracking} تأیید نشد.`, 'err');
        }
      })
      .catch(() => notify('خطا در استعلام وضعیت پرداخت از درگاه.', 'err'))
      .finally(() => {
        window.history.replaceState({}, '', window.location.pathname);
      });
  }, [orders, notify]);

  const isAdminUser = Boolean(user && user.emailVerified && user.email === ADMIN_EMAIL);

  // Real-time Firestore subscriptions strictly gated on verified admin auth and network reachability
  useEffect(() => {
    if (!authReady || !user || !isAdminUser || dbReachable !== true) return;

    const unsubServices = onSnapshot(
      query(collection(db, 'services'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setServices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceItem, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'services')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubInvoices = onSnapshot(
      query(collection(db, 'invoices'), orderBy('issuedAt', 'desc'), limit(100)),
      (snap) => setInvoices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubBotLogs = onSnapshot(
      query(collection(db, 'botLogs'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setBotLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BotLogEntry, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'botLogs')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'shop_profile'),
      (snap) => {
        if (snap.exists()) {
          setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<ShopSettings>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/shop_profile')
    );

    return () => {
      unsubServices();
      unsubOrders();
      unsubInvoices();
      unsubCustomers();
      unsubBotLogs();
      unsubSettings();
    };
  }, [authReady, user, isAdminUser, dbReachable]);

  async function handleSeedStarterServices() {
    setSeeding(true);
    try {
      for (const svc of STARTER_SERVICES) {
        await addDoc(collection(db, 'services'), {
          ...svc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      notify('۸ خدمت استاندارد کافی‌نت با موفقیت اضافه شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'services');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSendInvoiceToBale(inv: InvoiceRecord) {
    const linkedOrder = orders.find((o) => o.id === inv.orderId);
    if (!linkedOrder?.baleChatId) {
      notify('شناسه چت بله برای این فاکتور یافت نشد.', 'err');
      return;
    }
    setSendingInvoiceBale(true);
    const text = [
      `${settings.shopName}`,
      `فاکتور شماره: ${inv.invoiceNumber}`,
      `کد پیگیری: ${inv.trackingCode}`,
      `خدمت: ${inv.serviceTitle}`,
      `مبلغ قابل پرداخت: ${new Intl.NumberFormat('fa-IR').format(inv.totalAmount)} تومان`,
      inv.paymentStatus === 'paid' ? 'وضعیت: تسویه شده' : 'وضعیت: در انتظار پرداخت',
      inv.refId ? `شماره مرجع: ${inv.refId}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const resp = await fetch('/api/bale/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: linkedOrder.baleChatId, text }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        notify(data.error || 'ارسال فاکتور در بله ناموفق بود.', 'err');
        return;
      }
      await addDoc(collection(db, 'botLogs'), {
        chatId: linkedOrder.baleChatId,
        senderName: inv.customerName,
        direction: 'out',
        messageType: 'text',
        text: text.slice(0, 2000),
        orderId: inv.orderId,
        createdAt: serverTimestamp(),
      });
      notify('خلاصه فاکتور در پیام‌رسان بله ارسال شد.');
    } catch {
      notify('خطا در ارسال فاکتور به بله.', 'err');
    } finally {
      setSendingInvoiceBale(false);
    }
  }

  async function handleSignIn() {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      notify('ورود با حساب گوگل انجام نشد. لطفاً دوباره تلاش کنید.', 'err');
    }
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  if (portalMode) {
    return (
      <ErrorBoundary>
        <CustomerPortalView
          user={user}
          onBackToAdmin={() => setPortalMode(false)}
          onNotify={notify}
        />
        {toast && (
          <div
            className={`fixed bottom-5 left-5 z-50 px-4 py-3 rounded-lg text-sm font-medium border shadow-sm ${
              toast.tone === 'err'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-slate-900 text-white border-slate-900'
            }`}
          >
            {toast.msg}
          </div>
        )}
      </ErrorBoundary>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center text-sm text-slate-600">
        در حال بارگذاری نرم‌افزار کافی‌نت‌یار...
      </div>
    );
  }

  if (!user || !isAdminUser) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#F4F6F9] grid grid-cols-1 lg:grid-cols-2">
          <div className="flex flex-col justify-center px-8 sm:px-16 py-12 bg-white border-l border-slate-200">
            <div className="max-w-md w-full mx-auto space-y-8">
              <div className="flex items-center gap-3">
                <img
                  src={brandMarkImg}
                  alt="لوگوی کافی‌نت‌یار"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-slate-200"
                />
                <span className="text-xl font-bold text-slate-900">کافی‌نت‌یار</span>
              </div>

              <div className="space-y-3">
                <h1 className="text-3xl font-bold text-slate-900 leading-snug" style={{ textWrap: 'balance' }}>
                  میز کار هوشمند و همیشه آنلاین کافی‌نت
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  مدیریت سفارش‌های ثبت‌نام، اتصال مستقیم به ربات پیام‌رسان بله برای دریافت مدارک، لینک پرداخت بانکی زرین‌پال، صدور خودکار فاکتور رسمی و دستیار هوش مصنوعی در یک محیط یکپارچه قابل نصب روی ویندوز.
                </p>
              </div>

              {user && !isAdminUser && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  حساب <span className="font-mono">{user.email}</span> مجوز مدیریت پنل را ندارد. می‌توانید از پورتال آنلاین مشتریان استفاده کنید یا با حساب مدیر ({ADMIN_EMAIL}) وارد شوید.
                </div>
              )}

              <div className="space-y-3">
                <button
                  onClick={handleSignIn}
                  className="w-full py-3 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
                >
                  ورود به پنل مدیریت با حساب گوگل
                </button>
                <button
                  onClick={() => setPortalMode(true)}
                  className="w-full py-3 px-5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  ورود به پورتال ثبت سفارش و پیگیری مشتریان
                </button>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                <span>اتصال ربات بله</span>
                <span aria-hidden="true">·</span>
                <span>درگاه پرداخت بانکی</span>
                <span aria-hidden="true">·</span>
                <span>فاکتور رسمی خودکار</span>
                <span aria-hidden="true">·</span>
                <span>نصب دسکتاپ ویندوز</span>
              </div>
            </div>
          </div>

          <div className="hidden lg:block relative bg-slate-900 overflow-hidden">
            <img
              src={heroDeskImg}
              alt="میز کار دیجیتال کافی‌نت‌یار"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
            <div className="absolute bottom-10 right-10 left-10 text-white space-y-2">
              <p className="text-lg font-semibold leading-relaxed">
                همه خدمات الکترونیک، مدارک مشتریان و حسابداری دفتر در یک پنجره
              </p>
              <p className="text-sm text-slate-200">
                همگام‌سازی ابری و دسترسی آنی از هر سیستم ویندوزی
              </p>
            </div>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F4F6F9] flex">
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden no-print"
          />
        )}

        {/* Windows-style Vertical Sidebar */}
        <aside
          className={`no-print fixed lg:sticky top-0 right-0 z-40 h-screen w-64 bg-[#0F172A] text-slate-200 flex flex-col transition-transform duration-200 ${
            sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={brandMarkImg}
                alt="کافی‌نت‌یار"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover shrink-0"
              />
              <span className="font-bold text-base text-white truncate">کافی‌نت‌یار</span>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveNav(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-800 space-y-2">
            <button
              onClick={() => setPortalMode(true)}
              className="w-full flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <span>پورتال مشتریان</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-2.5 px-3 py-2">
              <img
                src={adminAvatarImg}
                alt="مدیر دفتر"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-700"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-white truncate">
                  {settings.managerName || user.displayName || 'مدیر دفتر'}
                </div>
                <div className="text-[11px] text-slate-400 truncate font-mono">{user.email}</div>
              </div>
              <button
                onClick={() => signOut(auth)}
                title="خروج"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="no-print sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate whitespace-nowrap">
                {activeNavMeta.label}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {!isInstalled && isInstallable && (
                <button
                  onClick={install}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  نصب روی ویندوز
                </button>
              )}
              <button
                onClick={() => {
                  setActiveNav('orders');
                  setShowNewOrderModal(true);
                }}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                سفارش جدید
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
            {dbReachable === false && (
              <div className="no-print bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                  ارتباط مستقیم مرورگر با پایگاه داده ابری برقرار نشد. لطفاً وضعیت اینترنت یا اتصال VPN/فیلترشکن را بررسی کرده و دوباره تلاش کنید.
                </p>
                <button
                  onClick={() => checkDb()}
                  disabled={retryingDb}
                  className="px-4 py-2 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {retryingDb ? 'در حال بررسی...' : 'تلاش مجدد اتصال'}
                </button>
              </div>
            )}
            {activeNav === 'dashboard' && (
              <DashboardView
                orders={orders}
                invoices={invoices}
                services={services}
                onNavigate={setActiveNav}
                onOpenNewOrder={() => {
                  setActiveNav('orders');
                  setShowNewOrderModal(true);
                }}
                onSelectOrder={(order) => {
                  setSelectedOrder(order);
                  setActiveNav('orders');
                }}
                onSeedStarterServices={handleSeedStarterServices}
                seeding={seeding}
              />
            )}

            {activeNav === 'orders' && (
              <OrdersView
                orders={orders}
                services={services}
                invoices={invoices}
                settings={settings}
                selectedOrder={selectedOrder}
                onSelectOrder={setSelectedOrder}
                showNewModal={showNewOrderModal}
                onSetShowNewModal={setShowNewOrderModal}
                prefillOrder={prefillOrder}
                onClearPrefill={() => setPrefillOrder(null)}
                onOpenInvoicePrint={(inv) => setPrintInvoice(inv)}
                onNotify={notify}
              />
            )}

            {activeNav === 'invoices' && (
              <InvoicesView
                invoices={invoices}
                onPrintInvoice={(inv) => setPrintInvoice(inv)}
                onNotify={notify}
              />
            )}

            {activeNav === 'bale' && (
              <BaleBotView
                botLogs={botLogs}
                integrations={integrations}
                onConvertToOrder={(payload) => {
                  setPrefillOrder(payload);
                  setActiveNav('orders');
                  setShowNewOrderModal(true);
                }}
                onNotify={notify}
              />
            )}

            {activeNav === 'services' && (
              <ServicesView
                services={services}
                onSeedStarterServices={handleSeedStarterServices}
                seeding={seeding}
                onNotify={notify}
              />
            )}

            {activeNav === 'customers' && (
              <CustomersView customers={customers} onNotify={notify} />
            )}

            {activeNav === 'ai' && (
              <AIAssistantView settings={settings} onNotify={notify} />
            )}

            {activeNav === 'settings' && (
              <SettingsView
                settings={settings}
                integrations={integrations}
                onNotify={notify}
              />
            )}
          </main>
        </div>

        {/* Printable A4 Invoice Modal */}
        {printInvoice && (
          <InvoicePrintModal
            invoice={printInvoice}
            settings={settings}
            baleChatId={orders.find((o) => o.id === printInvoice.orderId)?.baleChatId}
            onClose={() => setPrintInvoice(null)}
            onSendToBale={() => handleSendInvoiceToBale(printInvoice)}
            sendingBale={sendingInvoiceBale}
          />
        )}

        {/* Offline Connectivity Toast */}
        {!isOnline && (
          <div className="no-print fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600 text-white text-xs font-medium shadow-md">
            <WifiOff className="w-4 h-4" />
            ارتباط اینترنت قطع است — در حال نمایش داده‌های ذخیره‌شده
          </div>
        )}

        {/* App Notification Toast */}
        {toast && (
          <div
            className={`no-print fixed bottom-5 left-5 z-50 px-4 py-3 rounded-lg text-sm font-medium border shadow-md ${
              toast.tone === 'err'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-slate-900 text-white border-slate-900'
            }`}
          >
            {toast.msg}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
