import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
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
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatJalaliDate,
  formatToman,
  generateInvoiceNumber,
  generateTrackingCode,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  SOURCE_META,
  type InvoiceRecord,
  type OrderDocument,
  type OrderRecord,
  type OrderSource,
  type OrderStatus,
  type ServiceItem,
  type ShopSettings,
} from '../types';

interface Props {
  orders: OrderRecord[];
  services: ServiceItem[];
  invoices: InvoiceRecord[];
  settings: ShopSettings;
  selectedOrder: OrderRecord | null;
  onSelectOrder: (order: OrderRecord | null) => void;
  showNewModal: boolean;
  onSetShowNewModal: (open: boolean) => void;
  prefillOrder?: {
    customerName?: string;
    baleChatId?: string;
    source?: OrderSource;
    notes?: string;
  } | null;
  onClearPrefill?: () => void;
  onOpenInvoicePrint: (invoice: InvoiceRecord) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const ALL_STATUSES: OrderStatus[] = [
  'pending',
  'awaiting_docs',
  'awaiting_payment',
  'in_progress',
  'completed',
  'cancelled',
];

export function OrdersView({
  orders,
  services,
  invoices,
  settings,
  selectedOrder,
  onSelectOrder,
  showNewModal,
  onSetShowNewModal,
  prefillOrder,
  onClearPrefill,
  onOpenInvoicePrint,
  onNotify,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [docs, setDocs] = useState<OrderDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [analyzingDocId, setAnalyzingDocId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [paymentLink, setPaymentLink] = useState<string | null>(null);

  // New Order Form State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [nationalCode, setNationalCode] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [amount, setAmount] = useState(100000);
  const [discount, setDiscount] = useState(0);
  const [source, setSource] = useState<OrderSource>('desk');
  const [baleChatId, setBaleChatId] = useState('');
  const [notes, setNotes] = useState('');
  const [autoInvoice, setAutoInvoice] = useState(settings.autoIssueInvoice);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (prefillOrder) {
      setCustomerName(prefillOrder.customerName || '');
      setBaleChatId(prefillOrder.baleChatId || '');
      setSource(prefillOrder.source || 'bale');
      setNotes(prefillOrder.notes || '');
      onClearPrefill?.();
    }
  }, [prefillOrder, onClearPrefill]);

  useEffect(() => {
    setAutoInvoice(settings.autoIssueInvoice);
  }, [settings.autoIssueInvoice]);

  useEffect(() => {
    if (!selectedOrder) {
      setDocs([]);
      setPaymentLink(null);
      return;
    }
    const docsPath = `orders/${selectedOrder.id}/documents`;
    const q = query(collection(db, docsPath), orderBy('createdAt', 'desc'), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setDocs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderDocument, 'id'>) })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, docsPath);
      }
    );
    return unsub;
  }, [selectedOrder]);

  function handleServicePick(id: string) {
    setServiceId(id);
    const svc = services.find((s) => s.id === id);
    if (svc) {
      setCustomTitle(svc.title);
      setAmount(svc.price);
    }
  }

  const filtered = orders.filter((o) => {
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesText =
      !q ||
      o.trackingCode.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.serviceTitle.toLowerCase().includes(q) ||
      o.customerPhone.includes(q);
    return matchesStatus && matchesText;
  });

  async function syncPublicStatus(
    trackingCode: string,
    payload: {
      serviceTitle: string;
      status: OrderStatus;
      paymentStatus: OrderRecord['paymentStatus'];
      finalAmount: number;
      invoiceNumber?: string;
    },
    isCreate = false
  ) {
    const ref = doc(db, 'publicOrders', trackingCode);
    if (isCreate) {
      await setDoc(ref, {
        trackingCode,
        serviceTitle: payload.serviceTitle.slice(0, 120),
        status: payload.status,
        paymentStatus: payload.paymentStatus,
        finalAmount: payload.finalAmount,
        ...(payload.invoiceNumber ? { invoiceNumber: payload.invoiceNumber } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          trackingCode,
          serviceTitle: payload.serviceTitle.slice(0, 120),
          status: payload.status,
          paymentStatus: payload.paymentStatus,
          finalAmount: payload.finalAmount,
          ...(payload.invoiceNumber ? { invoiceNumber: payload.invoiceNumber } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  }

  async function issueInvoiceForOrder(order: OrderRecord): Promise<InvoiceRecord> {
    const invoiceNumber = generateInvoiceNumber(settings.invoicePrefix);
    const baseAfterDiscount = Math.max(0, order.amount - order.discount);
    const taxPercent = settings.taxPercent || 0;
    const taxAmount = Math.round((baseAfterDiscount * taxPercent) / 100);
    const totalAmount = baseAfterDiscount + taxAmount;

    const invRef = doc(collection(db, 'invoices'));
    const invData = {
      invoiceNumber,
      orderId: order.id,
      trackingCode: order.trackingCode,
      customerName: order.customerName,
      customerPhone: order.customerPhone || '',
      nationalCode: order.nationalCode || '',
      serviceTitle: order.serviceTitle,
      unitPrice: order.amount,
      discount: order.discount,
      taxPercent,
      taxAmount,
      totalAmount,
      paymentStatus: order.paymentStatus,
      paymentMethod: (order.source === 'bale' ? 'bale_pay' : 'gateway') as InvoiceRecord['paymentMethod'],
      refId: order.refId || '',
      ownerId: order.ownerId,
      issuedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(invRef, invData);
    await updateDoc(doc(db, 'orders', order.id), {
      invoiceId: invRef.id,
      invoiceNumber,
      updatedAt: serverTimestamp(),
    });
    await syncPublicStatus(order.trackingCode, {
      serviceTitle: order.serviceTitle,
      status: order.status,
      paymentStatus: order.paymentStatus,
      finalAmount: totalAmount,
      invoiceNumber,
    });

    return {
      id: invRef.id,
      ...invData,
      issuedAt: undefined,
      updatedAt: undefined,
    };
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    if (customerName.trim().length < 2 || customerPhone.trim().length < 7) {
      onNotify('لطفاً نام مشتری و شماره همراه معتبر وارد کنید.', 'err');
      return;
    }
    const chosenService = services.find((s) => s.id === serviceId) || services[0];
    if (!chosenService) {
      onNotify('ابتدا حداقل یک خدمت در بخش «خدمات و تعرفه» اضافه کنید.', 'err');
      return;
    }

    const safeAmount = Math.max(0, Math.round(Number(amount) || 0));
    const safeDiscount = Math.max(0, Math.min(safeAmount, Math.round(Number(discount) || 0)));
    const finalAmount = safeAmount - safeDiscount;
    const trackingCode = generateTrackingCode();
    const orderRef = doc(db, 'orders', trackingCode);

    const newOrderPayload = {
      trackingCode,
      customerName: customerName.trim().slice(0, 120),
      customerPhone: customerPhone.trim().slice(0, 20),
      nationalCode: nationalCode.trim().slice(0, 10),
      serviceId: chosenService.id,
      serviceTitle: (customTitle.trim() || chosenService.title).slice(0, 120),
      category: chosenService.category,
      source,
      baleChatId: baleChatId.trim().slice(0, 40),
      status: 'pending' as OrderStatus,
      paymentStatus: 'unpaid' as OrderRecord['paymentStatus'],
      amount: safeAmount,
      discount: safeDiscount,
      finalAmount,
      notes: notes.trim().slice(0, 1000),
      adminNotes: '',
      requiredDocs: (chosenService.requiredDocs || []).slice(0, 10),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    setSaving(true);
    try {
      await setDoc(orderRef, newOrderPayload);
      await syncPublicStatus(
        trackingCode,
        {
          serviceTitle: newOrderPayload.serviceTitle,
          status: 'pending',
          paymentStatus: 'unpaid',
          finalAmount,
        },
        true
      );

      if (autoInvoice) {
        await issueInvoiceForOrder({
          id: trackingCode,
          ...newOrderPayload,
          createdAt: undefined,
          updatedAt: undefined,
        });
      }

      onNotify(`سفارش ${trackingCode} ثبت شد${autoInvoice ? ' و فاکتور صادر گردید' : ''}.`);
      setCustomerName('');
      setCustomerPhone('');
      setNationalCode('');
      setNotes('');
      setBaleChatId('');
      setDiscount(0);
      onSetShowNewModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${trackingCode}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(order: OrderRecord, status: OrderStatus) {
    setBusyAction('status');
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await syncPublicStatus(order.trackingCode, {
        serviceTitle: order.serviceTitle,
        status,
        paymentStatus: order.paymentStatus,
        finalAmount: order.finalAmount,
        invoiceNumber: order.invoiceNumber,
      });
      onSelectOrder({ ...order, status });
      onNotify(`وضعیت سفارش ${order.trackingCode} به «${ORDER_STATUS_META[status].label}» تغییر کرد.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMarkPaid(order: OrderRecord) {
    setBusyAction('paid');
    try {
      const refId = order.refId || `MANUAL-${Date.now().toString().slice(-6)}`;
      await updateDoc(doc(db, 'orders', order.id), {
        paymentStatus: 'paid',
        status: order.status === 'awaiting_payment' ? 'in_progress' : order.status,
        refId,
        updatedAt: serverTimestamp(),
      });
      if (order.invoiceId) {
        await updateDoc(doc(db, 'invoices', order.invoiceId), {
          paymentStatus: 'paid',
          refId,
          updatedAt: serverTimestamp(),
        });
      }
      await syncPublicStatus(order.trackingCode, {
        serviceTitle: order.serviceTitle,
        status: order.status === 'awaiting_payment' ? 'in_progress' : order.status,
        paymentStatus: 'paid',
        finalAmount: order.finalAmount,
        invoiceNumber: order.invoiceNumber,
      });
      onSelectOrder({ ...order, paymentStatus: 'paid', refId });
      onNotify('وضعیت پرداخت سفارش تسویه شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRequestPaymentLink(order: OrderRecord) {
    setBusyAction('gateway');
    try {
      const resp = await fetch('/api/payments/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountToman: Math.max(1000, Math.round(order.finalAmount)),
          description: `${order.serviceTitle} - ${order.trackingCode}`,
          trackingCode: order.trackingCode,
          mobile: order.customerPhone,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; paymentUrl?: string; authority?: string; error?: string };
      if (!resp.ok || !data.paymentUrl) {
        onNotify(data.error || 'ساخت لینک پرداخت درگاه ناموفق بود.', 'err');
        return;
      }
      setPaymentLink(data.paymentUrl);
      await updateDoc(doc(db, 'orders', order.id), {
        authority: data.authority || '',
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      await syncPublicStatus(order.trackingCode, {
        serviceTitle: order.serviceTitle,
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        finalAmount: order.finalAmount,
        invoiceNumber: order.invoiceNumber,
      });
      onNotify('لینک درگاه بانکی ساخته شد.');
    } catch {
      onNotify('خطا در ارتباط با سرور درگاه پرداخت.', 'err');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendBaleUpdate(order: OrderRecord, customText?: string) {
    if (!order.baleChatId) {
      onNotify('شناسه چت بله برای این سفارش ثبت نشده است.', 'err');
      return;
    }
    setBusyAction('bale');
    const text =
      customText ||
      [
        `سلام ${order.customerName} گرامی،`,
        `سفارش «${order.serviceTitle}» با کد پیگیری ${order.trackingCode}`,
        `وضعیت فعلی: ${ORDER_STATUS_META[order.status].label}`,
        `مبلغ قابل پرداخت: ${formatToman(order.finalAmount)}`,
        paymentLink ? `لینک پرداخت آنلاین:\n${paymentLink}` : '',
      ]
        .filter(Boolean)
        .join('\n');

    try {
      const resp = await fetch('/api/bale/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: order.baleChatId, text }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        onNotify(data.error || 'ارسال پیام در بله ناموفق بود.', 'err');
        return;
      }
      await addDoc(collection(db, 'botLogs'), {
        chatId: order.baleChatId,
        senderName: order.customerName,
        direction: 'out',
        messageType: 'text',
        text: text.slice(0, 2000),
        orderId: order.id,
        createdAt: serverTimestamp(),
      });
      onNotify('پیام وضعیت با موفقیت در بله ارسال شد.');
    } catch {
      onNotify('خطا در ارسال پیام به بله.', 'err');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUploadDocument(order: OrderRecord, file: File) {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch('/api/uploads', { method: 'POST', body: formData });
      const data = (await resp.json()) as {
        fileId?: string;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        downloadUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.downloadUrl) {
        onNotify(data.error || 'بارگذاری مدرک ناموفق بود.', 'err');
        return;
      }
      await addDoc(collection(db, `orders/${order.id}/documents`), {
        fileName: data.fileName || file.name,
        mimeType: data.mimeType || file.type,
        sizeBytes: data.sizeBytes || file.size,
        downloadUrl: data.downloadUrl,
        docType: 'مدرک مشتری',
        uploadedBy: uid,
        createdAt: serverTimestamp(),
      });
      onNotify('مدرک با موفقیت بارگذاری و به پرونده پیوست شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${order.id}/documents`);
    } finally {
      setUploading(false);
    }
  }

  async function handleAnalyzeDoc(order: OrderRecord, docItem: OrderDocument) {
    const fileId = docItem.downloadUrl.split('/').pop() || '';
    if (!fileId) return;
    setAnalyzingDocId(docItem.id);
    try {
      const resp = await fetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId,
          expectedDoc: order.requiredDocs?.[0],
        }),
      });
      const data = (await resp.json()) as { summary?: string; error?: string };
      if (!resp.ok || !data.summary) {
        onNotify(data.error || 'تحلیل هوشمند مدرک ناموفق بود.', 'err');
        return;
      }
      await updateDoc(doc(db, `orders/${order.id}/documents`, docItem.id), {
        aiSummary: data.summary.slice(0, 1000),
      });
      onNotify('تحلیل هوشمند مدرک ذخیره شد.');
    } catch {
      onNotify('خطا در بررسی هوشمند مدرک.', 'err');
    } finally {
      setAnalyzingDocId(null);
    }
  }

  async function handleDeleteOrder(order: OrderRecord) {
    try {
      await deleteDoc(doc(db, 'orders', order.id));
      await deleteDoc(doc(db, 'publicOrders', order.trackingCode)).catch(() => {});
      onSelectOrder(null);
      onNotify(`سفارش ${order.trackingCode} حذف شد.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `orders/${order.id}`);
    }
  }

  const activeInvoice = selectedOrder
    ? invoices.find((i) => i.id === selectedOrder.invoiceId || i.orderId === selectedOrder.id)
    : undefined;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو کد پیگیری، نام یا شماره..."
            className="w-64 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
          />
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                statusFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              همه
            </button>
            {ALL_STATUSES.map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ORDER_STATUS_META[st].label}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => onSetShowNewModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          ثبت سفارش جدید
        </button>
      </div>

      {/* Table + Side Detail Split */}
      <div className={`grid grid-cols-1 gap-5 ${selectedOrder ? 'xl:grid-cols-3' : ''}`}>
        <div className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${selectedOrder ? 'xl:col-span-2' : ''}`}>
          {filtered.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-600">
              {orders.length === 0 ? 'هنوز سفارشی ثبت نشده است.' : 'سفارشی با این مشخصات پیدا نشد.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                    <th className="py-3 px-4 text-right font-medium">کد پیگیری</th>
                    <th className="py-3 px-4 text-right font-medium">مشتری / خدمت</th>
                    <th className="py-3 px-4 text-right font-medium">منبع</th>
                    <th className="py-3 px-4 text-right font-medium">وضعیت سفارش</th>
                    <th className="py-3 px-4 text-right font-medium">پرداخت</th>
                    <th className="py-3 px-4 text-left font-medium">مبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((order) => {
                    const st = ORDER_STATUS_META[order.status];
                    const pay = PAYMENT_STATUS_META[order.paymentStatus];
                    const isSelected = selectedOrder?.id === order.id;
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onSelectOrder(order)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          {order.trackingCode}
                        </td>
                        <td className="py-3 px-4 max-w-[240px]">
                          <div className="font-medium text-slate-900 truncate">{order.customerName}</div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">{order.serviceTitle}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {SOURCE_META[order.source]}
                        </td>
                        <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${st.colorClass}`}>
                          {st.label}
                        </td>
                        <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${pay.colorClass}`}>
                          {pay.label}
                        </td>
                        <td className="py-3 px-4 text-left text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatToman(order.finalAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Order Inspector Drawer */}
        {selectedOrder && (
          <aside className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 h-fit">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="min-w-0">
                <div className="font-mono text-xs text-slate-500 tabular-nums">
                  {selectedOrder.trackingCode} · {SOURCE_META[selectedOrder.source]}
                </div>
                <h3 className="text-base font-semibold text-slate-900 mt-1">
                  {selectedOrder.customerName}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">{selectedOrder.serviceTitle}</p>
              </div>
              <button
                onClick={() => onSelectOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Key info */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">شماره همراه</div>
                <div className="font-mono text-slate-900 mt-0.5 tabular-nums">{selectedOrder.customerPhone}</div>
              </div>
              <div>
                <div className="text-slate-500">تاریخ ثبت</div>
                <div className="text-slate-900 mt-0.5 tabular-nums">{formatJalaliDate(selectedOrder.createdAt, true)}</div>
              </div>
              <div>
                <div className="text-slate-500">مبلغ نهایی</div>
                <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">{formatToman(selectedOrder.finalAmount)}</div>
              </div>
              <div>
                <div className="text-slate-500">وضعیت پرداخت</div>
                <div className={`font-medium mt-0.5 ${PAYMENT_STATUS_META[selectedOrder.paymentStatus].colorClass}`}>
                  {PAYMENT_STATUS_META[selectedOrder.paymentStatus].label}
                </div>
              </div>
            </div>

            {/* Status Switcher */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">تغییر وضعیت سفارش</label>
              <select
                value={selectedOrder.status}
                disabled={busyAction === 'status'}
                onChange={(e) => handleStatusChange(selectedOrder, e.target.value as OrderStatus)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-teal-600"
              >
                {ALL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {ORDER_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-2 gap-2">
                {activeInvoice ? (
                  <button
                    onClick={() => onOpenInvoicePrint(activeInvoice)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    نمایش فاکتور
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      const inv = await issueInvoiceForOrder(selectedOrder);
                      onNotify(`فاکتور ${inv.invoiceNumber} صادر شد.`);
                      onOpenInvoicePrint(inv);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    صدور فاکتور
                  </button>
                )}

                {selectedOrder.paymentStatus !== 'paid' ? (
                  <button
                    onClick={() => handleMarkPaid(selectedOrder)}
                    disabled={busyAction === 'paid'}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    ثبت تسویه
                  </button>
                ) : (
                  <button
                    disabled
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    تسویه شده
                  </button>
                )}
              </div>

              <button
                onClick={() => handleRequestPaymentLink(selectedOrder)}
                disabled={busyAction === 'gateway'}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-teal-700 text-teal-800 text-xs font-medium hover:bg-teal-50 disabled:opacity-50"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {busyAction === 'gateway' ? 'در حال ایجاد لینک...' : 'ساخت لینک پرداخت درگاه بانکی'}
              </button>

              {paymentLink && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs break-all" dir="ltr">
                  <a href={paymentLink} target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">
                    {paymentLink}
                  </a>
                </div>
              )}

              {selectedOrder.baleChatId && (
                <button
                  onClick={() => handleSendBaleUpdate(selectedOrder)}
                  disabled={busyAction === 'bale'}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  ارسال وضعیت / لینک پرداخت در بله
                </button>
              )}
            </div>

            {/* Uploaded Documents */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">مدارک پیوست‌شده</span>
                <label className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'در حال آپلود...' : 'بارگذاری مدرک'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadDocument(selectedOrder, file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {docs.length === 0 ? (
                <p className="text-xs text-slate-500">هنوز مدرکی بارگذاری نشده است.</p>
              ) : (
                <div className="space-y-2.5">
                  {docs.map((d) => (
                    <div key={d.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={d.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 hover:text-teal-700 truncate"
                        >
                          <FileCheck2 className="w-3.5 h-3.5 shrink-0 text-teal-700" />
                          <span className="truncate">{d.fileName}</span>
                        </a>
                        <button
                          onClick={() => handleAnalyzeDoc(selectedOrder, d)}
                          disabled={analyzingDocId === d.id}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-900 shrink-0 disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3" />
                          {analyzingDocId === d.id ? 'در حال بررسی...' : 'بررسی AI'}
                        </button>
                      </div>
                      {d.aiSummary && (
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap border-t border-slate-200 pt-2">
                          {d.aiSummary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedOrder.notes && (
              <div className="pt-3 border-t border-slate-200">
                <div className="text-xs font-medium text-slate-600 mb-1">توضیحات مشتری</div>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {selectedOrder.notes}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => handleDeleteOrder(selectedOrder)}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800"
              >
                <Trash2 className="w-3.5 h-3.5" />
                حذف سفارش
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* New Order Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 overflow-hidden my-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">ثبت سفارش جدید</h3>
              <button
                onClick={() => onSetShowNewModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">نام مشتری</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">شماره همراه</label>
                  <input
                    required
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0912..."
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">انتخاب خدمت</label>
                <select
                  required
                  value={serviceId}
                  onChange={(e) => handleServicePick(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-teal-600"
                >
                  <option value="">انتخاب از کاتالوگ...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({formatToman(s.price)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">مبلغ (تومان)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">تخفیف (تومان)</label>
                  <input
                    type="number"
                    min={0}
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">منبع سفارش</label>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value as OrderSource)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-teal-600"
                  >
                    <option value="desk">ثبت حضوری</option>
                    <option value="bale">ربات بله</option>
                    <option value="portal">درگاه آنلاین</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">شناسه چت بله (اختیاری)</label>
                  <input
                    dir="ltr"
                    value={baleChatId}
                    onChange={(e) => setBaleChatId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">کد ملی (اختیاری)</label>
                <input
                  dir="ltr"
                  maxLength={10}
                  value={nationalCode}
                  onChange={(e) => setNationalCode(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">توضیحات</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoInvoice}
                  onChange={(e) => setAutoInvoice(e.target.checked)}
                  className="w-4 h-4 accent-teal-700"
                />
                صدور خودکار فاکتور رسمی همزمان با ثبت سفارش
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onSetShowNewModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
                >
                  {saving ? 'در حال ثبت...' : 'ثبت سفارش'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
