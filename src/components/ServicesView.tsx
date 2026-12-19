import { useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { ExternalLink, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatNumberFa,
  formatToman,
  SERVICE_CATEGORIES,
  safeHttpsUrl,
  type ServiceCategory,
  type ServiceItem,
} from '../types';

interface Props {
  services: ServiceItem[];
  onSeedStarterServices: () => Promise<void>;
  seeding: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const EMPTY_FORM = {
  title: '',
  category: 'ثبت‌نام' as ServiceCategory,
  description: '',
  price: 100000,
  estimatedMinutes: 20,
  requiredDocsText: 'کارت ملی هوشمند\nکد پستی',
  portalUrl: '',
  active: true,
};

export function ServicesView({ services, onSeedStarterServices, seeding, onNotify }: Props) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ServiceCategory>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const filtered = services.filter((s) => {
    const matchesCat = categoryFilter === 'all' || s.category === categoryFilter;
    const matchesText =
      !search.trim() ||
      s.title.toLowerCase().includes(search.trim().toLowerCase()) ||
      (s.description || '').toLowerCase().includes(search.trim().toLowerCase());
    return matchesCat && matchesText;
  });

  function openNew() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(item: ServiceItem) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      category: item.category,
      description: item.description || '',
      price: item.price,
      estimatedMinutes: item.estimatedMinutes || 20,
      requiredDocsText: (item.requiredDocs || []).join('\n'),
      portalUrl: item.portalUrl || '',
      active: item.active,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (form.title.trim().length < 2) {
      onNotify('نام خدمت باید حداقل ۲ حرف باشد.', 'err');
      return;
    }
    const docsList = form.requiredDocsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 10);

    const payload = {
      title: form.title.trim().slice(0, 120),
      category: form.category,
      description: form.description.trim().slice(0, 600),
      price: Math.max(0, Math.round(Number(form.price) || 0)),
      estimatedMinutes: Math.max(1, Math.min(10080, Math.round(Number(form.estimatedMinutes) || 20))),
      requiredDocs: docsList,
      portalUrl: form.portalUrl.trim().slice(0, 300),
      active: form.active,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'services', editingId), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        onNotify('اطلاعات خدمت با موفقیت به‌روزرسانی شد.');
      } else {
        await addDoc(collection(db, 'services'), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify('خدمت جدید به کاتالوگ اضافه شد.');
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, 'services');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: ServiceItem) {
    try {
      await deleteDoc(doc(db, 'services', item.id));
      onNotify(`خدمت «${item.title}» حذف شد.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `services/${item.id}`);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در خدمات..."
            className="w-60 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ServiceCategory)}
            className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-teal-600"
          >
            <option value="all">همه دسته‌ها</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {services.length === 0 && (
            <button
              onClick={onSeedStarterServices}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              افزودن خدمات آماده
            </button>
          )}
          <button
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            خدمت جدید
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-slate-600 mb-4">
              {services.length === 0
                ? 'کاتالوگ خدمات خالی است. می‌توانید خدمات آماده کافی‌نت را اضافه کنید یا خدمت جدید بسازید.'
                : 'خدمتی با این فیلتر یافت نشد.'}
            </p>
            <button
              onClick={services.length === 0 ? onSeedStarterServices : openNew}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              {services.length === 0 ? 'بارگذاری ۸ خدمت استاندارد' : 'ثبت خدمت جدید'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                  <th className="py-3 px-4 text-right font-medium">عنوان خدمت</th>
                  <th className="py-3 px-4 text-right font-medium">دسته‌بندی</th>
                  <th className="py-3 px-4 text-right font-medium">مدارک لازم</th>
                  <th className="py-3 px-4 text-center font-medium">زمان تقریبی</th>
                  <th className="py-3 px-4 text-left font-medium">تعرفه</th>
                  <th className="py-3 px-4 text-center font-medium">وضعیت</th>
                  <th className="py-3 px-4 text-left font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const safeLink = safeHttpsUrl(item.portalUrl);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">{item.title}</div>
                        {item.description && (
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {item.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-[220px] truncate">
                        {(item.requiredDocs || []).length > 0
                          ? item.requiredDocs!.join(' · ')
                          : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-center text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatNumberFa(item.estimatedMinutes || 20)} دقیقه
                      </td>
                      <td className="py-3.5 px-4 text-left text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatToman(item.price)}
                      </td>
                      <td className="py-3.5 px-4 text-center text-xs whitespace-nowrap">
                        <span className={item.active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                          {item.active ? 'فعال' : 'غیرفعال'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="باز کردن سامانه"
                              className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 hover:bg-slate-100"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            onClick={() => openEdit(item)}
                            title="ویرایش"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(item)}
                            title="حذف"
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editingId ? 'ویرایش خدمت' : 'ثبت خدمت جدید'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">عنوان خدمت</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">دسته‌بندی</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                  >
                    {SERVICE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">تعرفه (تومان)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">زمان تقریبی (دقیقه)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.estimatedMinutes}
                    onChange={(e) => setForm({ ...form, estimatedMinutes: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">لینک سامانه (اختیاری)</label>
                  <input
                    type="url"
                    dir="ltr"
                    placeholder="https://..."
                    value={form.portalUrl}
                    onChange={(e) => setForm({ ...form, portalUrl: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">توضیح کوتاه</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  مدارک مورد نیاز (هر مدرک در یک خط، حداکثر ۱۰ مورد)
                </label>
                <textarea
                  rows={3}
                  value={form.requiredDocsText}
                  onChange={(e) => setForm({ ...form, requiredDocsText: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="w-4 h-4 accent-teal-700"
                />
                نمایش در پورتال آنلاین مشتریان
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
                >
                  {saving ? 'در حال ذخیره...' : 'ذخیره خدمت'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
