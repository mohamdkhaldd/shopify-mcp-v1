import { FormEvent, useEffect, useState } from "react";
import { HassanAccount, equipmentApi, expenseCategoriesApi, monthlyExpensesApi } from "../../api/client";
import { formatEGP } from "../../utils/format";
import { daysInMonth, monthLabel } from "../../utils/months";
import { person } from "../../person";

const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white";

/**
 * مستحقات الإدارة في الشهر: الكوميشن كامل + اللي دفعته من جيبها (سكن، مكنيكي،
 * مصاريف عربيات). اللي بتكتبه هنا بيتسجل مصروف على المعدة (بيتخصم منها عادي)
 * وبيبقى مستحق للإدارة على الشركة.
 */
export default function ManagementDues({ account, month, onChanged }: { account: HassanAccount; month: string; onChanged: () => void }) {
  const [equipment, setEquipment] = useState<{ id: number; name: string }[]>([]);
  const [kind, setKind] = useState("سكن");
  const [equipmentId, setEquipmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  useEffect(() => {
    equipmentApi.list().then(setEquipment);
  }, []);
  const dates = daysInMonth(month);
  const today = new Date().toISOString().slice(0, 10);
  const day = dates.includes(date) ? date : dates.includes(today) ? today : dates[0];
  const r = account.reimbursements;
  const commission = account.thisMonth.commission;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!kind.trim() || !equipmentId || !(Number(amount) > 0)) return;
    const categoryId = await expenseCategoriesApi.ensure("admin", kind.trim());
    await monthlyExpensesApi.create({
      equipment_id: Number(equipmentId),
      month,
      date: day,
      category_id: categoryId,
      amount: Number(amount),
      payment_method: "hassan",
      note: note.trim() || null,
      receipt_image: null,
      paid_amount: null,
      payee: null,
    });
    setAmount("");
    setNote("");
    onChanged();
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5 space-y-3">
      <div>
        <h3 className="font-bold text-slate-800">
          مستحقات {person()} — {monthLabel(month)}
        </h3>
        <p className="text-xs text-slate-400">
          الكوميشن كامل + اللي دفعته من جيبها وتاخده من الشركة. السكن والمكنيكي بيتخصموا من المعدة عادي، ومشاوير العربية كمان.
        </p>
      </div>
      <table className="w-full text-sm">
        <tbody>
          <tr className="border-b border-slate-100">
            <td className="py-1.5">الكوميشن</td>
            <td className="py-1.5 font-bold text-end">{formatEGP(commission)}</td>
          </tr>
          {r.byCategory.map((c) => (
            <tr key={c.category} className="border-b border-slate-100">
              <td className="py-1.5">{c.category}</td>
              <td className="py-1.5 font-bold text-end">{formatEGP(c.amount)}</td>
            </tr>
          ))}
          <tr className="font-extrabold">
            <td className="py-1.5">إجمالي مستحق الشهر</td>
            <td className="py-1.5 text-end text-primary-dark">{formatEGP(commission + r.total)}</td>
          </tr>
        </tbody>
      </table>
      {r.rows.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold">التفاصيل ({r.rows.length})</summary>
          <ul className="mt-1 divide-y divide-slate-100">
            {r.rows.map((x, i) => (
              <li key={`${x.id}-${i}`} className="py-1">
                {x.date} — {x.category} — <b>{formatEGP(x.amount)}</b> — على {x.equipment_name}
                {x.note ? ` — ${x.note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
      <form onSubmit={add} className="no-print flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
        <input list="mgmt-kinds" value={kind} onChange={(e) => setKind(e.target.value)} placeholder="سكن / مكنيكي…" className={`${cls} w-32`} aria-label="البند" />
        <datalist id="mgmt-kinds">
          <option value="سكن" />
          <option value="مكنيكي" />
          <option value="مصاريف عربيات" />
        </datalist>
        <select value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)} className={cls} aria-label="المعدة">
          <option value="">على أنهي معدة؟</option>
          {equipment.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="المبلغ" className={`${cls} w-28`} />
        <input type="date" value={day} min={dates[0]} max={dates[dates.length - 1]} onChange={(e) => setDate(e.target.value)} className={cls} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة" className={cls} />
        <button type="submit" disabled={!equipmentId || !amount} className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold disabled:opacity-50">
          سجّل مستحق
        </button>
      </form>
    </div>
  );
}
