import { FormEvent, useEffect, useState } from "react";
import Icon from "../components/Icon";
import Modal from "../components/Modal";
import { ask } from "../components/Dialogs";
import MonthPicker from "../components/equipment/MonthPicker";
import PrintButton from "../components/PrintButton";
import { MaintenanceData, maintenanceApi } from "../api/client";
import { currentMonthKey, monthLabel } from "../utils/months";

const cell = "border border-slate-300 px-2 py-1.5 text-center";
const mName = (m: string) => `${monthLabel(m)} ${m.slice(0, 4)}`;
const sinceText = (n: number) => (n === 0 ? "الشهر ده" : n === 1 ? "من شهر" : n === 2 ? "بقاله شهرين" : `بقاله ${n} شهور`);

type Picked = { item_id: number; name: string; month: string; done: boolean | null; note: string };

// جدول الصيانة الدورية: الصيانات (زيت، هيدروليك…) بيكتبها المستخدم، وكل شهر
// بيعلّم على كل معدة اتعمل إيه ومتعملش إيه.
export default function MaintenanceTable({ equipment }: { equipment: { id: number; name: string }[] }) {
  const [eqId, setEqId] = useState<number | null>(null);
  const [month, setMonth] = useState(currentMonthKey());
  const [data, setData] = useState<MaintenanceData | null>(null);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState("");
  const id = eqId ?? equipment[0]?.id ?? null;
  const refresh = () => maintenanceApi.table(id, month).then(setData);
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, month]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await maintenanceApi.addItem(name);
      setName("");
      refresh();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  async function save(done: boolean | null) {
    if (!picked || !id) return;
    await maintenanceApi.set({ equipment_id: id, item_id: picked.item_id, month: picked.month, done, note: picked.note });
    setPicked(null);
    refresh();
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <select value={id ?? ""} onChange={(e) => setEqId(Number(e.target.value))} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white" aria-label="المعدة">
          {equipment.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <MonthPicker month={month} onChange={setMonth} />
        <PrintButton />
      </div>

      {data && data.due.length > 0 && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 space-y-1">
          <b>لازم تتغيّر (بقالها شهرين أو أكتر) — لحد {mName(month)}:</b>
          {data.due.map((e) => (
            <div key={e.id}>
              <b>{e.name}:</b> {e.items.map((x) => `${x.name} (${x.last ? sinceText(x.since) : "متعملتش"})`).join("، ")}
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-card shadow-card p-4 overflow-x-auto">
        <div className="font-bold text-slate-800 mb-2">الصيانة الدورية — {equipment.find((e) => e.id === id)?.name ?? "مفيش معدات"}</div>
        {data && data.rows.length > 0 ? (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className={`${cell} text-start`}>الصيانة</th>
                {data.months.map((m) => (
                  <th key={m} className={`${cell} ${m === month ? "bg-primary-light" : ""}`}>
                    {mName(m)}
                  </th>
                ))}
                <th className={cell}>آخر مرة</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.item_id}>
                  <td className={`${cell} text-start font-bold whitespace-nowrap`}>
                    {r.name}
                    <button
                      aria-label={`امسح ${r.name}`}
                      onClick={async () => {
                        if (!(await ask(`تمسح «${r.name}» من كل المعدات بكل سجلها؟`))) return;
                        await maintenanceApi.removeItem(r.item_id);
                        refresh();
                      }}
                      className="no-print text-rose-400 ms-2"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                    </button>
                  </td>
                  {data.months.map((m) => {
                    const c = r.cells[m];
                    return (
                      <td key={m} className={`${cell} p-0 ${c ? (c.done ? "bg-emerald-50" : "bg-rose-50") : ""}`}>
                        <button
                          onClick={() => setPicked({ item_id: r.item_id, name: r.name, month: m, done: c ? !!c.done : null, note: c?.note ?? "" })}
                          className="w-full min-h-[40px] px-1 py-1"
                          aria-label={`${r.name} ${mName(m)}`}
                        >
                          {c ? <div className={`font-bold ${c.done ? "text-emerald-700" : "text-rose-700"}`}>{c.done ? "✓ اتعملت" : "✗ متعملتش"}</div> : <span className="text-slate-300">—</span>}
                          {c?.note && <div className="text-[11px] text-slate-500">{c.note}</div>}
                        </button>
                      </td>
                    );
                  })}
                  <td className={`${cell} whitespace-nowrap ${r.since != null && r.since >= 2 ? "text-rose-600 font-extrabold" : ""}`}>
                    {r.since == null ? "—" : r.last ? `${mName(r.last)} (${sinceText(r.since)})` : "متعملتش لسه"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="text-sm text-slate-400">اكتب الصيانات تحت (زيت، هيدروليك، فلاتر…) وبعدين علّم كل شهر.</div>
        )}
        <form onSubmit={add} className="no-print flex flex-wrap items-center gap-2 mt-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="صيانة جديدة (زي: زيت الموتور)" className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
          <button type="submit" disabled={!name.trim()} className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-bold disabled:opacity-50">
            إضافة
          </button>
          {error && <span className="text-sm text-rose-600 font-semibold">{error}</span>}
        </form>
      </div>

      {picked && (
        <Modal title={`${picked.name} — ${mName(picked.month)}`} onClose={() => setPicked(null)}>
          <div className="space-y-3 text-sm">
            <input value={picked.note} onChange={(e) => setPicked({ ...picked, note: e.target.value })} placeholder="ملاحظة (نوع الزيت، العداد…)" className="rounded-lg border border-slate-200 px-2 py-1.5 w-full" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => save(true)} className="bg-emerald-600 text-white rounded-lg px-4 py-2 font-bold">
                ✓ اتعملت
              </button>
              <button onClick={() => save(false)} className="bg-rose-600 text-white rounded-lg px-4 py-2 font-bold">
                ✗ متعملتش
              </button>
              {picked.done != null && (
                <button onClick={() => save(null)} className="bg-slate-100 text-slate-600 rounded-lg px-4 py-2 font-bold">
                  امسح الخانة
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
