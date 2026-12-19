import { useMemo, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Download, RefreshCw, Send, Sparkles, UserPlus, Webhook } from 'lucide-react';
import baleBotWorkflowImg from '../assets/images/bale_bot_workflow_1797677282081.jpg';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatJalaliDate,
  type BaleInboxEvent,
  type BotLogEntry,
  type IntegrationStatus,
} from '../types';

interface Props {
  botLogs: BotLogEntry[];
  integrations: IntegrationStatus | null;
  onConvertToOrder: (payload: {
    customerName: string;
    baleChatId: string;
    source: 'bale';
    notes: string;
  }) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

export function BaleBotView({ botLogs, integrations, onConvertToOrder, onNotify }: Props) {
  const [selectedChatId, setSelectedChatId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [botInfo, setBotInfo] = useState<{ username?: string; first_name?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const threads = useMemo(() => {
    const map = new Map<string, { chatId: string; senderName: string; username?: string; messages: BotLogEntry[] }>();
    for (const entry of botLogs) {
      if (!map.has(entry.chatId)) {
        map.set(entry.chatId, {
          chatId: entry.chatId,
          senderName: entry.senderName,
          username: entry.username,
          messages: [],
        });
      }
      map.get(entry.chatId)!.messages.push(entry);
    }
    return Array.from(map.values());
  }, [botLogs]);

  const activeThread = threads.find((t) => t.chatId === selectedChatId) || threads[0] || null;

  async function saveEventsToFirestore(events: BaleInboxEvent[]) {
    for (const ev of events) {
      try {
        await addDoc(collection(db, 'botLogs'), {
          chatId: ev.chatId,
          senderName: ev.senderName,
          username: ev.username || '',
          direction: 'in',
          messageType: ev.messageType,
          text: ev.text || '',
          fileId: ev.fileId || '',
          fileName: ev.fileName || '',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'botLogs');
      }
    }
    if (events.length > 0) {
      await fetch('/api/bale/inbox/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updateIds: events.map((e) => e.updateId) }),
      }).catch(() => {});
    }
  }

  async function handleTestBot() {
    setBusy('test');
    try {
      const resp = await fetch('/api/bale/me');
      const data = (await resp.json()) as { ok?: boolean; bot?: { username?: string; first_name?: string }; error?: string };
      if (!resp.ok || !data.ok) {
        onNotify(data.error || 'بررسی اتصال ربات ناموفق بود.', 'err');
        return;
      }
      setBotInfo(data.bot || null);
      onNotify(`اتصال با ربات @${data.bot?.username || ''} برقرار است.`);
    } catch {
      onNotify('خطا در برقراری ارتباط با سرور.', 'err');
    } finally {
      setBusy(null);
    }
  }

  async function handleSetWebhook() {
    setBusy('webhook');
    try {
      const resp = await fetch('/api/bale/set-webhook', { method: 'POST' });
      const data = (await resp.json()) as { ok?: boolean; webhookUrl?: string; error?: string };
      if (!resp.ok || !data.ok) {
        onNotify(data.error || 'ثبت وب‌هوک ناموفق بود.', 'err');
        return;
      }
      onNotify(`وب‌هوک بله روی ${data.webhookUrl} ثبت شد.`);
    } catch {
      onNotify('خطا در ثبت وب‌هوک بله.', 'err');
    } finally {
      setBusy(null);
    }
  }

  async function handleSyncUpdates() {
    setBusy('sync');
    try {
      // First pull any queued webhook updates
      const inboxResp = await fetch('/api/bale/inbox');
      const inboxData = (await inboxResp.json()) as { events?: BaleInboxEvent[] };
      let totalSynced = 0;
      if (inboxData.events?.length) {
        await saveEventsToFirestore(inboxData.events);
        totalSynced += inboxData.events.length;
      }

      // Then poll Bale API directly if configured
      if (integrations?.baleConfigured) {
        const pollResp = await fetch('/api/bale/poll', { method: 'POST' });
        const pollData = (await pollResp.json()) as { ok?: boolean; events?: BaleInboxEvent[]; error?: string };
        if (pollResp.ok && pollData.ok && pollData.events?.length) {
          await saveEventsToFirestore(pollData.events);
          totalSynced += pollData.events.length;
        }
      }

      onNotify(totalSynced > 0 ? `${totalSynced} پیام جدید از بله دریافت و ذخیره شد.` : 'پیام جدیدی دریافت نشد.');
    } catch {
      onNotify('خطا در همگام‌سازی پیام‌های بله.', 'err');
    } finally {
      setBusy(null);
    }
  }

  async function handleAIDraft() {
    if (!activeThread) return;
    const lastIncoming = [...activeThread.messages].find((m) => m.direction === 'in');
    if (!lastIncoming) return;
    setBusy('ai');
    try {
      const resp = await fetch('/api/ai/reply-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: activeThread.senderName,
          customerMessage: lastIncoming.text,
        }),
      });
      const data = (await resp.json()) as { draft?: string; error?: string };
      if (!resp.ok || !data.draft) {
        onNotify(data.error || 'تولید پیش‌نویس هوشمند ناموفق بود.', 'err');
        return;
      }
      setReplyText(data.draft);
    } catch {
      onNotify('خطا در ارتباط با هوش مصنوعی.', 'err');
    } finally {
      setBusy(null);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setBusy('send');
    try {
      const resp = await fetch('/api/bale/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: activeThread.chatId,
          text: replyText.trim(),
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        onNotify(data.error || 'ارسال پیام ناموفق بود.', 'err');
        return;
      }
      await addDoc(collection(db, 'botLogs'), {
        chatId: activeThread.chatId,
        senderName: activeThread.senderName,
        username: activeThread.username || '',
        direction: 'out',
        messageType: 'text',
        text: replyText.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
      });
      setReplyText('');
      onNotify('پاسخ برای مشتری در پیام‌رسان بله ارسال شد.');
    } catch {
      onNotify('خطا در ارسال پیام.', 'err');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2 p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">اتصال مستقیم به ربات پیام‌رسان بله</h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed max-w-2xl">
              مشتریان مدارک و درخواست‌های خود را در ربات بله ارسال می‌کنند؛ پیام‌ها و فایل‌ها مستقیماً در این میز کار دریافت، با هوش مصنوعی پاسخ‌دهی و به سفارش و فاکتور رسمی تبدیل می‌شوند.
            </p>
            <div className="mt-3 text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                وضعیت توکن سرور:{' '}
                <strong className={integrations?.baleConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {integrations?.baleConfigured ? 'متصل و تنظیم‌شده' : 'تنظیم‌نشده (BALE_BOT_TOKEN)'}
                </strong>
              </span>
              {botInfo?.username && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono">@{botInfo.username}</span>
                </>
              )}
              <span className="text-slate-300">·</span>
              <span className="font-mono truncate max-w-xs" dir="ltr">
                {integrations?.webhookUrl || '/api/bale/webhook'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleTestBot}
              disabled={busy === 'test'}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {busy === 'test' ? 'در حال بررسی...' : 'تست اتصال ربات'}
            </button>
            <button
              onClick={handleSyncUpdates}
              disabled={busy === 'sync'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy === 'sync' ? 'animate-spin' : ''}`} />
              دریافت پیام‌های جدید
            </button>
            <button
              onClick={handleSetWebhook}
              disabled={busy === 'webhook'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              <Webhook className="w-3.5 h-3.5" />
              فعال‌سازی وب‌هوک آنلاین
            </button>
          </div>
        </div>
        <div className="hidden lg:block bg-slate-100 relative min-h-[190px]">
          <img
            src={baleBotWorkflowImg}
            alt="گردش کار دریافت مدارک از ربات بله"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Inbox Split View */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-3 min-h-[460px]">
        <div className="border-b lg:border-b-0 lg:border-l border-slate-200 divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
          <div className="px-4 py-3 bg-slate-50 text-xs font-semibold text-slate-600">
            گفتگوهای دریافتی ({threads.length})
          </div>
          {threads.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 leading-relaxed">
              هنوز پیامی از ربات بله همگام‌سازی نشده است. پس از تنظیم توکن <span className="font-mono">BALE_BOT_TOKEN</span> در بخش Settings &gt; Secrets، دکمه «دریافت پیام‌های جدید» را بزنید.
            </div>
          ) : (
            threads.map((t) => {
              const last = t.messages[0];
              const isActive = activeThread?.chatId === t.chatId;
              return (
                <button
                  key={t.chatId}
                  onClick={() => setSelectedChatId(t.chatId)}
                  className={`w-full text-right px-4 py-3.5 transition-colors ${
                    isActive ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 truncate">{t.senderName}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatJalaliDate(last?.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-1">{last?.text}</p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-2 flex flex-col">
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-500">
              یک گفتگو را از فهرست انتخاب کنید.
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{activeThread.senderName}</div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    chatId: {activeThread.chatId}
                    {activeThread.username ? ` · @${activeThread.username}` : ''}
                  </div>
                </div>
                <button
                  onClick={() =>
                    onConvertToOrder({
                      customerName: activeThread.senderName,
                      baleChatId: activeThread.chatId,
                      source: 'bale',
                      notes: activeThread.messages
                        .filter((m) => m.direction === 'in')
                        .slice(0, 3)
                        .map((m) => m.text)
                        .join('\n'),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  تبدیل به سفارش
                </button>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[320px] bg-slate-50/50">
                {[...activeThread.messages].reverse().map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.direction === 'out' ? 'justify-start' : 'justify-end'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm leading-relaxed border ${
                        m.direction === 'out'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-900 border-slate-200'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.text}</p>
                      {m.fileId && (
                        <a
                          href={`/api/bale/file/${encodeURIComponent(m.fileId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`mt-2 inline-flex items-center gap-1 text-xs underline ${
                            m.direction === 'out' ? 'text-teal-100' : 'text-teal-700'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          دریافت فایل مدرک ({m.fileName || 'مدرک'})
                        </a>
                      )}
                      <div
                        className={`mt-1 text-[10px] tabular-nums ${
                          m.direction === 'out' ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        {formatJalaliDate(m.createdAt, true)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendReply} className="p-4 border-t border-slate-200 bg-white space-y-2">
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="پاسخ خود را بنویسید یا از هوش مصنوعی کمک بگیرید..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleAIDraft}
                    disabled={busy === 'ai'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                    {busy === 'ai' ? 'در حال نگارش...' : 'پیشنهاد پاسخ هوشمند'}
                  </button>
                  <button
                    type="submit"
                    disabled={busy === 'send' || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    ارسال در بله
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
