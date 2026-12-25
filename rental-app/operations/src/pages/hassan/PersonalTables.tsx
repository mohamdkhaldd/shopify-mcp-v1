import { FormEvent, useEffect, useMemo, useState } from "react";
import { GoldSummary, HassanRental, GoldLoan, InstallmentCell, InstallmentsTableData, goldApi, hassanAccountApi, installmentsApi } from "../../api/client";
import Modal from "../../components/Modal";
import { ask } from "../../components/Dialogs";
import Icon from "../../components/Icon";
import { formatEGP } from "../../utils/format";
import { monthLabel } from "../../utils/months";
import { qty, rateName } from "../../utils/debt";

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

// الأقساط: الشهور تحت بعض، وكل قسط عمود. تحت قسط كل شهر زرار «ادفع»؛ أول ما
// تدفع الخانة تبقى خضرا، ولما كل أقساط الشهر تتدفع إجمالي الشهر يبقى أخضر.
export function InstallmentsTable({ month, kind }: { month: string; kind?: "charity" }) {
  const charity = kind === "charity";
  const [d, setD] = useState<InstallmentsTableData | null>(null);
  const [paying, setPaying] = useState<{ inst: { id: number; title: string; amount: number }; cell: InstallmentCell; month: string } | null>(null);
  const months = useMemo(() => yearMonths(month), [month]);
  const refresh = () => hassanAccountApi.installmentsTable(months[0], months[months.length - 1], kind).then(setD);
  useEffect(() => {
    refresh();
    window.addEventListener("hassan-money-changed", refresh);
    return () => window.removeEventListener("hassan-money-changed", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, kind]);
  if (!d) return null;
  if (!d.installments.length && !charity) return null;
  async function undo(id: number) {
    if (!(await ask("ترجّع الدفعة دي؟ الفلوس هترجع الخزنة وترجع مستنية."))) return;
    await installmentsApi.removePayment(id);
    refresh();
  }
  const green = "bg-emerald-100 text-emerald-800";
  return (
    <div className="bg-white rounded-card shadow-card p-4 space-y-2">
      <h3 className="font-bold text-slate-800">{charity ? "الصدقات الثابتة" : "جدول الأقساط"} — {month.slice(0, 4)}</h3>
      {charity && <CharityList items={d.installments} month={month} onChanged={refresh} />}
      {d.installments.length > 0 && (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className={th}>م</th>
              <th rowSpan={2} className={th}>الشهر</th>
              <th colSpan={d.installments.length} className={th}>{charity ? "الصدقات" : "الأقساط"}</th>
              <th rowSpan={2} className={`${th} bg-slate-100`}>إجمالي الشهر</th>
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
                {d.installments.map((i) => {
                  const c = r.cells[i.id];
                  if (!c) return <td key={i.id} className={`${td} text-slate-300`}>—</td>;
                  return (
                    <td key={i.id} className={`${td} ${c.paid ? green : ""}`}>
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="font-bold">{n(c.due)}</span>
                        {!c.paid && (
                          <button
                            onClick={() => setPaying({ inst: i, cell: c, month: r.month })}
                            title="علّم إنه اتدفع"
                            className="no-print w-5 h-5 rounded border border-slate-300 bg-white text-transparent hover:text-emerald-600 hover:border-emerald-500 text-[12px] leading-none font-bold"
                          >
                            ✓
                          </button>
                        )}
                      </div>
                      {c.paid && (
                        <div className="text-[11px] font-bold">
                          تم الدفع
                          {c.paymentId && (
                            <button onClick={() => undo(c.paymentId!)} className="no-print ms-1 font-normal underline text-emerald-700">
                              تراجع
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className={`${td} font-extrabold ${r.allPaid ? green : "bg-slate-50"}`}>
                  <div>{n(r.due)}</div>
                  {r.allPaid ? (
                    <div className="text-[11px]">تم الدفع</div>
                  ) : r.paidAmount > 0 ? (
                    <div className="text-[11px] font-semibold text-amber-700">اتدفع {n(r.paidAmount)}</div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-extrabold">
              <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
              {d.installments.map((i) => (
                <td key={i.id} className={`${td} bg-slate-100`}>{n(d.rows.reduce((t, r) => t + (r.cells[i.id]?.paid ? r.cells[i.id].paidAmount : 0), 0))}</td>
              ))}
              <td className={`${td} bg-slate-200`}>{n(d.rows.reduce((t, r) => t + r.paidAmount, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
      {paying && (
        <PayInstallmentDialog
          charity={charity}
          title={`${paying.inst.title} — ${mName(paying.month)}`}
          amount={paying.cell.due}
          onClose={() => setPaying(null)}
          onPay={async (date, method) => {
            await installmentsApi.pay(paying.inst.id, date, method, undefined, paying.cell.number);
            setPaying(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

// إضافة صدقة ثابتة (بتتكرر كل شهر) ومسحها
function CharityList({ items, month, onChanged }: { items: { id: number; title: string; amount: number }[]; month: string; onChanged: () => void }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(month);
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white";
  return (
    <div className="no-print space-y-2">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim() || !(Number(amount) > 0)) return;
          await installmentsApi.create({ title, amount: Number(amount), count: null, start_date: `${from}-01`, note: null, kind: "charity" });
          setTitle("");
          setAmount("");
          onChanged();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="الصدقة (زي: كفالة يتيم)" className={cls} />
        <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="كل شهر كام" className={`${cls} w-28`} />
        <label className="grid gap-0.5 text-[11px] text-slate-400">
          من شهر
          <input type="month" value={from} onChange={(e) => setFrom(e.target.value)} className={cls} />
        </label>
        <button type="submit" disabled={!title.trim() || !amount} className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold disabled:opacity-50">
          أضف صدقة ثابتة
        </button>
      </form>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {items.map((i) => (
            <span key={i.id} className="rounded-full bg-slate-100 px-3 py-1 flex items-center gap-1.5">
              {i.title} — {n(i.amount)}
              <button
                type="button"
                aria-label={`امسح ${i.title}`}
                onClick={async () => {
                  if (!(await ask(`تمسح الصدقة الثابتة «${i.title}»؟ اللي اتدفع منها قبل كده بيفضل متسجل.`))) return;
                  await installmentsApi.remove(i.id, false);
                  onChanged();
                }}
                className="text-rose-500"
              >
                <Icon name="trash" className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function PayInstallmentDialog({ charity, title, amount, onClose, onPay }: { charity?: boolean; title: string; amount: number; onClose: () => void; onPay: (date: string, method: string) => Promise<void> }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const method = "hassan";
  const [error, setError] = useState("");
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
  return (
    <Modal title={`${charity ? "دفع صدقة" : "دفع قسط"} — ${title}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onPay(date, method);
          } catch (x) {
            setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
          }
        }}
        className="grid gap-3 text-sm"
      >
        <div className="font-bold text-slate-800">القيمة: {formatEGP(amount)}</div>
        <label className="grid gap-1 font-semibold text-slate-600">
          تاريخ الدفع
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
        </label>
        {error && <div className="text-rose-600 font-semibold">{error}</div>}
        <button type="submit" className="bg-primary text-white rounded-lg py-2.5 font-bold">
          ادفع
        </button>
      </form>
    </Modal>
  );
}

// جدول الديون (الدهب): كل سلفة ليها خطة شهور، وكل شهر جرامات تتسدد. تحت كل شهر
// زرار «ادفع» تكتب فيه سعر الجرام اللي اشتريت بيه، والخانة تبقى خضرا ويطلعلك
// كسبت ولا خسرت في الشهر ده. وفي الآخر: أخدت الدهب بكام ورديته بكام.
export function DebtsTable() {
  const [g, setG] = useState<GoldSummary | null>(null);
  const [paying, setPaying] = useState<{ loan: GoldLoan; month: string; grams: number } | null>(null);
  const refresh = () => goldApi.summary().then(setG);
  useEffect(() => {
    refresh();
    window.addEventListener("hassan-money-changed", refresh);
    return () => window.removeEventListener("hassan-money-changed", refresh);
  }, []);
  if (!g) return null;
  const planned = g.loans.filter((l) => l.plan);
  const green = "bg-emerald-100 text-emerald-800";
  const Result = ({ v }: { v: number }) => (
    <span className={`font-extrabold ${v > 0.5 ? "text-emerald-700" : v < -0.5 ? "text-rose-600" : "text-slate-500"}`}>
      {v > 0.5 ? "كسبت " : v < -0.5 ? "خسرت " : ""}
      {formatEGP(Math.abs(v))}
    </span>
  );
  return (
    <>
      {planned.map((l) => {
        const borrow = l.direction === "borrow";
        const plan = l.plan!;
        const doneAll = plan.months.every((m) => m.repay);
        const repaidGrams = plan.months.reduce((t, m) => t + (m.repay?.grams ?? 0), 0);
        return (
          <div key={l.id} className="bg-white rounded-card shadow-card p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-800">
                {l.currency ? "الدين" : "ديون الدهب"} — {borrow ? "من" : "لـ"} {l.party} · {qty(l.grams, l.currency)}
                {!l.currency && ` عيار ${l.karat ?? "21"}`}
              </h3>
              <span className="text-xs text-slate-500">
                {borrow ? "أخدتها" : "سلّفتها"} يوم {l.date}
                {l.currency !== "EGP" && ` و${rateName(l.currency)} ${formatEGP(l.price)} (قيمتها ${formatEGP(l.value)})`}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>م</th>
                    <th className={th}>الشهر</th>
                    <th className={th}>{l.currency ? "المبلغ" : "الجرامات"}</th>
                    <th className={th}>{rateName(l.currency)} وقت السداد</th>
                    <th className={th}>قيمة السداد</th>
                    <th className={th}>كسبت ولا خسرت</th>
                    <th className={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {plan.months.map((m, i) => {
                    const r = m.repay;
                    return (
                      <tr key={m.month} className={r ? green : ""}>
                        <td className={td}>{i + 1}</td>
                        <td className={`${td} font-semibold whitespace-nowrap`}>{mName(m.month)}</td>
                        <td className={td}>{qty(r?.grams ?? m.grams, l.currency)}</td>
                        <td className={td}>{r && l.currency !== "EGP" ? formatEGP(r.price) : "—"}</td>
                        <td className={td}>{r ? formatEGP(r.grams * r.price) : "—"}</td>
                        <td className={td}>{r && l.currency !== "EGP" ? <Result v={r.gain} /> : "—"}</td>
                        <td className={td}>
                          {r ? (
                            <span className="text-[11px] font-bold">
                              {borrow ? "اتدفع" : "اتستلم"} ✓
                              <button
                                onClick={async () => {
                                  if (!(await ask("تمسح السداد ده؟ الفلوس هترجع الخزنة."))) return;
                                  await goldApi.remove(r.id);
                                  refresh();
                                }}
                                className="no-print ms-1 font-normal underline text-emerald-700"
                              >
                                تراجع
                              </button>
                            </span>
                          ) : (
                            <button onClick={() => setPaying({ loan: l, month: m.month, grams: m.grams })} className="no-print rounded-md bg-primary text-white px-2.5 py-0.5 text-[11px] font-bold">
                              {borrow ? "ادفع" : "استلمت"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-extrabold">
                    <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
                    <td className={`${td} bg-slate-100`}>{qty(repaidGrams, l.currency)} / {qty(l.grams, l.currency)}</td>
                    <td className={`${td} bg-slate-100`}></td>
                    <td className={`${td} bg-slate-100`}>{formatEGP(l.paidValue)}</td>
                    <td className={`${td} bg-slate-200`}>{l.repays.length && l.currency !== "EGP" ? <Result v={l.gain} /> : "—"}</td>
                    <td className={`${td} bg-slate-200`}>{doneAll ? "اترد كله ✓" : `باقي ${qty(l.remaining, l.currency)}`}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {doneAll && (
              <div className={`rounded-xl px-3 py-2 text-sm font-semibold ${green}`}>
                الحصيلة النهائية: {borrow ? "أخدت" : "سلّفت"} {qty(l.grams, l.currency)} بـ {formatEGP(l.value)}، و{borrow ? "رديتها" : "استلمتها"} كلها بـ {formatEGP(l.paidValue)}
                {l.currency !== "EGP" && <> — <Result v={l.gain} /></>}
              </div>
            )}
          </div>
        );
      })}
      <LegacyDebtsTable g={g} />
      {paying && (
        <RepayMonthDialog
          loan={paying.loan}
          month={paying.month}
          grams={paying.grams}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            refresh();
          }}
        />
      )}
    </>
  );
}

function RepayMonthDialog({ loan, month, grams: g0, onClose, onDone }: { loan: GoldLoan; month: string; grams: number; onClose: () => void; onDone: () => void }) {
  const borrow = loan.direction === "borrow";
  const [grams, setGrams] = useState(String(g0));
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const method = loan.currency ? (loan.method ? "hassan" : "") : "hassan";
  const [error, setError] = useState("");
  const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
  const gain = loan.currency !== "EGP" && Number(grams) > 0 && Number(price) > 0 ? (borrow ? 1 : -1) * Number(grams) * (loan.price - Number(price)) : null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await goldApi.add({ kind: "loan", direction: "repay", ref_id: loan.id, party: loan.party ?? undefined, date, grams: Number(grams), price: loan.currency === "EGP" ? 1 : Number(price), karat: loan.karat ?? undefined, method: method || null, plan_month: month });
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  return (
    <Modal title={`${borrow ? "سداد" : "استلام"} ${loan.currency ? "دين" : "دهب"} — ${mName(month)}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 text-sm">
        <div className="bg-slate-50 rounded-xl p-3">
          {loan.currency === "EGP"
            ? "دين بالجنيه المصري — اكتب المبلغ اللي بتسدده."
            : `${borrow ? "أخدت" : "سلّفت"} بسعر ${formatEGP(loan.price)}. اكتب ${loan.currency ? "المبلغ" : "الجرامات"} و${rateName(loan.currency)} النهارده.`}
        </div>
        <label className="grid gap-1 font-semibold text-slate-600">
          {loan.currency ? "المبلغ" : "الجرامات"}
          <input type="number" min="0" step="any" value={grams} onChange={(e) => setGrams(e.target.value)} className={cls} />
        </label>
        {loan.currency !== "EGP" && (
          <label className="grid gap-1 font-semibold text-slate-600">
            {rateName(loan.currency)} اللي {borrow ? "اشتريت" : "استلمت"} بيه
            <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={cls} autoFocus />
          </label>
        )}
        <label className="grid gap-1 font-semibold text-slate-600">
          التاريخ
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
        </label>
        {gain != null && (
          <div className="text-base font-bold">
            كده <span className={gain >= 0 ? "text-emerald-700" : "text-rose-600"}>{gain >= 0 ? "كسبت" : "خسرت"} {formatEGP(Math.abs(gain))}</span>
          </div>
        )}
        {error && <div className="text-rose-600 font-semibold">{error}</div>}
        <button type="submit" disabled={!Number(grams) || (loan.currency !== "EGP" && !Number(price))} className="bg-primary text-white rounded-lg py-2.5 font-bold disabled:opacity-50">
          سجّل
        </button>
      </form>
    </Modal>
  );
}

// جدول الديون (الدهب): كل سلفة وردّها — الوزن، سعر الشرا، سعر البيع، والفرق
function LegacyDebtsTable({ g }: { g: GoldSummary }) {
  const loans = g.loans.filter((l) => !l.plan);
  if (!loans.length) return null;
  const rows = loans.flatMap((l) =>
    l.repays.length
      ? l.repays.map((r) => ({ key: `${l.id}-${r.id}`, month: r.date.slice(0, 7), who: `${l.direction === "borrow" ? "من" : "لـ"} ${l.party ?? ""}`, grams: r.grams, currency: l.currency, buy: l.price, sell: r.price, diff: r.gain }))
      : [{ key: `${l.id}`, month: l.date.slice(0, 7), who: `${l.direction === "borrow" ? "من" : "لـ"} ${l.party ?? ""}`, grams: l.remaining, currency: l.currency, buy: l.price, sell: null as number | null, diff: null as number | null }],
  );
  return (
    <div className="bg-white rounded-card shadow-card p-4 space-y-2">
      <h3 className="font-bold text-slate-800">جدول الديون</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>م</th>
              <th className={th}>الشهر</th>
              <th className={th}>مع مين</th>
              <th className={th}>الوزن / المبلغ</th>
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
                <td className={td}>{qty(r.grams, r.currency)}</td>
                <td className={td}>{formatEGP(r.buy)}</td>
                <td className={td}>{r.sell == null ? "لسه" : formatEGP(r.sell)}</td>
                <td className={`${td} font-bold ${r.diff == null ? "" : r.diff >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{r.diff == null ? "—" : formatEGP(r.diff)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-extrabold">
              <td colSpan={6} className={`${td} bg-slate-100`}>المكسب / الخسارة</td>
              <td className={`${td} bg-slate-200 ${loans.reduce((t, l) => t + l.gain, 0) >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{formatEGP(loans.reduce((t, l) => t + l.gain, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
