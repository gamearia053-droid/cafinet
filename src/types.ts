import type { Timestamp } from 'firebase/firestore';

export type OrderStatus =
  | 'pending'
  | 'awaiting_docs'
  | 'awaiting_payment'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed';
export type OrderSource = 'bale' | 'portal' | 'desk';
export type PaymentMethod = 'gateway' | 'card_to_card' | 'cash' | 'bale_pay';
export type ServiceCategory =
  | 'ثبت‌نام'
  | 'مالیات و بیمه'
  | 'قضایی و اداری'
  | 'دانشجویی و کنکور'
  | 'خودرو و مسکن'
  | 'تایپ و طراحی';

export interface ServiceItem {
  id: string;
  title: string;
  category: ServiceCategory;
  description?: string;
  price: number;
  estimatedMinutes?: number;
  requiredDocs?: string[];
  portalUrl?: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  fullName: string;
  phone: string;
  nationalCode?: string;
  baleChatId?: string;
  baleUsername?: string;
  notes?: string;
  totalOrders: number;
  totalSpent: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderRecord {
  id: string;
  trackingCode: string;
  customerName: string;
  customerPhone: string;
  nationalCode?: string;
  serviceId: string;
  serviceTitle: string;
  category?: string;
  source: OrderSource;
  baleChatId?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  amount: number;
  discount: number;
  finalAmount: number;
  authority?: string;
  refId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  notes?: string;
  adminNotes?: string;
  requiredDocs?: string[];
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  docType?: string;
  uploadedBy: string;
  aiSummary?: string;
  createdAt?: Timestamp;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  orderId: string;
  trackingCode: string;
  customerName: string;
  customerPhone?: string;
  nationalCode?: string;
  serviceTitle: string;
  unitPrice: number;
  discount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  refId?: string;
  ownerId: string;
  issuedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BotLogEntry {
  id: string;
  chatId: string;
  senderName: string;
  username?: string;
  direction: 'in' | 'out';
  messageType: 'text' | 'photo' | 'document';
  text: string;
  fileId?: string;
  fileName?: string;
  orderId?: string;
  createdAt?: Timestamp;
}

export interface ShopSettings {
  shopName: string;
  managerName?: string;
  phone?: string;
  address?: string;
  economicCode?: string;
  postalCode?: string;
  taxPercent: number;
  autoIssueInvoice: boolean;
  invoiceFooter?: string;
  baleBotUsername?: string;
  welcomeMessage?: string;
  paymentProvider: 'zarinpal' | 'bale_pay' | 'card_to_card';
  cardNumber?: string;
  cardHolder?: string;
  shebaNumber?: string;
  workingHours?: string;
  invoicePrefix?: string;
  autoReplyMessage?: string;
  aiSystemTone?: string;
  windowsAppName?: string;
  windowsAppUrl?: string;
  windowsMinimizeToTray?: boolean;
  windowsAutoLaunch?: boolean;
  updatedAt?: Timestamp;
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  baleConfigured: boolean;
  webhookSecretConfigured: boolean;
  zarinpalConfigured: boolean;
  zarinpalSandbox: boolean;
  webhookUrl: string;
  callbackUrl: string;
}

export interface BaleInboxEvent {
  updateId: number;
  chatId: string;
  senderName: string;
  username: string;
  messageType: 'text' | 'photo' | 'document';
  text: string;
  fileId?: string;
  fileName?: string;
  receivedAt: string;
}

export type NavSection =
  | 'dashboard'
  | 'orders'
  | 'invoices'
  | 'bale'
  | 'services'
  | 'customers'
  | 'ai'
  | 'settings';

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'ثبت‌نام',
  'مالیات و بیمه',
  'قضایی و اداری',
  'دانشجویی و کنکور',
  'خودرو و مسکن',
  'تایپ و طراحی',
];

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; colorClass: string; dotClass: string }> = {
  pending: { label: 'در انتظار بررسی', colorClass: 'text-slate-700', dotClass: 'bg-slate-400' },
  awaiting_docs: { label: 'منتظر مدارک', colorClass: 'text-amber-700', dotClass: 'bg-amber-500' },
  awaiting_payment: { label: 'در انتظار پرداخت', colorClass: 'text-sky-700', dotClass: 'bg-sky-500' },
  in_progress: { label: 'در حال انجام', colorClass: 'text-teal-700', dotClass: 'bg-teal-600' },
  completed: { label: 'تکمیل شده', colorClass: 'text-emerald-700', dotClass: 'bg-emerald-600' },
  cancelled: { label: 'لغو شده', colorClass: 'text-rose-700', dotClass: 'bg-rose-500' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; colorClass: string }> = {
  unpaid: { label: 'پرداخت نشده', colorClass: 'text-slate-600' },
  pending: { label: 'در حال پرداخت', colorClass: 'text-amber-700' },
  paid: { label: 'تسویه شده', colorClass: 'text-emerald-700' },
  failed: { label: 'ناموفق', colorClass: 'text-rose-700' },
};

export const SOURCE_META: Record<OrderSource, string> = {
  bale: 'ربات بله',
  portal: 'درگاه آنلاین',
  desk: 'ثبت حضوری',
};

export const PAYMENT_METHOD_META: Record<PaymentMethod, string> = {
  gateway: 'درگاه بانکی',
  card_to_card: 'کارت به کارت',
  cash: 'نقدی / حضوری',
  bale_pay: 'پرداخت بله',
};

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'دفتر خدمات دیجیتال کافی‌نت‌یار',
  managerName: 'مدیریت دفتر',
  phone: '',
  address: '',
  economicCode: '',
  postalCode: '',
  taxPercent: 0,
  autoIssueInvoice: true,
  invoiceFooter: 'با تشکر از اعتماد شما. ارائه این فاکتور به منزله ثبت رسمی خدمت است.',
  baleBotUsername: '',
  welcomeMessage: 'سلام! به ربات خدمات آنلاین کافی‌نت‌یار خوش آمدید. لطفاً خدمت مورد نظر و مدارک خود را ارسال فرمایید.',
  paymentProvider: 'zarinpal',
  cardNumber: '',
  cardHolder: '',
  shebaNumber: '',
  workingHours: 'شنبه تا پنج‌شنبه ۹ صبح تا ۱۹',
  invoicePrefix: 'INV',
  autoReplyMessage: 'درخواست شما دریافت شد و در صف بررسی کارشناس قرار گرفت. کد پیگیری به‌زودی ارسال می‌شود.',
  aiSystemTone: 'محترمانه، دقیق و مختصر، مناسب مکاتبات رسمی دفاتر پیشخوان و کافی‌نت',
  windowsAppName: 'کافی‌نت‌یار',
  windowsAppUrl: '',
  windowsMinimizeToTray: true,
  windowsAutoLaunch: false,
};

