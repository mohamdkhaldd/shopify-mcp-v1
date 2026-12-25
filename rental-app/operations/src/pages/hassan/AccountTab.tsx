import { FormEvent, useEffect, useState } from "react";
import { HassanAccount, hassanAccountApi } from "../../api/client";
import Modal from "../../components/Modal";
import { ask } from "../../components/Dialogs";
import Icon from "../../components/Icon";
import { formatEGP } from "../../utils/format";
import { monthLabel } from "../../utils/months";
import { PAYMENT_METHODS, hassanLabel, paymentMethodLabel } from "../../utils/paymentMethods";
import { person } from "../../person";
import ManagementDues from "./ManagementDues";

const mName = (m: string) => `${monthLabel(m)} ${m.slice(0, 4)}`;
const todayISO = () => new Date().toISOString().slice(0, 10);

// حساب صاحب الكوميشن زي الشريك: ليه كام، خد كام من الشركة (اتحوّل لخزنته)،
// وفاضل له كام — بالشهر وبالسنة، وكوميشنه من كل معدة ونسبته من اليومية.
export default function AccountTab({ month }: { month: string }) {
  const [a, setA] = useState<HassanAccount | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [setup, setSetup] = useState(false);
  const refresh = () => hassanAccountApi.get(month).then(setA);
  useEffect(() => {
    refresh();
    const on = () => refresh();
    window.addEventListener("hassan-money-changed", on);
    return () => window.removeEventListener("hassan-money-changed", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);
  if (!a) return <div className="text-sm text-slate-400">جاري الحساب…</div>;
  const m = a.thisMonth;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label={`كوميشن ${monthLabel(month)}`} v={m.commission} />
        <Stat label={`خد من الشركة في ${monthLabel(month)}`} v={m.taken} />
        <Stat label={`له عند الشركة (لحد آخر ${monthLabel(month)})`} v={a.owed} hero />
        <Stat label={`في ${hassanLabel()} دلوقتي`} v={a.cash} />
      </div>

      <div className="no-print flex flex-wrap gap-2">
        <button onClick={() => setTransfer(true)} className="rounded-xl bg-primary text-white px-4 py-2 text-sm font-bold hover:bg-primary-dark">
          حوّل لخزنة {person()} (من كوميشنه)
        </button>
        <button onClick={() => setSetup(true)} className="rounded-xl bg-white text-slate-600 shadow-card px-4 py-2 text-sm font-semibold">
          رصيد البداية (من {mName(a.start)})
        </button>
      </div>

      <ManagementDues account={a} month={month} onChanged={refresh} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-card shadow-card p-5">
          <h3 className="font-bold text-slate-800 mb-1">الشهر ده: اللي خده واللي صرفه</h3>
          <p className="text-xs text-slate-400 mb-3">الصافي = اللي خده من الشركة − مصاريفه (تشغيل + مصروف وصدقات + إيجارات).</p>
          <Line label="خد من الشركة" v={m.taken} />
          <Line label="مصاريف التشغيل" v={-m.spentDetail.ops} />
          <Line label="المصروف والصدقات والهالك" v={-m.spentDetail.personal} />
          <Line label="الإيجارات" v={-m.spentDetail.rentals} />
          <Line label="الصافي آخر الشهر" v={m.taken - m.spentDetail.total} strong />
          <Line label={`لسه له عند الشركة من الشهر ده`} v={Math.max(0, m.commission + (m.extra ?? 0) - m.taken)} />
        </div>
        <div className="bg-white rounded-card shadow-card p-5">
          <h3 className="font-bold text-slate-800 mb-1">سنة {month.slice(0, 4)}</h3>
          <p className="text-xs text-slate-400 mb-3">من أول السنة (أو من شهر البداية) لحد {monthLabel(month)}.</p>
          <Line label="الكوميشن" v={a.thisYear.commission} />
          <Line label="دفعه من جيبه (سكن، مكنيكي، عربيات)" v={a.thisYear.extra} />
          <Line label="خد من الشركة" v={a.thisYear.taken} />
          <Line label="مصاريفه" v={-a.thisYear.spent} />
          <Line label="الصافي (خد − صرف)" v={a.thisYear.net} strong />
          <Line label="له عند الشركة دلوقتي" v={a.owed} strong />
        </div>
      </div>

      <div className="bg-white rounded-card shadow-card p-5 overflow-x-auto">
        <h3 className="font-bold text-slate-800 mb-3">شهر بشهر</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400 border-b border-slate-100">
              <th className="text-start py-2">الشهر</th>
              <th className="text-start py-2">الكوميشن</th>
              <th className="text-start py-2">سكن ومكنيكي وعربيات</th>
              <th className="text-start py-2">خد من الشركة</th>
              <th className="text-start py-2">صرف</th>
              <th className="text-start py-2">الصافي</th>
              <th className="text-start py-2">له عند الشركة</th>
            </tr>
          </thead>
          <tbody>
            {a.rows.map((r) => (
              <tr key={r.month} className={`border-b border-slate-50 ${r.month === month ? "bg-primary-light/50" : ""}`}>
                <td className="py-2 font-semibold">{mName(r.month)}</td>
                <td className="py-2">{formatEGP(r.commission)}</td>
                <td className="py-2">{formatEGP(r.extra ?? 0)}</td>
                <td className="py-2">{formatEGP(r.taken)}</td>
                <td className="py-2 text-rose-600">{formatEGP(r.spent)}</td>
                <td className={`py-2 font-bold ${r.net < 0 ? "text-rose-600" : ""}`}>{formatEGP(r.net)}</td>
                <td className="py-2 font-bold text-primary-dark">{formatEGP(r.owed)}</td>
              </tr>
            ))}
            {a.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-slate-400">
                  الحساب بيبدأ من {mName(a.start)}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-card shadow-card p-5 overflow-x-auto">
        <h3 className="font-bold text-slate-800 mb-1">الكوميشن على كل معدة — {mName(month)}</h3>
        <p className="text-xs text-slate-400 mb-3">النسبة = الكوميشن ÷ يومية المعدة (اللي المقاول بيدفعه).</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400 border-b border-slate-100">
              <th className="text-start py-2">المعدة</th>
              <th className="text-start py-2">يومية المقاول (الشهر)</th>
              <th className="text-start py-2">الكوميشن</th>
              <th className="text-start py-2">النسبة من اليومية</th>
            </tr>
          </thead>
          <tbody>
            {a.byEquipment.map((e) => (
              <tr key={e.equipment_id} className="border-b border-slate-50">
                <td className="py-2 font-semibold">{e.name}</td>
                <td className="py-2">{formatEGP(e.daily)}</td>
                <td className="py-2 font-bold">{formatEGP(e.commission)}</td>
                <td className="py-2">{e.pct == null ? "—" : `${e.pct}%`}</td>
              </tr>
            ))}
            {a.byEquipment.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-slate-400">
                  مفيش كوميشن الشهر ده.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-card shadow-card p-5">
        <h3 className="font-bold text-slate-800 mb-3">التحويلات لخزنته</h3>
        {a.transfers.length === 0 ? (
          <div className="text-sm text-slate-400">لسه محولتلوش حاجة.</div>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {a.transfers.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-2">
                <span>
                  {t.date} — <b>{formatEGP(t.amount)}</b> من {paymentMethodLabel(t.method)}
                  {t.note ? <span className="text-slate-500"> — {t.note}</span> : null}
                </span>
                <button
                  onClick={async () => {
                    if (!(await ask(`تمسح التحويل ده؟ (${formatEGP(t.amount)}) — الفلوس هترجع خزنة الشركة.`))) return;
                    await hassanAccountApi.deleteTransfer(t.id);
                    refresh();
                  }}
                  className="no-print text-rose-500"
                  aria-label="امسح"
                >
                  <Icon name="trash" className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {transfer && <TransferDialog owed={a.owed} onClose={() => setTransfer(false)} onDone={() => { setTransfer(false); refresh(); }} />}
      {setup && <SetupDialog a={a} onClose={() => setSetup(false)} onDone={() => { setSetup(false); refresh(); }} />}
    </div>
  );
}

function Stat({ label, v, hero }: { label: string; v: number; hero?: boolean }) {
  return (
    <div className={`rounded-card shadow-card p-4 ${hero ? "kpi-hero bg-primary text-white" : "bg-white"}`}>
      <div className={`text-xs ${hero ? "text-white/80" : "text-slate-500"}`}>{label}</div>
      <div className={`mt-1 text-xl font-extrabold ${hero ? "text-white" : v < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatEGP(v)}</div>
    </div>
  );
}
function Line({ label, v, strong }: { label: string; v: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 text-sm ${strong ? "border-t border-slate-200 font-extrabold" : ""}`}>
      <span className="text-slate-600">{label}</span>
      <span className={v < 0 ? "text-rose-600" : "text-slate-900"}>{formatEGP(v)}</span>
    </div>
  );
}

function TransferDialog({ owed, onClose, onDone }: { owed: number; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(Math.max(0, Math.round(owed))));
  const [method, setMethod] = useState("cash");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await hassanAccountApi.transfer({ date, amount: Number(amount), method, note });
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
  return (
    <Modal title={`حوّل لخزنة ${person()}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 text-sm">
        <p className="sm:col-span-2 text-slate-500">له عند الشركة {formatEGP(owed)}. الفلوس هتطلع من خزنة الشركة وتدخل خزنته.</p>
        <label className="grid gap-1 font-semibold text-slate-600">
          المبلغ
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          من خزنة
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={cls}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          التاريخ
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          ملاحظة
          <input value={note} onChange={(e) => setNote(e.target.value)} className={cls} />
        </label>
        {error && <div className="sm:col-span-2 text-rose-600 font-semibold">{error}</div>}
        <button type="submit" className="sm:col-span-2 bg-primary text-white rounded-lg py-2.5 font-bold">
          حوّل
        </button>
      </form>
    </Modal>
  );
}

function SetupDialog({ a, onClose, onDone }: { a: HassanAccount; onClose: () => void; onDone: () => void }) {
  const [start, setStart] = useState(a.start);
  const [opening, setOpening] = useState(String(a.opening));
  const [cashOpening, setCashOpening] = useState(String(a.cashOpening));
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
  return (
    <Modal title="رصيد البداية" onClose={onClose}>
      <div className="grid gap-3 text-sm">
        <p className="text-slate-500">الحساب الجديد بيبدأ من الشهر ده. اكتب اللي كان ليه عند الشركة وقتها، واللي كان في إيده (خزنته).</p>
        <label className="grid gap-1 font-semibold text-slate-600">
          من شهر
          <input type="month" value={start} onChange={(e) => setStart(e.target.value)} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          كان له عند الشركة
          <input type="number" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          كان في خزنته
          <input type="number" step="any" value={cashOpening} onChange={(e) => setCashOpening(e.target.value)} className={cls} />
        </label>
        <button
          onClick={async () => {
            await hassanAccountApi.setup({ start, opening: Number(opening) || 0, cashOpening: Number(cashOpening) || 0 });
            onDone();
          }}
          className="bg-primary text-white rounded-lg py-2.5 font-bold"
        >
          حفظ
        </button>
      </div>
    </Modal>
  );
}
