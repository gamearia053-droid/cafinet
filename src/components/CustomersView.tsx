import { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatNumberFa, formatToman, type CustomerRecord } from '../types';

interface Props {
  customers: CustomerRecord[];
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const EMPTY_FORM = {
  fullName: '',
  phone: '',
  nationalCode: '',
  baleChatId: '',
  baleUsername: '',
  notes: '',
};

export function CustomersView({ customers, onNotify }: Props) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      (c.nationalCode || '').includes(q) ||
      (c.baleUsername || '').toLowerCase().includes(q)
    );
  });

  function openNew() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(c: CustomerRecord) {
    setEditing(c);
    setForm({
      fullName: c.fullName,
      phone: c.phone,
      nationalCode: c.nationalCode || '',
      baleChatId: c.baleChatId || '',
      baleUsername: c.baleUsername || '',
      notes: c.notes || '',
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (form.fullName.trim().length < 2 || form.phone.trim().length < 7) {
      onNotify('نام کامل و شماره تماس معتبر الزامی است.', 'err');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim().slice(0, 120),
        phone: form.phone.trim().slice(0, 20),
        nationalCode: form.nationalCode.trim().slice(0, 10),
        baleChatId: form.baleChatId.trim().slice(0, 40),
        baleUsername: form.baleUsername.trim().slice(0, 80),
        notes: form.notes.trim().slice(0, 500),
      };
      if (editing) {
        await updateDoc(doc(db, 'customers', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        onNotify('اطلاعات مشتری ویرایش شد.');
      } else {
        await addDoc(collection(db, 'customers'), {
          ...payload,
          totalOrders: 0,
          totalSpent: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify('مشتری جدید ذخیره شد.');
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'customers');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: CustomerRecord) {
    try {
      await deleteDoc(doc(db, 'customers', c.id));
      onNotify(`پرونده «${c.fullName}» حذف شد.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${c.id}`);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="جستجو بر اساس نام، شماره تماس، کد ملی یا آیدی بله..."
          className="w-full sm:w-80 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
        />
        <button
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          مشتری جدید
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-600">
            {customers.length === 0 ? 'هنوز پرونده مشتری ثبت نشده است.' : 'مشتری مطابق با جستجو یافت نشد.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                  <th className="py-3 px-4 text-right font-medium">نام مشتری</th>
                  <th className="py-3 px-4 text-right font-medium">شماره تماس</th>
                  <th className="py-3 px-4 text-right font-medium">کد ملی</th>
                  <th className="py-3 px-4 text-right font-medium">شناسه بله</th>
                  <th className="py-3 px-4 text-center font-medium">تعداد سفارش</th>
                  <th className="py-3 px-4 text-left font-medium">جمع پرداختی</th>
                  <th className="py-3 px-4 text-left font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 font-medium text-slate-900">{c.fullName}</td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-700 tabular-nums">{c.phone}</td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600 tabular-nums">
                      {c.nationalCode || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                      {c.baleUsername ? `@${c.baleUsername}` : c.baleChatId || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-center text-xs text-slate-700 tabular-nums">
                      {formatNumberFa(c.totalOrders)}
                    </td>
                    <td className="py-3.5 px-4 text-left text-xs font-medium text-slate-900 tabular-nums">
                      {formatToman(c.totalSpent)}
                    </td>
                    <td className="py-3.5 px-4 text-left whitespace-nowrap">
                      <button
                        onClick={() => openEdit(c)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'ویرایش پرونده مشتری' : 'افزودن مشتری جدید'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">نام و نام خانوادگی</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">شماره همراه</label>
                  <input
                    required
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">کد ملی</label>
                  <input
                    dir="ltr"
                    maxLength={10}
                    value={form.nationalCode}
                    onChange={(e) => setForm({ ...form, nationalCode: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">شناسه چت بله</label>
                  <input
                    dir="ltr"
                    value={form.baleChatId}
                    onChange={(e) => setForm({ ...form, baleChatId: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">نام کاربری بله</label>
                  <input
                    dir="ltr"
                    value={form.baleUsername}
                    onChange={(e) => setForm({ ...form, baleUsername: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">یادداشت داخلی</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
                />
              </div>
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
                  {saving ? 'در حال ذخیره...' : 'ذخیره'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