export const STARTER_SERVICES: Array<Omit<ServiceItem, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    title: 'ثبت‌نام سامانه ثنا و ابلاغیه قضایی',
    category: 'قضایی و اداری',
    description: 'ثبت‌نام اولیه یا احراز هویت برخط و دریافت فایل ابلاغیه‌ها.',
    price: 95000,
    estimatedMinutes: 20,
    requiredDocs: ['کارت ملی هوشمند', 'شماره موبایل به نام متقاضی', 'کد پستی'],
    portalUrl: 'https://adliran.ir',
    active: true,
  },
  {
    title: 'ثبت‌نام تسهیلات ازدواج و فرزندآوری',
    category: 'ثبت‌نام',
    description: 'ثبت‌نام برخط، انتخاب شعبه عامل و دریافت کد رهگیری.',
    price: 160000,
    estimatedMinutes: 30,
    requiredDocs: ['کارت ملی زوجین', 'سند ازدواج', 'کد پستی'],
    portalUrl: 'https://ve.cbi.ir',
    active: true,
  },
  {
    title: 'ارسال اظهارنامه مالیاتی و تبصره ۱۰۰',
    category: 'مالیات و بیمه',
    description: 'تکمیل اظهارنامه مشاغل در درگاه ملی مالیات و صدور رسید.',
    price: 450000,
    estimatedMinutes: 45,
    requiredDocs: ['کد ملی', 'شماره شبا تجاری', 'اطلاعات فروش'],
    portalUrl: 'https://my.tax.gov.ir',
    active: true,
  },
  {
    title: 'ثبت‌نام خودرو و نوبت‌دهی تعویض پلاک',
    category: 'خودرو و مسکن',
    description: 'تکمیل پروفایل خریدار و دریافت نوبت اینترنتی تعویض پلاک.',
    price: 140000,
    estimatedMinutes: 25,
    requiredDocs: ['کارت ملی', 'گواهینامه', 'کد پستی'],
    portalUrl: 'https://sakha.epolice.ir',
    active: true,
  },
  {
    title: 'ثبت‌نام کنکور و انتخاب رشته',
    category: 'دانشجویی و کنکور',
    description: 'خرید کارت اعتباری، بارگذاری عکس و تکمیل فرم آزمون.',
    price: 220000,
    estimatedMinutes: 40,
    requiredDocs: ['کارت ملی و شناسنامه', 'عکس ۳×۴ اسکن‌شده'],
    portalUrl: 'https://my.sanjesh.org',
    active: true,
  },
  {
    title: 'ثبت‌نام سامانه املاک و اسکان',
    category: 'خودرو و مسکن',
    description: 'ثبت نشانی اقامتگاه و صدور کد یکتای سکونت.',
    price: 120000,
    estimatedMinutes: 20,
    requiredDocs: ['کارت ملی مالک و مستأجر', 'کد پستی ملک'],
    portalUrl: 'https://amlak.mrud.ir',
    active: true,
  },
  {
    title: 'گواهی سوءپیشینه و خدمات بیمه',
    category: 'مالیات و بیمه',
    description: 'درخواست گواهی عدم سوءپیشینه و استخراج فیش بیمه تأمین اجتماعی.',
    price: 85000,
    estimatedMinutes: 15,
    requiredDocs: ['کارت ملی', 'موبایل به نام متقاضی'],
    portalUrl: 'https://es.tamin.ir',
    active: true,
  },
  {
    title: 'تایپ و تنظیم نامه رسمی اداری',
    category: 'تایپ و طراحی',
    description: 'نگارش، ویراستاری و تحویل فایل Word و PDF آماده چاپ.',
    price: 110000,
    estimatedMinutes: 30,
    requiredDocs: ['متن خام یا توضیحات', 'نام گیرنده'],
    portalUrl: '',
    active: true,
  },
];

