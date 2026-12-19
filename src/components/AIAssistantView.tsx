import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Copy, FileSearch, Plus, Send, Sparkles, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatToman, type ServiceCategory, type ShopSettings } from '../types';

interface Props {
  settings: ShopSettings;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface ClassifiedResult {
  suggestedTitle: string;
  category: ServiceCategory;
  estimatedPriceToman: number;
  requiredDocs: string[];
  operatorSteps: string[];
}

const QUICK_PROMPTS = [
  'یک نامه اداری محترمانه برای درخواست تمدید مهلت ارسال مدارک بنویس.',
  'مراحل و مدارک لازم برای ثبت‌نام سامانه ثنا و گرفتن ابلاغیه چیست؟',
  'متن پیام کوتاه بله برای یادآوری تکمیل مدارک ناقص به مشتری بنویس.',
];

export function AIAssistantView({ settings, onNotify }: Props) {
  const [tab, setTab] = useState<'chat' | 'classify' | 'doc'>('chat');

  // Chat state
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [chatBusy, setChatBusy] = useState(false);

  // Classifier state
  const [reqText, setReqText] = useState('');
  const [classified, setClassified] = useState<ClassifiedResult | null>(null);
  const [classifyBusy, setClassifyBusy] = useState(false);

  // Document analyzer state
  const [docSummary, setDocSummary] = useState('');
  const [expectedDoc, setExpectedDoc] = useState('کارت ملی هوشمند');
  const [docBusy, setDocBusy] = useState(false);

  async function handleSendChat(textToSend?: string) {
    const clean = (textToSend ?? prompt).trim();
    if (!clean) return;
    setChatBusy(true);
    setTurns((prev) => [...prev, { role: 'user', text: clean }]);
    setPrompt('');
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          systemTone: settings.aiSystemTone,
        }),
      });
      const data = (await resp.json()) as { text?: string; error?: string };
      if (!resp.ok) {
        onNotify(data.error || 'پاسخ هوش مصنوعی دریافت نشد.', 'err');
        return;
      }
      setTurns((prev) => [...prev, { role: 'assistant', text: data.text || '' }]);
    } catch {
      onNotify('خطا در ارتباط با دستیار هوش مصنوعی.', 'err');
    } finally {
      setChatBusy(false);
    }
  }

  async function handleClassify(e: React.FormEvent) {
    e.preventDefault();
    if (reqText.trim().length < 3) return;
    setClassifyBusy(true);
    setClassified(null);
    try {
      const resp = await fetch('/api/ai/classify-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestText: reqText.trim() }),
      });
      const data = (await resp.json()) as ClassifiedResult & { error?: string };
      if (!resp.ok || !data.suggestedTitle) {
        onNotify(data.error || 'تحلیل درخواست ناموفق بود.', 'err');
        return;
      }
      setClassified(data);
    } catch {
      onNotify('خطا در ارتباط با سرور هوش مصنوعی.', 'err');
    } finally {
      setClassifyBusy(false);
    }
  }

  async function handleSaveClassifiedAsService() {
    if (!classified) return;
    try {
      await addDoc(collection(db, 'services'), {
        title: classified.suggestedTitle.slice(0, 120),
        category: classified.category,
        description: classified.operatorSteps.join(' — ').slice(0, 600),
        price: Math.max(0, Math.round(classified.estimatedPriceToman)),
        estimatedMinutes: 25,
        requiredDocs: classified.requiredDocs.slice(0, 10),
        portalUrl: '',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onNotify('خدمت پیشنهادی با موفقیت به کاتالوگ خدمات اضافه شد.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'services');
    }
  }

  async function handleAnalyzeFile(file: File) {
    setDocBusy(true);
    setDocSummary('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const upResp = await fetch('/api/uploads', { method: 'POST', body: formData });
      const upData = (await upResp.json()) as { fileId?: string; error?: string };
      if (!upResp.ok || !upData.fileId) {
        onNotify(upData.error || 'بارگذاری فایل ناموفق بود.', 'err');
        return;
      }
      const aiResp = await fetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: upData.fileId, expectedDoc }),
      });
      const aiData = (await aiResp.json()) as { summary?: string; error?: string };
      if (!aiResp.ok || !aiData.summary) {
        onNotify(aiData.error || 'تحلیل مدرک ناموفق بود.', 'err');
        return;
      }
      setDocSummary(aiData.summary);
    } catch {
      onNotify('خطا در بررسی هوشمند مدرک.', 'err');
    } finally {
      setDocBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          onClick={() => setTab('chat')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'chat' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          چت و نگارش اداری
        </button>
        <button
          onClick={() => setTab('classify')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'classify' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          تحلیلگر درخواست مشتری
        </button>
        <button
          onClick={() => setTab('doc')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'doc' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          بررسی هوشمند مدارک
        </button>
      </div>

      {tab === 'chat' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-h-[500px]">
          <div className="p-5 border-b border-slate-200 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => handleSendChat(q)}
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px] bg-slate-50/40">
            {turns.length === 0 ? (
              <div className="text-center py-12 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                هر سوالی درباره ثبت‌نام‌ها، مالیات، نامه‌نگاری رسمی یا پاسخ به مشتریان کافی‌نت دارید بنویسید.
              </div>
            ) : (
              turns.map((t, idx) => (
                <div key={idx} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed border ${
                      t.role === 'user'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-900 border-slate-200'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{t.text}</p>
                    {t.role === 'assistant' && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(t.text);
                          onNotify('متن در حافظه کپی شد.');
                        }}
                        className="mt-2 inline-flex items-center gap-1 text-xs text-teal-700 hover:text-teal-900"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        کپی متن
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-4 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="درخواست یا سوال خود را بنویسید..."
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={chatBusy || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              {chatBusy ? 'در حال پردازش...' : 'ارسال'}
            </button>
          </form>
        </div>
      )}

      {tab === 'classify' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleClassify} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">استخراج هوشمند نوع خدمت و مدارک</h3>
              <p className="text-xs text-slate-500 mt-1">
                متن پیام مشتری را وارد کنید تا هوش مصنوعی دسته‌بندی، مدارک لازم و تعرفه پیشنهادی را استخراج کند.
              </p>
            </div>
            <textarea
              rows={5}
              required
              value={reqText}
              onChange={(e) => setReqText(e.target.value)}
              placeholder="مثال: سلام، می‌خواستم برای تعویض پلاک ماشینم نوبت بگیرم و برگ سبز رو بفرستم..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={classifyBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {classifyBusy ? 'در حال تحلیل...' : 'تحلیل درخواست'}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            {!classified ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                نتیجه تحلیل ساختاریافته اینجا نمایش داده می‌شود.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-500">{classified.category}</div>
                    <h4 className="text-base font-semibold text-slate-900 mt-1">
                      {classified.suggestedTitle}
                    </h4>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs text-slate-500">تعرفه پیشنهادی</div>
                    <div className="text-sm font-bold text-teal-700 tabular-nums mt-0.5">
                      {formatToman(classified.estimatedPriceToman)}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-2">مدارک مورد نیاز</div>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pr-5">
                    {classified.requiredDocs.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-2">مراحل انجام توسط اپراتور</div>
                  <ol className="space-y-1.5 text-sm text-slate-700 list-decimal pr-5">
                    {classified.operatorSteps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                </div>

                <button
                  onClick={handleSaveClassifiedAsService}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن به کاتالوگ خدمات
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'doc' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="text-base font-semibold text-slate-900">بررسی کیفیت و خوانایی مدارک با هوش مصنوعی</h3>
            <p className="text-xs text-slate-500 mt-1">
              تصویر کارت ملی، شناسنامه، قبض یا فایل PDF را بارگذاری کنید تا از نظر وضوح، بریدگی و مطابقت بررسی شود.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">مدرک مورد انتظار</label>
            <input
              value={expectedDoc}
              onChange={(e) => setExpectedDoc(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-8 hover:border-teal-600 hover:bg-slate-50 transition-colors cursor-pointer">
            <Upload className="w-6 h-6 text-slate-400" />
            <span className="text-sm font-medium text-slate-700">
              {docBusy ? 'در حال بارگذاری و تحلیل هوشمند...' : 'انتخاب تصویر یا فایل PDF مدرک'}
            </span>
            <span className="text-xs text-slate-500">حداکثر ۱۰ مگابایت (JPG, PNG, WebP, PDF)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={docBusy}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleAnalyzeFile(file);
                e.target.value = '';
              }}
            />
          </label>
          {docSummary && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <FileSearch className="w-4 h-4" />
                گزارش بررسی هوشمند
              </div>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{docSummary}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
