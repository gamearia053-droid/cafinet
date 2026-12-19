import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const UPLOAD_DIR = path.resolve(ROOT_DIR, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// --- Shared Gemini AI Client (Server-Side Only) ---
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// --- Allowed File Upload Config ---
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || 'bin';
    cb(null, `${crypto.randomUUID()}.${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(new Error('فرمت فایل مجاز نیست. فقط JPG، PNG، WebP و PDF پشتیبانی می‌شود.'));
      return;
    }
    cb(null, true);
  },
});

// --- In-memory Bale Webhook Queue ---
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

const MAX_INBOX_SIZE = 200;
let baleInbox: BaleInboxEvent[] = [];
let lastBaleUpdateOffset = 0;

function extractBaleEvent(update: Record<string, unknown>): BaleInboxEvent | null {
  const updateId = typeof update.update_id === 'number' ? update.update_id : 0;
  const msg = (update.message || update.edited_message) as Record<string, unknown> | undefined;
  if (!msg) return null;

  const chat = msg.chat as Record<string, unknown> | undefined;
  const from = msg.from as Record<string, unknown> | undefined;
  if (!chat || (typeof chat.id !== 'number' && typeof chat.id !== 'string')) return null;

  const firstName = typeof from?.first_name === 'string' ? from.first_name : '';
  const lastName = typeof from?.last_name === 'string' ? from.last_name : '';
  const senderName = `${firstName} ${lastName}`.trim() || (typeof chat.title === 'string' ? chat.title : 'کاربر بله');
  const username = typeof from?.username === 'string' ? from.username : '';

  let messageType: 'text' | 'photo' | 'document' = 'text';
  let text = typeof msg.text === 'string' ? msg.text : (typeof msg.caption === 'string' ? msg.caption : '');
  let fileId: string | undefined;
  let fileName: string | undefined;

  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1] as Record<string, unknown>;
    if (typeof largest?.file_id === 'string') {
      messageType = 'photo';
      fileId = largest.file_id;
      fileName = `bale_photo_${updateId}.jpg`;
      if (!text) text = 'تصویر مدرک ارسال‌شده از بله';
    }
  } else if (msg.document && typeof msg.document === 'object') {
    const docObj = msg.document as Record<string, unknown>;
    if (typeof docObj.file_id === 'string') {
      messageType = 'document';
      fileId = docObj.file_id;
      fileName = typeof docObj.file_name === 'string' ? docObj.file_name.slice(0, 120) : `bale_doc_${updateId}`;
      if (!text) text = `فایل مدرک: ${fileName}`;
    }
  }

  return {
    updateId,
    chatId: String(chat.id),
    senderName: senderName.slice(0, 120),
    username: username.slice(0, 80),
    messageType,
    text: text.slice(0, 2000),
    fileId,
    fileName,
    receivedAt: new Date().toISOString(),
  };
}

function enqueueBaleEvent(ev: BaleInboxEvent) {
  if (baleInbox.some((e) => e.updateId > 0 && e.updateId === ev.updateId)) return;
  baleInbox.unshift(ev);
  if (baleInbox.length > MAX_INBOX_SIZE) {
    baleInbox = baleInbox.slice(0, MAX_INBOX_SIZE);
  }
}

function getBaleBaseUrl(): string | null {
  const token = process.env.BALE_BOT_TOKEN?.trim();
  if (!token) return null;
  return `https://tapi.bale.ai/bot${token}`;
}

function getZarinpalEndpoints() {
  const sandbox = process.env.ZARINPAL_SANDBOX !== 'false';
  const host = sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com';
  return {
    sandbox,
    requestUrl: `${host}/pg/v4/payment/request.json`,
    verifyUrl: `${host}/pg/v4/payment/verify.json`,
    startPayBase: `${host}/pg/StartPay`,
  };
}

function resolveSafeUploadPath(fileId: string): string | null {
  if (!/^[a-f0-9-]+\.(jpg|png|webp|pdf)$/i.test(fileId)) return null;
  const resolved = path.resolve(UPLOAD_DIR, fileId);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function safeCompareSecret(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('401') || raw.includes('403')) {
    return {
      status: 503,
      message: 'کلید سرویس هوش مصنوعی تنظیم نشده یا نامعتبر است. لطفاً بخش Settings > Secrets را بررسی کنید.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'سهمیه درخواست هوش مصنوعی موقتاً تکمیل شده است. کمی بعد دوباره تلاش کنید.',
    };
  }
  return {
    status: 502,
    message: 'ارتباط با سرویس هوش مصنوعی با خطا مواجه شد. لطفاً مجدداً تلاش کنید.',
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // --- Integration Configuration Status (no secrets leaked) ---
  app.get('/api/integrations/status', (_req: Request, res: Response) => {
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      baleConfigured: Boolean(process.env.BALE_BOT_TOKEN?.trim()),
      webhookSecretConfigured: Boolean(process.env.BALE_WEBHOOK_SECRET?.trim()),
      zarinpalConfigured: Boolean(process.env.ZARINPAL_MERCHANT_ID?.trim()),
      zarinpalSandbox: process.env.ZARINPAL_SANDBOX !== 'false',
      webhookUrl: appUrl ? `${appUrl}/api/bale/webhook` : '/api/bale/webhook',
      callbackUrl: appUrl ? `${appUrl}/?payment_callback=1` : '/?payment_callback=1',
    });
  });

  // --- Secure File Uploads ---
  app.post('/api/uploads', upload.single('file'), (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'فایلی انتخاب نشده است.' });
      return;
    }
    res.status(201).json({
      fileId: req.file.filename,
      fileName: req.file.originalname.slice(0, 180),
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      downloadUrl: `/api/uploads/${req.file.filename}`,
    });
  });

  app.get('/api/uploads/:fileId', (req: Request, res: Response) => {
    const safePath = resolveSafeUploadPath(String(req.params.fileId || ''));
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'فایل مورد نظر یافت نشد.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(safePath);
  });

  // --- Bale Messenger Bot API Routes ---
  app.get('/api/bale/me', async (_req: Request, res: Response) => {
    const baseUrl = getBaleBaseUrl();
    if (!baseUrl) {
      res.status(400).json({
        configured: false,
        error: 'توکن ربات بله (BALE_BOT_TOKEN) در تنظیمات سرور (Secrets) وارد نشده است.',
      });
      return;
    }
    try {
      const response = await fetch(`${baseUrl}/getMe`, { signal: AbortSignal.timeout(10000) });
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok || !data.ok) {
        res.status(502).json({ configured: true, ok: false, error: 'پاسخ نامعتبر از سرور بله دریافت شد.' });
        return;
      }
      res.json({ configured: true, ok: true, bot: data.result });
    } catch {
      res.status(502).json({ configured: true, ok: false, error: 'عدم دسترسی موقت به سرور پیام‌رسان بله.' });
    }
  });

  app.post('/api/bale/set-webhook', async (_req: Request, res: Response) => {
    const baseUrl = getBaleBaseUrl();
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    if (!baseUrl) {
      res.status(400).json({ error: 'توکن ربات بله (BALE_BOT_TOKEN) تنظیم نشده است.' });
      return;
    }
    if (!appUrl.startsWith('https://')) {
      res.status(400).json({ error: 'برای فعال‌سازی وب‌هوک بله، آدرس APP_URL باید با HTTPS باشد.' });
      return;
    }
    try {
      const payload: Record<string, unknown> = { url: `${appUrl}/api/bale/webhook` };
      if (process.env.BALE_WEBHOOK_SECRET?.trim()) {
        payload.secret_token = process.env.BALE_WEBHOOK_SECRET.trim();
      }
      const response = await fetch(`${baseUrl}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok || !data.ok) {
        res.status(502).json({ error: String(data.description || 'خطا در ثبت وب‌هوک بله') });
        return;
      }
      res.json({ ok: true, webhookUrl: payload.url });
    } catch {
      res.status(502).json({ error: 'ارتباط با سرور بله برقرار نشد.' });
    }
  });

  app.post('/api/bale/poll', async (_req: Request, res: Response) => {
    const baseUrl = getBaleBaseUrl();
    if (!baseUrl) {
      res.status(400).json({
        configured: false,
        error: 'توکن ربات بله (BALE_BOT_TOKEN) در Secrets تنظیم نشده است.',
      });
      return;
    }
    try {
      const url = new URL(`${baseUrl}/getUpdates`);
      if (lastBaleUpdateOffset > 0) url.searchParams.set('offset', String(lastBaleUpdateOffset));
      url.searchParams.set('limit', '25');
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      const data = (await response.json()) as { ok?: boolean; result?: Record<string, unknown>[]; description?: string };
      if (!response.ok || !data.ok) {
        res.status(502).json({ error: String(data.description || 'دریافت پیام‌های جدید از بله ناموفق بود.') });
        return;
      }
      const events: BaleInboxEvent[] = [];
      for (const item of data.result || []) {
        const uid = typeof item.update_id === 'number' ? item.update_id : 0;
        if (uid >= lastBaleUpdateOffset) lastBaleUpdateOffset = uid + 1;
        const parsed = extractBaleEvent(item);
        if (parsed) {
          enqueueBaleEvent(parsed);
          events.push(parsed);
        }
      }
      res.json({ ok: true, count: events.length, events });
    } catch {
      res.status(502).json({ error: 'عدم امکان دریافت پیام‌ها از سرور بله.' });
    }
  });

  app.post('/api/bale/webhook', (req: Request, res: Response) => {
    const configuredSecret = process.env.BALE_WEBHOOK_SECRET?.trim();
    if (configuredSecret) {
      const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (!provided || !safeCompareSecret(configuredSecret, provided)) {
        res.status(401).json({ ok: false });
        return;
      }
    }
    if (req.body && typeof req.body === 'object') {
      const parsed = extractBaleEvent(req.body as Record<string, unknown>);
      if (parsed) enqueueBaleEvent(parsed);
    }
    res.status(200).json({ ok: true });
  });

  app.get('/api/bale/inbox', (_req: Request, res: Response) => {
    res.json({ events: baleInbox });
  });

  app.post('/api/bale/inbox/ack', (req: Request, res: Response) => {
    const schema = z.object({ updateIds: z.array(z.number()).max(200) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'درخواست نامعتبر است.' });
      return;
    }
    const idSet = new Set(parsed.data.updateIds);
    baleInbox = baleInbox.filter((ev) => !idSet.has(ev.updateId));
    res.json({ ok: true, remaining: baleInbox.length });
  });

  app.post('/api/bale/send-message', async (req: Request, res: Response) => {
    const schema = z.object({
      chatId: z.string().min(1).max(40),
      text: z.string().min(1).max(3500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'شناسه گفتگو یا متن پیام نامعتبر است.' });
      return;
    }
    const baseUrl = getBaleBaseUrl();
    if (!baseUrl) {
      res.status(400).json({
        error: 'توکن ربات بله (BALE_BOT_TOKEN) در تنظیمات سرور (Secrets) وارد نشده است.',
      });
      return;
    }
    try {
      const response = await fetch(`${baseUrl}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: parsed.data.chatId,
          text: parsed.data.text,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await response.json()) as { ok?: boolean; description?: string; result?: unknown };
      if (!response.ok || !data.ok) {
        res.status(502).json({ error: String(data.description || 'ارسال پیام به بله ناموفق بود.') });
        return;
      }
      res.json({ ok: true, message: data.result });
    } catch {
      res.status(502).json({ error: 'ارتباط با سرور بله برای ارسال پیام برقرار نشد.' });
    }
  });

  app.get('/api/bale/file/:fileId', async (req: Request, res: Response) => {
    const baseUrl = getBaleBaseUrl();
    if (!baseUrl) {
      res.status(400).json({ error: 'توکن ربات بله تنظیم نشده است.' });
      return;
    }
    const rawFileId = String(req.params.fileId || '');
    if (!/^[a-zA-Z0-9_-]{8,220}$/.test(rawFileId)) {
      res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
      return;
    }
    try {
      const token = process.env.BALE_BOT_TOKEN!.trim();
      const metaResp = await fetch(`${baseUrl}/getFile?file_id=${encodeURIComponent(rawFileId)}`, {
        signal: AbortSignal.timeout(10000),
      });
      const meta = (await metaResp.json()) as { ok?: boolean; result?: { file_path?: string } };
      const filePath = meta.result?.file_path;
      if (!metaResp.ok || !meta.ok || !filePath || filePath.includes('..')) {
        res.status(404).json({ error: 'فایل در سرور بله یافت نشد.' });
        return;
      }
      const fileResp = await fetch(`https://tapi.bale.ai/file/bot${token}/${filePath}`, {
        signal: AbortSignal.timeout(20000),
      });
      if (!fileResp.ok) {
        res.status(502).json({ error: 'دانلود فایل از بله ناموفق بود.' });
        return;
      }
      const contentType = fileResp.headers.get('content-type') || 'application/octet-stream';
      const buf = Buffer.from(await fileResp.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'خطا در دریافت فایل از سرور بله.' });
    }
  });

  // --- Payment Gateway (ZarinPal v4) ---
  app.post('/api/payments/request', async (req: Request, res: Response) => {
    const schema = z.object({
      amountToman: z.number().int().min(1000).max(500000000),
      description: z.string().min(2).max(200),
      trackingCode: z.string().min(4).max(32),
      mobile: z.string().max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'مبلغ یا مشخصات پرداخت نامعتبر است (حداقل ۱٬۰۰۰ تومان).' });
      return;
    }
    const merchantId = process.env.ZARINPAL_MERCHANT_ID?.trim();
    if (!merchantId) {
      res.status(400).json({
        configured: false,
        error: 'کد مرچنت زرین‌پال (ZARINPAL_MERCHANT_ID) در تنظیمات سرور (Secrets) وارد نشده است.',
      });
      return;
    }
    const { sandbox, requestUrl, startPayBase } = getZarinpalEndpoints();
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const callbackUrl = `${appUrl}/?payment_callback=1&tracking=${encodeURIComponent(parsed.data.trackingCode)}`;

    try {
      const response = await fetch(requestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          merchant_id: merchantId,
          amount: parsed.data.amountToman,
          currency: 'IRT',
          description: parsed.data.description,
          callback_url: callbackUrl,
          metadata: parsed.data.mobile ? { mobile: parsed.data.mobile } : undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const json = (await response.json()) as {
        data?: { code?: number; authority?: string; message?: string };
        errors?: { message?: string };
      };
      if (json.data?.code === 100 && json.data?.authority) {
        res.json({
          ok: true,
          sandbox,
          authority: json.data.authority,
          paymentUrl: `${startPayBase}/${json.data.authority}`,
        });
        return;
      }
      res.status(502).json({
        error: json.errors?.message || json.data?.message || 'ایجاد لینک پرداخت در درگاه ناموفق بود.',
      });
    } catch {
      res.status(502).json({ error: 'ارتباط با سرور درگاه پرداخت برقرار نشد.' });
    }
  });

  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    const schema = z.object({
      authority: z.string().min(8).max(120),
      amountToman: z.number().int().min(1000).max(500000000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات تأیید پرداخت نامعتبر است.' });
      return;
    }
    const merchantId = process.env.ZARINPAL_MERCHANT_ID?.trim();
    if (!merchantId) {
      res.status(400).json({ error: 'کد مرچنت درگاه (ZARINPAL_MERCHANT_ID) تنظیم نشده است.' });
      return;
    }
    const { verifyUrl } = getZarinpalEndpoints();
    try {
      const response = await fetch(verifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          merchant_id: merchantId,
          amount: parsed.data.amountToman,
          authority: parsed.data.authority,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const json = (await response.json()) as {
        data?: { code?: number; ref_id?: number; message?: string; card_pan?: string };
        errors?: { message?: string };
      };
      if (json.data?.code === 100 || json.data?.code === 101) {
        res.json({
          verified: true,
          code: json.data.code,
          refId: String(json.data.ref_id || ''),
          cardPan: json.data.card_pan || '',
        });
        return;
      }
      res.json({
        verified: false,
        code: json.data?.code || 0,
        error: json.errors?.message || json.data?.message || 'تراکنش توسط درگاه تأیید نشد.',
      });
    } catch {
      res.status(502).json({ error: 'عدم دسترسی به سرور تأیید پرداخت زرین‌پال.' });
    }
  });

  // --- Server-Side Gemini AI Endpoints ---
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const schema = z.object({
      prompt: z.string().min(1).max(4000),
      context: z.string().max(2000).optional(),
      systemTone: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'متن پرسش نامعتبر است.' });
      return;
    }
    try {
      const systemInstruction = [
        'شما دستیار هوشمند و دقیق یک دفتر کافی‌نت و پیشخوان خدمات الکترونیک در ایران هستید.',
        'تمام پاسخ‌ها را به زبان فارسی روان، محترمانه، کاربردی و ساختاریافته بنویسید.',
        'در راهنمایی ثبت‌نام‌ها، مالیات، ثنا، وام ازدواج، خودرو، اظهارنامه و نامه‌نگاری اداری، مدارک لازم و مراحل دقیق را فهرست کنید.',
        'از بیان ادعاهای ساختگی یا دادن مشاوره حقوقی قطعی پرهیز کنید.',
        parsed.data.systemTone ? `لحن دلخواه دفتر: ${parsed.data.systemTone}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const inputText = parsed.data.context
        ? `اطلاعات پرونده/زمینه:\n${parsed.data.context}\n\nدرخواست:\n${parsed.data.prompt}`
        : parsed.data.prompt;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      res.json({ text: interaction.output_text || 'پاسخی دریافت نشد.' });
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/reply-draft', async (req: Request, res: Response) => {
    const schema = z.object({
      customerName: z.string().max(120),
      customerMessage: z.string().min(1).max(2000),
      orderTitle: z.string().max(120).optional(),
      orderStatus: z.string().max(60).optional(),
      trackingCode: z.string().max(32).optional(),
      missingDocs: z.array(z.string().max(100)).max(10).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات لازم برای تولید پیش‌نویس کامل نیست.' });
      return;
    }
    try {
      const details = [
        `نام مشتری: ${parsed.data.customerName}`,
        parsed.data.orderTitle ? `خدمت: ${parsed.data.orderTitle}` : '',
        parsed.data.trackingCode ? `کد پیگیری: ${parsed.data.trackingCode}` : '',
        parsed.data.orderStatus ? `وضعیت فعلی: ${parsed.data.orderStatus}` : '',
        parsed.data.missingDocs?.length ? `مدارک مورد نیاز: ${parsed.data.missingDocs.join('، ')}` : '',
        `پیام مشتری: ${parsed.data.customerMessage}`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `یک پاسخ کوتاه، صمیمی، رسمی و آماده ارسال در پیام‌رسان بله برای این مشتری بنویس:\n${details}`,
        system_instruction:
          'فقط متن نهایی پیام قابل ارسال در بله را بنویس. بدون توضیح اضافه، بدون ایموجی افراطی و کاملاً حرفه‌ای.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      res.json({ draft: interaction.output_text || '' });
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/analyze-document', async (req: Request, res: Response) => {
    const schema = z.object({
      fileId: z.string().min(4).max(120).optional(),
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']).optional(),
      base64Data: z.string().max(12_000_000).optional(),
      expectedDoc: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات فایل برای بررسی هوشمند نامعتبر است.' });
      return;
    }

    let base64 = parsed.data.base64Data || '';
    let mimeType = parsed.data.mimeType || 'image/jpeg';

    if (parsed.data.fileId) {
      const safePath = resolveSafeUploadPath(parsed.data.fileId);
      if (!safePath || !fs.existsSync(safePath)) {
        res.status(404).json({ error: 'فایل مدرک روی سرور یافت نشد.' });
        return;
      }
      base64 = fs.readFileSync(safePath).toString('base64');
      const ext = path.extname(safePath).toLowerCase();
      mimeType = ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    }

    if (!base64) {
      res.status(400).json({ error: 'فایل یا تصویر مدرک ارسال نشده است.' });
      return;
    }

    try {
      const isPdf = mimeType === 'application/pdf';
      const prompt = parsed.data.expectedDoc
        ? `این تصویر/سند را بررسی کن. انتظار می‌رود مدرک «${parsed.data.expectedDoc}» باشد. نوع واقعی مدرک، میزان وضوح و خوانایی، نواقص احتمالی (بریدگی، تاری، ناقص بودن) و تایید یا نیاز به ارسال مجدد را کوتاه و فارسی گزارش بده.`
        : 'این تصویر/سند را به عنوان کارشناس کافی‌نت بررسی کن. نوع مدرک، وضوح و خوانایی، کامل بودن اطلاعات و اینکه آیا برای ثبت‌نام اینترنتی مناسب است را کوتاه و فارسی بنویس.';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          isPdf
            ? { type: 'document', mime_type: 'application/pdf', data: base64 }
            : { type: 'image', mime_type: mimeType, data: base64 },
          { type: 'text', text: prompt },
        ],
        system_instruction:
          'مدرک را فقط از نظر نوع، کیفیت تصویر و کامل بودن بررسی کن. برای حفظ حریم خصوصی، اطلاعات محرمانه کامل مثل کد ملی یا شماره کارت را عیناً تکرار نکن و فقط خلاصه تأییدیه بده.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      res.json({ summary: interaction.output_text || 'نتیجه‌ای دریافت نشد.' });
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/classify-request', async (req: Request, res: Response) => {
    const schema = z.object({
      requestText: z.string().min(3).max(1500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'متن درخواست کوتاه است.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `درخواست مشتری کافی‌نت: «${parsed.data.requestText}». آن را دسته‌بندی کن و مدارک لازم را استخراج کن.`,
        system_instruction: 'دقیقاً مطابق ساختار JSON خروجی فارسی برگردان.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestedTitle: { type: 'string' },
              category: {
                type: 'string',
                enum: ['ثبت‌نام', 'مالیات و بیمه', 'قضایی و اداری', 'دانشجویی و کنکور', 'خودرو و مسکن', 'تایپ و طراحی'],
              },
              estimatedPriceToman: { type: 'integer' },
              requiredDocs: { type: 'array', items: { type: 'string' } },
              operatorSteps: { type: 'array', items: { type: 'string' } },
            },
            required: ['suggestedTitle', 'category', 'estimatedPriceToman', 'requiredDocs', 'operatorSteps'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      res.json(JSON.parse(rawJson));
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // --- Multer / Express Error Handler ---
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'حجم فایل بیشتر از حد مجاز (۱۰ مگابایت) است.' });
      return;
    }
    res.status(400).json({ error: err.message || 'خطای پردازش درخواست.' });
  });

  // --- Vite Dev Middleware or Static Production Build ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CafenetYar server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
