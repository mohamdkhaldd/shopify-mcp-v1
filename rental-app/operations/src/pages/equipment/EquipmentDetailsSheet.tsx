import { useEffect, useState } from "react";
import Icon from "../../components/Icon";
import { equipmentDetailsApi } from "../../api/client";

type Row = { id?: number; label: string; value: string };
const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";

// كل تفاصيل المعدة: المستخدم بيكتب اسم الحاجة (رقم الشاسيه، اللون…) وقيمتها.
export default function EquipmentDetailsSheet({ equipmentId }: { equipmentId: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const load = () =>
    equipmentDetailsApi.list(equipmentId).then((d) => {
      setRows(d.rows.length ? d.rows.map((r) => ({ ...r, value: r.value ?? "" })) : [{ label: "", value: "" }]);
      setLabels(d.labels);
      setDirty(false);
    });
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipmentId]);
  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
    setSaved(false);
  };
  const set = (i: number, patch: Partial<Row>) => change(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    await equipmentDetailsApi.save(equipmentId, rows);
    await load();
    setSaved(true);
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5 space-y-3">
      <div>
        <h2 className="font-bold text-slate-800">كل تفاصيل المعدة</h2>
        <p className="no-print text-xs text-slate-400">اكتب اسم الحاجة وجنبها بياناتها — زي: رقم الشاسيه، اللون، رقم الموتور، سنة الصنع.</p>
      </div>
      <datalist id="detail-labels">
        {labels.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <table className="w-full text-sm">
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? `new-${i}`} className="border-b border-slate-100">
              <td className="py-1.5 pe-2 w-2/5">
                <input list="detail-labels" value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="اسم الخانة" className={`${cls} font-bold`} />
              </td>
              <td className="py-1.5 pe-2">
                <input value={r.value} onChange={(e) => set(i, { value: e.target.value })} placeholder="البيان" className={cls} />
              </td>
              <td className="no-print py-1.5 w-8">
                <button aria-label="امسح السطر" onClick={() => change(rows.filter((_, j) => j !== i))} className="text-rose-500">
                  <Icon name="trash" className="w-4 h-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="no-print flex flex-wrap items-center gap-3">
        <button onClick={() => change([...rows, { label: "", value: "" }])} className="rounded-xl border border-dashed border-slate-300 text-slate-500 px-4 py-2 text-sm font-bold">
          + خانة
        </button>
        <button onClick={save} disabled={!dirty} className="bg-primary text-white rounded-lg px-5 py-2 text-sm font-bold disabled:opacity-50">
          حفظ
        </button>
        {saved && <span className="text-sm font-bold text-emerald-700">اتحفظ ✓</span>}
      </div>
    </div>
  );
}
