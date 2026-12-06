import { FormEvent, Fragment, useEffect, useState } from "react";
import { EXPENSE_GROUPS, GROUP_COLORS } from "../../utils/expenseGroups";
import CategoryPicker, { resolveCategory } from "../../components/CategoryPicker";
import EditRowButton from "../../components/EditRowButton";
import { equipmentApi, expenseCategoriesApi, monthlyExpensesApi } from "../../api/client";
import { DriverSalaryBreakdownRow, ExpenseCategory, MonthlyExpense } from "../../api/types";
import { formatEGP } from "../../utils/format";
import { PAYMENT_METHODS, paymentMethodLabel } from "../../utils/paymentMethods";
import { daysInMonth } from "../../utils/months";

// المصروف بيتفلتر حسب الشهر المعروض، فلازم تاريخه يقع جوه نفس الشهر ده —
// وإلا كان هيتسجل وميظهرش أبدًا في أي شهر بتتصفحه.
function defaultDateForMonth(month: string): string {
  const dates = daysInMonth(month);
  const today = new Date().toISOString().slice(0, 10);
  return dates.includes(today) ? today : dates[0];
}

interface ExpensesTableProps {
  equipmentId: number;
  month: string;
  onChanged?: () => void;
}

export default function ExpensesTable({ equipmentId, month, onChanged }: ExpensesTableProps) {
  const [expenses, setExpenses] = useState<MonthlyExpense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [driverSalaryBreakdown, setDriverSalaryBreakdown] = useState<DriverSalaryBreakdownRow[]>([]);
  // نصيب الشراكة المؤقتة (محسوب من يومية المعدة) — بيظهر تحت «مصاريف إدارية»
  const [tempShares, setTempShares] = useState<{ label: string; amount: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  // "دفعت دلوقتي" بتتملي لوحدها بالقيمة كاملة لحد ما المستخدم يغيّرها بإيده.
  const [paidNow, setPaidNow] = useState("");
  const [paidTouched, setPaidTouched] = useState(false);
  const [payee, setPayee] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [date, setDate] = useState(() => defaultDateForMonth(month));
  const [note, setNote] = useState("");
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const refresh = () => monthlyExpensesApi.list(equipmentId, month).then(setExpenses);
  const refreshDriverSalary = () =>
    equipmentApi.summary(equipmentId, month).then((s) => {
      setDriverSalaryBreakdown(s.driverSalaryBreakdown);
      setTempShares((s.expenseGroups ?? []).find((g) => g.key === "admin")?.items.filter((x) => x.label.startsWith("شراكة مؤقتة")) ?? []);
    });

  useEffect(() => {
    setLoading(true);
    Promise.all([refresh(), refreshDriverSalary(), expenseCategoriesApi.list().then(setCategories)]).finally(() =>
      setLoading(false)
    );
  }, [equipmentId, month]);

  useEffect(() => {
    setDate(defaultDateForMonth(month));
  }, [month]);

  const monthDates = daysInMonth(month);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!categoryId || !amount) return;
    await monthlyExpensesApi.create({
      equipment_id: equipmentId,
      month,
      date,
      category_id: (await resolveCategory(categoryId)) as number,
      amount: Number(amount),
      payment_method: paymentMethod,
      note: note.trim() || null,
      receipt_image: receiptImage,
      paid_amount: paidTouched && paidNow.trim() !== "" ? Number(paidNow) : null,
      payee: payee.trim() || null,
    });
    setAmount("");
    setPaidNow("");
    setPaidTouched(false);
    setPayee("");
    setNote("");
    setReceiptImage(null);
    setCategoryId("");
    await Promise.all([refresh(), expenseCategoriesApi.list().then(setCategories)]);
    onChanged?.();
  }

  // بيحول صورة الفاتورة لنص (data URL) عشان تتخزن مع بيانات المصروف في نفس
  // القاعدة، من غير ما نحتاج نتعامل مع ملفات منفصلة على الجهاز.
  function handleImageSelect(file: File | null) {
    if (!file) {
      setReceiptImage(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setReceiptImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function handleDelete(id: number) {
    await monthlyExpensesApi.remove(id);
    await refresh();
    onChanged?.();
  }

  const driverSalaryTotal = driverSalaryBreakdown.reduce((sum, d) => sum + d.amount, 0);
  const total = expenses.reduce((sum, e) => sum + e.amount, 0) + driverSalaryTotal + tempShares.reduce((t, x) => t + x.amount, 0);

  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <form onSubmit={handleAdd} className="no-print flex flex-wrap items-end gap-2 mb-4 pb-4 border-b border-slate-100">
        <div>
          <label className="block text-xs text-slate-400 mb-1">التاريخ</label>
          <input
            type="date"
            value={date}
            min={monthDates[0]}
            max={monthDates[monthDates.length - 1]}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">نوع المصروف</label>
          <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">القيمة كاملة</label>
          <input
            type="number"
            min="0"
            step="any"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (!paidTouched) setPaidNow(e.target.value);
            }}
            className="w-28 rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">دفعت دلوقتي</label>
          <input
            type="number"
            min="0"
            step="any"
            value={paidNow}
            onChange={(e) => {
              setPaidNow(e.target.value);
              setPaidTouched(true);
            }}
            title="لو دفعت جزء بس، اكتب اللي دفعته — الباقي هيروح صفحة الرصيد"
            className={[
              "w-28 rounded-lg border px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40",
              amount && paidNow !== "" && Number(paidNow) < Number(amount) ? "border-rose-300 bg-rose-50" : "border-slate-200",
            ].join(" ")}
          />
          {amount && paidNow !== "" && Number(paidNow) < Number(amount) && (
            <div className="text-[11px] text-rose-600 mt-0.5">باقي {formatEGP(Number(amount) - Number(paidNow))} آجل</div>
          )}
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">طريقة الدفع</label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">لمين (اختياري)</label>
          <input
            type="text"
            placeholder="الورشة / المحل"
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            className="w-32 rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">بيان</label>
          <input
            type="text"
            placeholder="مثلاً: قطعة الغيار اللي اتشترت"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">صورة الفاتورة (اختياري)</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleImageSelect(e.target.files?.[0] ?? null)}
            className="text-xs w-40"
          />
        </div>
        <button
          type="submit"
          className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-primary-dark transition-colors"
        >
          إضافة
        </button>
      </form>

      {previewImage && (
        <div className="no-print fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-6" onClick={() => setPreviewImage(null)}>
          <img src={previewImage} alt="صورة الفاتورة" className="max-w-full max-h-full rounded-xl shadow-2xl" />
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-400">جاري التحميل...</div>
      ) : expenses.length === 0 && driverSalaryBreakdown.length === 0 ? (
        <div className="text-sm text-slate-400">لسه مفيش مصروفات مسجلة لشهر {month}.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-400 border-b border-slate-100">
                <th className="text-start font-semibold py-2">التاريخ</th>
                <th className="text-start font-semibold py-2">نوع المصروف</th>
                <th className="text-start font-semibold py-2">القيمة</th>
                <th className="text-start font-semibold py-2">طريقة الدفع</th>
                <th className="text-start font-semibold py-2">بيان</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {EXPENSE_GROUPS.map((g) => {
                const rows = expenses.filter((exp) => (exp.category_grp ?? "petty") === g.key);
                const drivers = g.key === "driver" ? driverSalaryBreakdown : [];
                const temps = g.key === "admin" ? tempShares : [];
                if (!rows.length && !drivers.length && !temps.length) return null;
                const sub = rows.reduce((t, x) => t + x.amount, 0) + drivers.reduce((t, x) => t + x.amount, 0) + temps.reduce((t, x) => t + x.amount, 0);
                const c = GROUP_COLORS[g.key];
                return (
                  <Fragment key={g.key}>
                    <tr className="group-head" style={{ background: c.head, color: c.text }}>
                      <td colSpan={2} className="py-1.5 px-2 font-extrabold">{g.label}</td>
                      <td className="py-1.5 font-extrabold">{formatEGP(sub)}</td>
                      <td colSpan={3} className="py-1.5 text-xs">{rows.length + drivers.length + temps.length} بند</td>
                    </tr>
                    {temps.map((x) => (
                      <tr key={x.label} className="border-b border-white" style={{ background: c.row }}>
                        <td className="py-2 text-slate-400">—</td>
                        <td className="py-2 font-semibold text-slate-700">{x.label}</td>
                        <td className="py-2 text-slate-600">{formatEGP(x.amount)}</td>
                        <td className="py-2 text-slate-400" colSpan={3}>محسوبة من يومية المعدة — من صفحة الشركاء ← الشراكة المؤقتة</td>
                      </tr>
                    ))}
                    {drivers.map((d) => (
                <tr key={d.name} className="border-b border-white" style={{ background: c.row }}>
                  <td className="py-2 text-slate-400">—</td>
                  <td className="py-2 font-semibold text-slate-700">
                    مرتب سائق: {d.name}
                  </td>
                  <td className="py-2 text-slate-600">{formatEGP(d.amount)}</td>
                  <td className="py-2 text-slate-400">—</td>
                  <td className="py-2 text-slate-400">—</td>
                  <td className="py-2"></td>
                </tr>
              ))}
                    {rows.map((exp) => (
                <tr key={exp.id} className="border-b border-white" style={{ background: c.row }}>
                  <td className="py-2 text-slate-500">{exp.date ?? "—"}</td>
                  <td className="py-2 font-semibold text-slate-700">
                    {exp.category_name ?? "—"}
                  </td>
                  <td className="py-2 text-slate-600 whitespace-nowrap">
                    {formatEGP(exp.amount)}
                    {(exp.transfer_fee ?? 0) > 0 && (
                      <span className="no-print ms-1.5 rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[11px] font-bold" title="عمولة التحويل اتخصمت من الخزنة">
                        + عمولة انستا {formatEGP(exp.transfer_fee ?? 0)}
                      </span>
                    )}
                    {/* للشاشة بس — الطباعة (اللي بتروح للشريك) فيها القيمة كاملة وبس. */}
                    {(exp.remaining ?? 0) > 0 && (
                      <span
                        className="no-print ms-1.5 rounded-md bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[11px] font-bold"
                        title="الباقي ده متسجل في صفحة الرصيد"
                      >
                        باقي {formatEGP(exp.remaining ?? 0)}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-slate-500">{paymentMethodLabel(exp.payment_method)}</td>
                  <td className="py-2 text-slate-500">
                    {exp.note && <span>{exp.note}</span>}
                    {exp.receipt_image && (
                      <button
                        onClick={() => setPreviewImage(exp.receipt_image)}
                        className="no-print text-primary hover:text-primary-dark font-semibold ms-1.5 underline"
                      >
                        عرض الفاتورة
                      </button>
                    )}
                    {!exp.note && !exp.receipt_image && "—"}
                  </td>
                  <td className="py-2">
                    <EditRowButton src="monthly_expenses" expenseTotal row={{ id: exp.id, date: exp.date, amount: exp.amount, method: exp.payment_method, note: exp.note }} onSaved={() => { refresh(); onChanged?.(); }} />
                    <button
                      onClick={() => handleDelete(exp.id)}
                      className="no-print text-xs text-rose-500 hover:text-rose-700 font-semibold"
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="pt-3 text-sm font-bold text-slate-700" colSpan={2}>المصروفات الكلية للشهر</td>
                <td className="pt-3 text-sm font-bold text-rose-600">{formatEGP(total)}</td>
                <td colSpan={3}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
