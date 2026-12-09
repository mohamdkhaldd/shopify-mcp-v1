import { FormEvent, useEffect, useState } from "react";
import Modal from "./Modal";
import { duesApi, treasuryApi } from "../api/client";
import { TreasurySummaryRow } from "../api/types";
import { formatEGP } from "../utils/format";

const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white";
type Row = { party: string; amount: string };

// بداية سنة جديدة من الصفر: رأس المال في كل خزنة، واللي ليك عند ناس، واللي عليك لناس.
// الرصيد بيتحسب من اليوم ده، وكل مصروف بعدها بيتخصم منه. اللي ليك وعليك بيظهروا
// في صفحة الالتزامات والمستحقات في شهر اليوم ده.
export default function OpeningCapital({ rows, onClose, onDone }: { rows: TreasurySummaryRow[]; onClose: () => void; onDone: () => void }) {
  const year = new Date().getFullYear();
  const [date, setDate] = useState(`${new Date().getMonth() >= 9 ? year + 1 : year}-01-01`);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [owedToMe, setOwedToMe] = useState<Row[]>([{ party: "", amount: "" }]);
  const [iOwe, setIOwe] = useState<Row[]>([{ party: "", amount: "" }]);
  const [error, setError] = useState("");
  useEffect(() => {
    setAmounts(Object.fromEntries(rows.map((r) => [r.id, ""])));
  }, [rows]);
  const sum = (list: Row[]) => list.reduce((t, r) => t + (Number(r.amount) || 0), 0);
  const cash = Object.values(amounts).reduce((t, v) => t + (Number(v) || 0), 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      for (const r of rows) await treasuryApi.setOpening(r.id, Number(amounts[r.id]) || 0, date);
      for (const [list, direction] of [[owedToMe, "receive"], [iOwe, "pay"]] as const)
        for (const x of list) {
          if (!(Number(x.amount) > 0)) continue;
          await duesApi.addManual({ title: "رصيد بداية السنة", party: x.party.trim() || null, amount: Number(x.amount), due_date: date, direction, repeat_monthly: false });
        }
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }

  const rowsEditor = (title: string, list: Row[], set: (l: Row[]) => void) => (
    <div className="space-y-2">
      <div className="font-bold text-slate-700">
        {title} <span className="text-slate-400 font-normal">— {formatEGP(sum(list))}</span>
      </div>
      {list.map((r, i) => (
        <div key={i} className="flex gap-2">
          <input value={r.party} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, party: e.target.value } : x)))} placeholder="مع مين" className={`${cls} flex-1`} />
          <input type="number" min="0" step="any" value={r.amount} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} placeholder="المبلغ" className={`${cls} w-32`} />
        </div>
      ))}
      <button type="button" onClick={() => set([...list, { party: "", amount: "" }])} className="text-xs font-semibold text-primary">
        + سطر
      </button>
    </div>
  );

  return (
    <Modal title="ابدأ سنة جديدة — رأس المال" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <p className="text-xs text-slate-500">
          اكتب كام مع الشركة في أول السنة. الرصيد في كل خزنة بيبدأ من الرقم ده من اليوم اللي تحدده، وكل مصروف بعدها بيتخصم منه — وقبله مبيتحسبش. اللي ليك واللي عليك بيتسجلوا كالتزامات في نفس اليوم.
        </p>
        <label className="grid gap-1 font-semibold text-slate-600 max-w-xs">
          الشغل بيبدأ من يوم
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
        </label>
        <div className="space-y-2">
          <div className="font-bold text-slate-700">
            رأس المال في الخزن <span className="text-slate-400 font-normal">— {formatEGP(cash)}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {rows.map((r) => (
              <label key={r.id} className="grid gap-1 text-xs text-slate-500">
                {r.name_ar}
                <input type="number" step="any" value={amounts[r.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.value })} placeholder="0" className={cls} />
              </label>
            ))}
          </div>
        </div>
        {rowsEditor("ليا عند ناس (فلوس جاية)", owedToMe, setOwedToMe)}
        {rowsEditor("عليا لناس (ديون)", iOwe, setIOwe)}
        <div className="rounded-xl bg-slate-50 px-3 py-2 font-bold text-slate-800">
          صافي أول السنة: {formatEGP(cash + sum(owedToMe) - sum(iOwe))}
        </div>
        {error && <div className="text-rose-600 font-semibold">{error}</div>}
        <button type="submit" className="w-full bg-primary text-white rounded-lg py-2.5 font-bold">
          ابدأ السنة
        </button>
      </form>
    </Modal>
  );
}
