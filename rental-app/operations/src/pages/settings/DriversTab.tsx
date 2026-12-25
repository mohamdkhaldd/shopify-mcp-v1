import { FormEvent, useEffect, useState } from "react";
import Icon from "../../components/Icon";
import { employeesApi } from "../../api/client";
import { Driver, WageType } from "../../api/types";
import { useUndo } from "../../context/UndoContext";

function EditRow({ item, onSaved, onCancel }: { item: Driver; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(item.name);
  const [wageType, setWageType] = useState<WageType>(item.wage_type);
  const [rate, setRate] = useState(String(item.rate));
  const [fixedSalary, setFixedSalary] = useState(item.fixed_salary);
  const [effectiveMonth, setEffectiveMonth] = useState(new Date().toISOString().slice(0, 7));
  const [allowance, setAllowance] = useState(item.allowance ? String(item.allowance) : "");
  const [allowanceNote, setAllowanceNote] = useState(item.allowance_note ?? "");
  const { pushUndo } = useUndo();

  async function save(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    const rateValue = Number(rate);
    if (!trimmed || !rateValue) return;
    const previous = { name: item.name, wage_type: item.wage_type, rate: item.rate, fixed_salary: item.fixed_salary, allowance: item.allowance ?? 0, allowance_note: item.allowance_note ?? null };
    await employeesApi.update(
      item.id,
      { name: trimmed, wage_type: wageType, rate: rateValue, fixed_salary: wageType === "monthly" && fixedSalary, allowance: Number(allowance) || 0, allowance_note: allowanceNote || null },
      effectiveMonth
    );
    onSaved();
    pushUndo(`اتغيرت بيانات "${item.name}"`, async () => {
      await employeesApi.update(item.id, previous, effectiveMonth);
      onSaved();
    });
  }

  return (
    <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-4 gap-2 py-2.5">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
      <select
        value={wageType}
        onChange={(e) => setWageType(e.target.value as WageType)}
        className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        <option value="daily">أجر يومي</option>
        <option value="monthly">مرتب شهري</option>
      </select>
      <div className="flex gap-2">
        <input
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          type="number"
          min="0"
          step="any"
          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button
          type="submit"
          className="shrink-0 bg-primary text-white rounded-xl px-3 py-2 text-sm font-semibold hover:bg-primary-dark transition-colors"
        >
          حفظ
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 text-xs text-slate-500 hover:text-slate-700 font-semibold px-2"
        >
          إلغاء
        </button>
      </div>
      <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-500">
        بدل شهري فوق المرتب
        <input type="number" min="0" step="any" value={allowance} onChange={(e) => setAllowance(e.target.value)} placeholder="مثلاً 1000" className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
      </label>
      <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-500">
        بدل إيه
        <input value={allowanceNote} onChange={(e) => setAllowanceNote(e.target.value)} placeholder="مواصلات" className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
      </label>
      <label className="sm:col-span-4 flex items-center gap-2 text-xs text-slate-500">
        ساري من شهر
        <input
          type="month"
          value={effectiveMonth}
          onChange={(e) => setEffectiveMonth(e.target.value)}
          className="rounded-xl border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <span className="text-slate-400">— الشهور اللي فاتت بتفضل محسوبة بالقيم القديمة</span>
      </label>
      {wageType === "monthly" && (
        <label className="sm:col-span-4 flex items-center gap-2 text-xs text-slate-500">
          <input
            type="checkbox"
            checked={fixedSalary}
            onChange={(e) => setFixedSalary(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          مرتب ثابت مهما حصل (مش مرتبط بحضوره في السركي — زي المكنيكي)
        </label>
      )}
    </form>
  );
}

export default function DriversTab() {
  const [items, setItems] = useState<Driver[]>([]);
  const [name, setName] = useState("");
  const [wageType, setWageType] = useState<WageType>("daily");
  const [rate, setRate] = useState("");
  const [fixedSalary, setFixedSalary] = useState(false);
  const [allowance, setAllowance] = useState("");
  const [allowanceNote, setAllowanceNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const { pushUndo } = useUndo();

  const refresh = () => employeesApi.list().then(setItems);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    const rateValue = Number(rate);
    if (!trimmed || !rateValue) return;
    await employeesApi.create({
      name: trimmed,
      wage_type: wageType,
      rate: rateValue,
      fixed_salary: wageType === "monthly" && fixedSalary,
      allowance: Number(allowance) || 0,
      allowance_note: allowanceNote || null,
    });
    setAllowance("");
    setAllowanceNote("");
    setName("");
    setRate("");
    setFixedSalary(false);
    await refresh();
  }

  async function handleDelete(id: number) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    await employeesApi.remove(id);
    await refresh();
    pushUndo(`اتمسح "${item.name}"`, async () => {
      await employeesApi.create({
        name: item.name,
        wage_type: item.wage_type,
        rate: item.rate,
        fixed_salary: item.fixed_salary,
        allowance: item.allowance,
        allowance_note: item.allowance_note,
      });
      await refresh();
    });
  }

  async function handleSaved() {
    setEditingId(null);
    await refresh();
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-800 mb-1">السائقين والموظفين</h2>
      <p className="text-xs text-slate-400 mb-4">
        عايز تزود مرتب حد أو تغيّر نوع أجره من يومي لشهري؟ دوس "تعديل" جنب اسمه وغيّر اللي محتاج — مش محتاج
        تحذفه وتضيفه من الأول، ومش محتاج تدخل نفس البيانات كل شهر. أي تعديل بيسري من الشهر اللي تختاره
        بس، والشهور اللي فاتت بتفضل محسوبة صح بالقيم اللي كانت سارية فيها.
      </p>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم السائق أو الموظف"
          className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <select
          value={wageType}
          onChange={(e) => setWageType(e.target.value as WageType)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          <option value="daily">أجر يومي</option>
          <option value="monthly">مرتب شهري</option>
        </select>
        <div className="flex gap-2">
          <input
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            type="number"
            min="0"
            step="any"
            placeholder={wageType === "daily" ? "اليومية" : "المرتب"}
            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            className="shrink-0 bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark transition-colors"
          >
            إضافة
          </button>
        </div>
        <input type="number" min="0" step="any" value={allowance} onChange={(e) => setAllowance(e.target.value)} placeholder="بدل شهري (اختياري)" className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
        <input value={allowanceNote} onChange={(e) => setAllowanceNote(e.target.value)} placeholder="بدل إيه؟ (مواصلات…)" className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
      </form>

      {wageType === "monthly" && (
        <label className="flex items-center gap-2 text-xs text-slate-500 mb-5">
          <input
            type="checkbox"
            checked={fixedSalary}
            onChange={(e) => setFixedSalary(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          مرتب ثابت مهما حصل (مش مرتبط بحضوره في السركي — زي المكنيكي)
        </label>
      )}
      {wageType !== "monthly" && <div className="mb-5" />}

      {loading ? (
        <div className="text-sm text-slate-400">جاري التحميل...</div>
      ) : items.length === 0 ? (
        <div className="text-sm text-slate-400">لسه مفيش سائقين أو موظفين مسجلين.</div>
      ) : (
        <ul className="divide-y divide-slate-50">
          {items.map((item) =>
            editingId === item.id ? (
              <li key={item.id}>
                <EditRow item={item} onSaved={handleSaved} onCancel={() => setEditingId(null)} />
              </li>
            ) : (
              <li key={item.id} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-primary-light text-primary flex items-center justify-center">
                    <Icon name="salaries" className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-700">{item.name}</div>
                    <div className="text-xs text-slate-400">
                      {item.wage_type === "daily" ? "يومي" : "شهري"} — {item.rate.toLocaleString("en-US")} ج.م
                      {item.wage_type === "monthly" && item.fixed_salary && " — مرتب ثابت مهما حصل"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setEditingId(item.id)}
                    className="text-xs text-primary hover:text-primary-dark font-semibold"
                  >
                    تعديل
                  </button>
                  <button
                    onClick={() => handleDelete(item.id)}
                    className="text-xs text-rose-500 hover:text-rose-700 font-semibold"
                  >
                    حذف
                  </button>
                </div>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}
