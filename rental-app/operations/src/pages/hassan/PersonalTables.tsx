import { FormEvent, useEffect, useMemo, useState } from "react";
import { GoldSummary, HassanRental, goldApi, hassanAccountApi } from "../../api/client";
import Modal from "../../components/Modal";
import { ask } from "../../components/Dialogs";
import Icon from "../../components/Icon";
import { formatEGP } from "../../utils/format";
import { monthLabel } from "../../utils/months";
import { HASSAN_METHODS } from "../../utils/paymentMethods";

const n = (v: number) => (Math.abs(v) < 0.5 ? "—" : Math.round(v).toLocaleString("en-US"));
const mName = (m: string) => `${monthLabel(m)} ${m.slice(0, 4)}`;
const th = "border border-slate-300 px-2 py-1.5 text-xs font-bold text-slate-700 bg-slate-50 text-center";
const td = "border border-slate-200 px-2 py-1.5 text-xs text-center tabular-nums";
const yearMonths = (month: string) => Array.from({ length: Number(month.slice(5, 7)) }, (_, i) => `${month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`);
const BILLS = [
  { k: "rent", label: "إيجار" },
  { k: "electricity", label: "كهربا" },
  { k: "gas", label: "غاز" },
  { k: "water", label: "مياه" },
  { k: "other", label: "أخرى" },
] as const;

