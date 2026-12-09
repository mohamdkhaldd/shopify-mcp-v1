import { FormEvent, useEffect, useState } from "react";
import { equipmentApi, tempPartnersApi, TempPartner } from "../../api/client";
import Modal from "../../components/Modal";
import { ask } from "../../components/Dialogs";
import Icon from "../../components/Icon";
import { formatEGP } from "../../utils/format";
import { monthLabel } from "../../utils/months";
import { PAYMENT_METHODS, paymentMethodLabel } from "../../utils/paymentMethods";

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
const mName = (m: string) => `${monthLabel(m)} ${m.slice(0, 4)}`;

// الشراكة المؤقتة: حد إداك فلوس لفترة، وبتطلعله نسبة من يومية معدة (سعر
// المقاول — ولو مفيش مقاول السركي) لحد ما ترجعله فلوسه. نصيبه بيتخصم من ربح
// المعدة قبل الشركاء، زي الكوميشن.
export default function TempPartners() {
  const [list, setList] = useState<TempPartner[]>([]);
  const [editing, setEditing] = useState<Partial<TempPartner> | null>(null);
  const [paying, setPaying] = useState<{ tp: TempPartner; month?: string; amount?: number } | null>(null);
  const [returning, setReturning] = useState<TempPartner | null>(null);
  const refresh = () => tempPartnersApi.list().then(setList);
  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">الشراكة المؤقتة</h1>
          <p className="text-sm text-slate-500 mt-1">
            حد إداك فلوس لفترة، وبياخد نصيبه من كوميشن حسن على المعدة (مبلغ ثابت في كل يوم شغل، أو نسبة من الكوميشن) لحد ما ترجعله فلوسه. نصيبه بيتخصم من كوميشن حسن بس، وأرباح الشركاء مبتتأثرش.
          </p>
        </div>
        <button onClick={() => setEditing({ start_date: todayISO(), method_in: "cash" })} className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-bold hover:bg-primary-dark">
          + شراكة مؤقتة
        </button>
      </div>

      {list.length === 0 && <div className="bg-white rounded-card shadow-card p-8 text-center text-sm text-slate-400">مفيش شراكات مؤقتة.</div>}

      {list.map((t) => (
        <div key={t.id} className={`bg-white rounded-card shadow-card p-5 space-y-3 ${t.returned_at ? "opacity-70" : ""}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-lg font-extrabold text-slate-900">
                {t.name} <span className="text-sm font-semibold text-slate-500">— {t.equipment_name} — {t.mode === "fixed" ? `${formatEGP(t.day_amount)} في يوم الشغل` : t.mode === "stake" ? "حسب فلوسه على كل معدة" : `${t.pct}% من كوميشن حسن`}</span>
              </div>
              {t.mode === "stake" && t.stakes && (
                <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                  {t.stakes.map((s) => (
                    <span key={s.equipment_id}>
                      <b>{s.equipment_name}</b>: دخل {formatEGP(s.amount)} من سعر سوق {formatEGP(s.market_price)} = <b className="text-primary-dark">{s.pct}%</b>
                      {s.purchase_price ? ` (اتشرت بـ ${formatEGP(s.purchase_price)})` : ""}
                    </span>
                  ))}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-0.5">
                دفع {formatEGP(t.principal)} يوم {t.start_date}
                {t.method_in ? ` (دخلت ${paymentMethodLabel(t.method_in)})` : ""}
                {t.end_date ? ` — لحد ${t.end_date}` : ""}
                {t.returned_at ? ` — رجعتله فلوسه يوم ${t.returned_at}` : ""}
                {t.note ? ` — ${t.note}` : ""}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 no-print">
              {!t.returned_at && (
                <>
                  <button onClick={() => setPaying({ tp: t, amount: t.owed })} className="rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-bold">
                    ادفع أرباح
                  </button>
                  <button onClick={() => setReturning(t)} className="rounded-lg bg-slate-800 text-white px-3 py-1.5 text-xs font-bold">
                    رجّعتله فلوسه
                  </button>
                </>
              )}
              {t.returned_at && (
                <button
                  onClick={async () => {
                    await tempPartnersApi.undoReturn(t.id);
                    refresh();
                  }}
                  className="rounded-lg bg-slate-100 text-slate-600 px-3 py-1.5 text-xs font-bold"
                >
                  تراجع عن الرجوع
                </button>
              )}
              <button onClick={() => setEditing(t)} className="rounded-lg bg-slate-100 text-slate-600 px-3 py-1.5 text-xs font-bold">
                تعديل
              </button>
              <button
                onClick={async () => {
                  if (!(await ask(`تمسح الشراكة المؤقتة مع ${t.name}؟ أرباحه هترجع لربح المعدة.`))) return;
                  await tempPartnersApi.remove(t.id);
                  refresh();
                }}
                className="text-rose-500 px-1"
                aria-label="امسح"
              >
                <Icon name="trash" className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <Box label="أرباحه لحد دلوقتي" v={t.shareTotal} />
            <Box label="اتدفعله" v={t.paidTotal} />
            <Box label="باقي له أرباح" v={t.owed} strong />
            <Box label="فلوسه اللي لسه عندنا" v={t.principalOwed} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-400 border-b border-slate-100">
                  <th className="text-start py-1.5">الشهر</th>
                  <th className="text-start py-1.5">أيام الشغل</th>
                  <th className="text-start py-1.5">كوميشن حسن في المدة</th>
                  <th className="text-start py-1.5">نصيبه {t.mode === "fixed" ? "" : `${t.pct}%`}</th>
                  <th className="text-start py-1.5">اتدفع</th>
                  <th className="text-start py-1.5">الباقي</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => (
                  <tr key={r.month} className="border-b border-slate-50">
                    <td className="py-1.5 font-semibold">{mName(r.month)}</td>
                    <td className="py-1.5">{r.days}</td>
                    <td className="py-1.5">{formatEGP(r.base)}</td>
                    <td className="py-1.5 font-bold">{formatEGP(r.share)}</td>
                    <td className="py-1.5 text-emerald-700">{formatEGP(r.paid)}</td>
                    <td className={`py-1.5 font-bold ${r.remaining > 0.005 ? "text-rose-600" : "text-slate-300"}`}>{formatEGP(r.remaining)}</td>
                    <td className="py-1.5 text-end no-print">
                      {r.remaining > 0.005 && !t.returned_at && (
                        <button onClick={() => setPaying({ tp: t, month: r.month, amount: r.remaining })} className="text-xs font-bold text-primary">
                          ادفع الشهر ده
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {t.payments.length > 0 && (
            <details className="text-xs text-slate-600">
              <summary className="cursor-pointer font-semibold">الدفعات ({t.payments.length})</summary>
              <ul className="mt-1 space-y-1">
                {t.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    {p.date} — {formatEGP(p.amount)} — {paymentMethodLabel(p.method)}
                    {p.for_month ? ` — عن ${mName(p.for_month)}` : ""}
                    <button
                      onClick={async () => {
                        if (!(await ask("تمسح الدفعة دي؟"))) return;
                        await tempPartnersApi.deletePayment(p.id);
                        refresh();
                      }}
                      className="text-rose-500"
                      aria-label="امسح"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}

      {editing && <EditDialog t={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
      {paying && <PayDialog {...paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); refresh(); }} />}
      {returning && <ReturnDialog t={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); refresh(); }} />}
    </div>
  );
}

function Box({ label, v, strong }: { label: string; v: number; strong?: boolean }) {
  return (
    <div className={`rounded-xl py-2.5 ${strong ? "bg-primary-light" : "bg-slate-50"}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`font-extrabold ${strong ? "text-primary-dark" : "text-slate-800"}`}>{formatEGP(v)}</div>
    </div>
  );
}

function EditDialog({ t, onClose, onDone }: { t: Partial<TempPartner>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<TempPartner>>({ ...t, mode: t.mode ?? (t.id ? "pct" : "stake"), stakes: t.stakes?.length ? t.stakes : [{ equipment_id: 0, amount: 0, purchase_price: null, market_price: 0, pct: 0 }] });
  const isStake = f.mode === "stake";
  const [equipment, setEquipment] = useState<{ id: number; name: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    equipmentApi.list().then(setEquipment);
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await tempPartnersApi.save(f);
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  return (
    <Modal title={f.id ? "تعديل الشراكة المؤقتة" : "شراكة مؤقتة جديدة"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 text-sm">
        <label className="grid gap-1 font-semibold text-slate-600">
          اسمه
          <input value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} className={cls} autoFocus />
        </label>
        {!isStake && (
          <label className="grid gap-1 font-semibold text-slate-600">
            المعدة
            <select value={f.equipment_id ?? ""} onChange={(e) => setF({ ...f, equipment_id: Number(e.target.value) })} className={cls}>
              <option value="">اختار</option>
              {equipment.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!isStake && (
          <label className="grid gap-1 font-semibold text-slate-600">
            المبلغ اللي إداهولك
            <input type="number" min="0" step="any" value={f.principal ?? ""} onChange={(e) => setF({ ...f, principal: Number(e.target.value) })} className={cls} />
          </label>
        )}
        <label className="grid gap-1 font-semibold text-slate-600">
          بياخد من كوميشن حسن
          <select value={f.mode ?? "stake"} onChange={(e) => setF({ ...f, mode: e.target.value as "pct" | "fixed" | "stake" })} className={cls}>
            <option value="stake">نسبة من سعر السوق حسب فلوسه على كل معدة</option>
            <option value="pct">نسبة ثابتة من كوميشن حسن على معدة</option>
            <option value="fixed">مبلغ في كل يوم شغل على معدة</option>
          </select>
        </label>
        {isStake ? null : f.mode === "fixed" ? (
          <label className="grid gap-1 font-semibold text-slate-600">
            المبلغ في اليوم
            <input type="number" min="0" step="any" value={f.day_amount ?? ""} onChange={(e) => setF({ ...f, day_amount: Number(e.target.value) })} className={cls} />
          </label>
        ) : (
          <label className="grid gap-1 font-semibold text-slate-600">
            نسبته من كوميشن حسن على المعدة %
            <input type="number" min="0" max="100" step="any" value={f.pct ?? ""} onChange={(e) => setF({ ...f, pct: Number(e.target.value) })} className={cls} />
          </label>
        )}
        {isStake && (
          <div className="sm:col-span-2 space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="font-bold text-slate-700">
              فلوسه على كل معدة <span className="font-normal text-slate-400">— الإجمالي {formatEGP((f.stakes ?? []).reduce((a, x) => a + (Number(x.amount) || 0), 0))}</span>
            </div>
            <div className="text-[11px] text-slate-400">اكتب لكل معدة كام دخّل فيها وسعرها في السوق — نسبته = فلوسه ÷ سعر السوق، وبتتخصم من كوميشن حسن على المعدة دي.</div>
            {(f.stakes ?? []).map((st, i) => {
              const set = (patch: Partial<NonNullable<TempPartner["stakes"]>[number]>) => setF({ ...f, stakes: (f.stakes ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              const pct = Number(st.amount) > 0 && Number(st.market_price) > 0 ? Math.round((Number(st.amount) / Number(st.market_price)) * 10000) / 100 : null;
              return (
                <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                  <label className="grid gap-0.5 text-[11px] text-slate-400">
                    المعدة
                    <select value={st.equipment_id || ""} onChange={(e) => set({ equipment_id: Number(e.target.value) })} className={cls}>
                      <option value="">اختار</option>
                      {equipment.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-0.5 text-[11px] text-slate-400">
                    دخّل فيها
                    <input type="number" min="0" step="any" value={st.amount || ""} onChange={(e) => set({ amount: Number(e.target.value) })} className={cls} />
                  </label>
                  <label className="grid gap-0.5 text-[11px] text-slate-400">
                    اتشرت بكام
                    <input type="number" min="0" step="any" value={st.purchase_price ?? ""} onChange={(e) => set({ purchase_price: e.target.value ? Number(e.target.value) : null })} className={cls} />
                  </label>
                  <label className="grid gap-0.5 text-[11px] text-slate-400">
                    سعرها في السوق
                    <input type="number" min="0" step="any" value={st.market_price || ""} onChange={(e) => set({ market_price: Number(e.target.value) })} className={cls} />
                  </label>
                  <div className="flex items-center gap-2 pb-2">
                    <b className="text-primary-dark">{pct != null ? `${pct}%` : "—"}</b>
                    {(f.stakes ?? []).length > 1 && (
                      <button type="button" onClick={() => setF({ ...f, stakes: (f.stakes ?? []).filter((_, j) => j !== i) })} className="text-xs text-rose-500 font-semibold">
                        شيل
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <button type="button" onClick={() => setF({ ...f, stakes: [...(f.stakes ?? []), { equipment_id: 0, amount: 0, purchase_price: null, market_price: 0, pct: 0 }] })} className="text-xs font-semibold text-primary">
              + معدة تانية
            </button>
          </div>
        )}
        <label className="grid gap-1 font-semibold text-slate-600">
          من يوم
          <input type="date" value={f.start_date ?? ""} onChange={(e) => setF({ ...f, start_date: e.target.value })} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          لحد يوم (اختياري)
          <input type="date" value={f.end_date ?? ""} onChange={(e) => setF({ ...f, end_date: e.target.value || null })} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
          فلوسه دخلت فين
          <select value={f.method_in ?? ""} onChange={(e) => setF({ ...f, method_in: e.target.value || null })} className={cls}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
            <option value="">مش في الخزنة</option>
          </select>
        </label>
        <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
          ملاحظة
          <input value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} className={cls} />
        </label>
        {error && <div className="sm:col-span-2 text-rose-600 font-semibold">{error}</div>}
        <button type="submit" className="sm:col-span-2 bg-primary text-white rounded-lg py-2.5 font-bold">
          حفظ
        </button>
      </form>
    </Modal>
  );
}

function PayDialog({ tp, month, amount, onClose, onDone }: { tp: TempPartner; month?: string; amount?: number; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(String(Math.round((amount ?? 0) * 100) / 100));
  const [method, setMethod] = useState("cash");
  const [date, setDate] = useState(todayISO());
  return (
    <Modal title={`أرباح ${tp.name}${month ? ` — ${mName(month)}` : ""}`} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-3 text-sm">
        <input type="number" min="0" step="any" value={v} onChange={(e) => setV(e.target.value)} className={cls} />
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={cls}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
      </div>
      <button
        onClick={async () => {
          await tempPartnersApi.pay({ id: tp.id, date, amount: Number(v), method, for_month: month });
          onDone();
        }}
        className="mt-4 w-full bg-primary text-white rounded-lg py-2.5 font-bold"
      >
        ادفع
      </button>
    </Modal>
  );
}

function ReturnDialog({ t, onClose, onDone }: { t: TempPartner; onClose: () => void; onDone: () => void }) {
  const [method, setMethod] = useState("cash");
  const [date, setDate] = useState(todayISO());
  return (
    <Modal title={`رجّعت لـ ${t.name} فلوسه`} onClose={onClose}>
      <p className="text-sm text-slate-600 mb-3">
        هيطلع {formatEGP(t.principal)} من الخزنة، والشراكة هتقف من اليوم ده (مفيش أرباح بعده).
        {t.owed > 0.005 && <b className="text-rose-600"> لسه له أرباح {formatEGP(t.owed)} — ادفعها الأول أو بعدين.</b>}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={cls}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
      </div>
      <button
        onClick={async () => {
          await tempPartnersApi.returnPrincipal(t.id, date, method);
          onDone();
        }}
        className="mt-4 w-full bg-slate-800 text-white rounded-lg py-2.5 font-bold"
      >
        رجّعت
      </button>
    </Modal>
  );
}