export const QUICK_PORTALS = [
  { name: 'عدل ایران (ثنا)', url: 'https://adliran.ir', note: 'خدمات قضایی' },
  { name: 'درگاه مالیات', url: 'https://my.tax.gov.ir', note: 'اظهارنامه مالیاتی' },
  { name: 'پلیس من (سخا)', url: 'https://sakha.epolice.ir', note: 'خودرو و تعویض پلاک' },
  { name: 'تأمین اجتماعی', url: 'https://es.tamin.ir', note: 'سابقه و فیش بیمه' },
  { name: 'سنجش و کنکور', url: 'https://my.sanjesh.org', note: 'آزمون‌های سراسری' },
  { name: 'تسهیلات ازدواج', url: 'https://ve.cbi.ir', note: 'بانک مرکزی' },
  { name: 'املاک و اسکان', url: 'https://amlak.mrud.ir', note: 'ثبت اقامتگاه' },
  { name: 'حمایت معیشتی', url: 'https://hemayat.mcls.gov.ir', note: 'اعتراض و دهک' },
];

export function formatToman(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('fa-IR').format(safe)} تومان`;
}

export function formatNumberFa(val: number): string {
  return new Intl.NumberFormat('fa-IR').format(Number.isFinite(val) ? val : 0);
}

export function formatJalaliDate(input?: Timestamp | Date | string | null, withTime = false): string {
  if (!input) return '—';
  let date: Date;
  if (typeof input === 'string') {
    date = new Date(input);
  } else if (input instanceof Date) {
    date = input;
  } else if (typeof input === 'object' && 'toDate' in input && typeof input.toDate === 'function') {
    date = input.toDate();
  } else {
    return '—';
  }
  if (Number.isNaN(date.getTime())) return '—';
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  };
  if (withTime) {
    options.hour = '2-digit';
    options.minute = '2-digit';
  }
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', options).format(date);
  } catch {
    return date.toLocaleDateString('fa-IR');
  }
}

export function generateTrackingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'CY-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function generateInvoiceNumber(prefix = 'INV'): string {
  const safePrefix = (prefix || 'INV').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || 'INV';
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${safePrefix}-${y}${m}${d}-${rand}`;
}

export function safeHttpsUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}