// الإيجارات: كل شقة لوحدها (إيجار، كهربا، غاز، مياه، أخرى، إجمالي)، والإجمالي في الآخر
export function RentalsTable({ month }: { month: string }) {
  const [rows, setRows] = useState<HassanRental[]>([]);
  const [edit, setEdit] = useState<Partial<HassanRental> | null>(null);
  const months = useMemo(() => yearMonths(month), [month]);
  const refresh = () => hassanAccountApi.rentals(months[0], months[months.length - 1]).then(setRows);
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);
  const units = [...new Set(rows.map((r) => r.unit))];
  const cell = (m: string, u: string) => rows.find((r) => r.month === m && r.unit === u);
  const total = (r?: HassanRental) => (r ? r.rent + r.electricity + r.gas + r.water + r.other : 0);
  return (
    <div className="bg-white rounded-card shadow-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-800">الإيجارات — {month.slice(0, 4)}</h3>
          <p className="text-xs text-slate-400">كل شقة وفواتيرها كل شهر. دوس على أي خانة تعدّلها.</p>
        </div>
        <button onClick={() => setEdit({ month, unit: units[0] ?? "", method: "hassan" })} className="no-print rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-bold">
          + إيجار شهر
        </button>
      </div>
      {units.length === 0 ? (
        <div className="text-sm text-slate-400">لسه مفيش إيجارات — دوس «إيجار شهر» واكتب اسم الشقة.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[700px]">
            <thead>
              <tr>
                <th rowSpan={2} className={th}>م</th>
                <th rowSpan={2} className={th}>الشهر</th>
                {units.map((u) => (
                  <th key={u} colSpan={BILLS.length + 1} className={th}>{u}</th>
                ))}
                <th rowSpan={2} className={`${th} bg-slate-100`}>الإجمالي</th>
              </tr>
              <tr>
                {units.map((u) => [...BILLS.map((b) => <th key={u + b.k} className={th}>{b.label}</th>), <th key={u + "t"} className={`${th} bg-slate-100`}>إجمالي</th>])}
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => (
                <tr key={m}>
                  <td className={td}>{i + 1}</td>
                  <td className={`${td} font-semibold whitespace-nowrap`}>{mName(m)}</td>
                  {units.map((u) => {
                    const r = cell(m, u);
                    return [
                      ...BILLS.map((b) => (
                        <td key={u + b.k} className={`${td} cursor-pointer hover:bg-primary-light`} onClick={() => setEdit(r ?? { month: m, unit: u, method: "hassan" })}>
                          {n(r ? r[b.k] : 0)}
                        </td>
                      )),
                      <td key={u + "t"} className={`${td} font-bold bg-slate-50`}>{n(total(r))}</td>,
                    ];
                  })}
                  <td className={`${td} font-extrabold bg-slate-100`}>{n(units.reduce((t, u) => t + total(cell(m, u)), 0))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-extrabold">
                <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
                {units.map((u) => [
                  ...BILLS.map((b) => <td key={u + b.k} className={`${td} bg-slate-100`}>{n(rows.filter((r) => r.unit === u).reduce((t, r) => t + r[b.k], 0))}</td>),
                  <td key={u + "t"} className={`${td} bg-slate-200`}>{n(rows.filter((r) => r.unit === u).reduce((t, r) => t + total(r), 0))}</td>,
                ])}
                <td className={`${td} bg-slate-200`}>{n(rows.reduce((t, r) => t + total(r), 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {edit && <RentalDialog r={edit} units={units} onClose={() => setEdit(null)} onDone={() => { setEdit(null); refresh(); }} />}
    </div>
  );
}

function RentalDialog({ r, units, onClose, onDone }: { r: Partial<HassanRental>; units: string[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<HassanRental>>(r);
  const [error, setError] = useState("");
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await hassanAccountApi.saveRental(f as HassanRental);
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  return (
    <Modal title={f.id ? `${f.unit} — ${mName(f.month!)}` : "إيجار شهر"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3 text-sm">
        <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
          الشقة
          <input list="rental-units" value={f.unit ?? ""} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="زي: شقة الخاص، شقة الـ ٢١" className={cls} />
          <datalist id="rental-units">
            {units.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          الشهر
          <input type="month" value={f.month ?? ""} onChange={(e) => setF({ ...f, month: e.target.value })} className={cls} />
        </label>
        {BILLS.map((b) => (
          <label key={b.k} className="grid gap-1 font-semibold text-slate-600">
            {b.label}
            <input type="number" min="0" step="any" value={f[b.k] ?? ""} onChange={(e) => setF({ ...f, [b.k]: Number(e.target.value) })} className={cls} />
          </label>
        ))}
        <label className="grid gap-1 font-semibold text-slate-600">
          اتدفع من
          <select value={f.method ?? "hassan"} onChange={(e) => setF({ ...f, method: e.target.value })} className={cls}>
            {HASSAN_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        {error && <div className="sm:col-span-3 text-rose-600 font-semibold">{error}</div>}
        <div className="sm:col-span-3 flex gap-2">
          <button type="submit" className="flex-1 bg-primary text-white rounded-lg py-2.5 font-bold">
            حفظ
          </button>
          {f.id && (
            <button
              type="button"
              onClick={async () => {
                if (!(await ask(`تمسح إيجار ${f.unit} — ${mName(f.month!)}؟`))) return;
                await hassanAccountApi.deleteRental(f.id!);
                onDone();
              }}
              className="rounded-lg bg-rose-50 text-rose-600 px-4 font-bold"
            >
              <Icon name="trash" className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// الأقساط: الشهور تحت بعض، وكل قسط عمود (اللي اتدفع عن الشهر ده)، والإجمالي
export function InstallmentsTable({ month }: { month: string }) {
  const [d, setD] = useState<Awaited<ReturnType<typeof hassanAccountApi.installmentsTable>> | null>(null);
  const months = useMemo(() => yearMonths(month), [month]);
  useEffect(() => {
    hassanAccountApi.installmentsTable(months[0], months[months.length - 1]).then(setD);
  }, [months]);
  if (!d) return null;
  if (!d.installments.length) return null;
  return (
    <div className="bg-white rounded-card shadow-card p-4 space-y-2">
      <h3 className="font-bold text-slate-800">جدول الأقساط — {month.slice(0, 4)}</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className={th}>م</th>
              <th rowSpan={2} className={th}>الشهر</th>
              <th colSpan={d.installments.length} className={th}>الأقساط</th>
              <th rowSpan={2} className={`${th} bg-slate-100`}>الإجمالي</th>
            </tr>
            <tr>
              {d.installments.map((i) => (
                <th key={i.id} className={th}>
                  {i.title}
                  <div className="font-normal text-slate-500">{n(i.amount)}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r, idx) => (
              <tr key={r.month}>
                <td className={td}>{idx + 1}</td>
                <td className={`${td} font-semibold whitespace-nowrap`}>{mName(r.month)}</td>
                {d.installments.map((i) => (
                  <td key={i.id} className={td}>{n(r.by[i.id] ?? 0)}</td>
                ))}
                <td className={`${td} font-extrabold bg-slate-50`}>{n(r.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-extrabold">
              <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
              {d.installments.map((i) => (
                <td key={i.id} className={`${td} bg-slate-100`}>{n(d.rows.reduce((t, r) => t + (r.by[i.id] ?? 0), 0))}</td>
              ))}
              <td className={`${td} bg-slate-200`}>{n(d.rows.reduce((t, r) => t + r.total, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// جدول الديون (الدهب): كل سلفة وردّها — الوزن، سعر الشرا، سعر البيع، والفرق
export function DebtsTable() {
  const [g, setG] = useState<GoldSummary | null>(null);
  useEffect(() => {
    goldApi.summary().then(setG);
    const on = () => goldApi.summary().then(setG);
    window.addEventListener("hassan-money-changed", on);
    return () => window.removeEventListener("hassan-money-changed", on);
  }, []);
  if (!g || !g.loans.length) return null;
  const rows = g.loans.flatMap((l) =>
    l.repays.length
      ? l.repays.map((r) => ({ key: `${l.id}-${r.id}`, month: r.date.slice(0, 7), who: `${l.direction === "borrow" ? "من" : "لـ"} ${l.party ?? ""}`, grams: r.grams, buy: l.price, sell: r.price, diff: r.gain }))
      : [{ key: `${l.id}`, month: l.date.slice(0, 7), who: `${l.direction === "borrow" ? "من" : "لـ"} ${l.party ?? ""}`, grams: l.remaining, buy: l.price, sell: null as number | null, diff: null as number | null }],
  );
  return (
    <div className="bg-white rounded-card shadow-card p-4 space-y-2">
      <h3 className="font-bold text-slate-800">جدول الديون (الدهب)</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>م</th>
              <th className={th}>الشهر</th>
              <th className={th}>مع مين</th>
              <th className={th}>الوزن</th>
              <th className={th}>سعر الشرا</th>
              <th className={th}>سعر البيع</th>
              <th className={th}>الفرق</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td className={td}>{i + 1}</td>
                <td className={`${td} whitespace-nowrap`}>{mName(r.month)}</td>
                <td className={td}>{r.who}</td>
                <td className={td}>{Number(r.grams.toFixed(3))} جرام</td>
                <td className={td}>{formatEGP(r.buy)}</td>
                <td className={td}>{r.sell == null ? "لسه" : formatEGP(r.sell)}</td>
                <td className={`${td} font-bold ${r.diff == null ? "" : r.diff >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{r.diff == null ? "—" : formatEGP(r.diff)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-extrabold">
              <td colSpan={6} className={`${td} bg-slate-100`}>المكسب / الخسارة</td>
              <td className={`${td} bg-slate-200 ${g.loanGain >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{formatEGP(g.loanGain)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
