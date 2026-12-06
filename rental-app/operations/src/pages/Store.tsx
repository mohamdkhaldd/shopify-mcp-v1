import { FormEvent, useEffect, useState } from "react";
import { StoreMove, StorePurchase, StoreStock, equipmentApi, expenseCategoriesApi, storeApi } from "../api/client";
import { ExpenseCategory } from "../api/types";
import Modal from "../components/Modal";
import CategoryPicker, { resolveCategory } from "../components/CategoryPicker";
import PrintButton from "../components/PrintButton";
import { PrintHeader } from "../components/PrintSignoff";
import { ask } from "../components/Dialogs";
import Icon from "../components/Icon";
import { formatEGP } from "../utils/format";
import { PAYMENT_METHODS, paymentMethodLabel } from "../utils/paymentMethods";

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
const q = (v: number) => Number(v.toFixed(2)).toLocaleString("en-US");

// المخزن: الحاجات اللي اتشرت ومتخزنة عندك — مين اشتراها، شايلها فين، فاضل
// منها كام. ولما تطلع حاجة: على معدة (بتتسجل مصروف عليها) أو عهدة مع حد.
export default function Store() {
  const [data, setData] = useState<{ stock: StoreStock[]; purchases: StorePurchase[]; moves: StoreMove[] } | null>(null);
  const [buying, setBuying] = useState(false);
  const [issuing, setIssuing] = useState<StoreStock | null>(null);
  const [tab, setTab] = useState<"stock" | "purchases" | "moves">("stock");
  const refresh = () => storeApi.summary().then(setData);
  useEffect(() => {
    refresh();
  }, []);

  const totalValue = (data?.stock ?? []).reduce((s, x) => s + x.value, 0);
  return (
    <div className="space-y-6">
      <PrintHeader title="المخزن" />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">المخزن والمشتريات</h1>
          <p className="text-sm text-slate-500 mt-1">
            الحاجات اللي اشتريتها ومتخزنة: مين اشتراها، شايلها فين، وفاضل منها كام. ولما تطلع حاجة على معدة بتتسجل مصروف عليها (من غير ما تطلع من الخزنة تاني)، أو تديها عهدة لحد.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setBuying(true)} className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-bold hover:bg-primary-dark">
            + اشتريت حاجة
          </button>
          <PrintButton />
        </div>
      </div>

      {!data ? (
        <div className="text-sm text-slate-400">جاري التحميل...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-card shadow-card p-4">
              <div className="text-xs text-slate-500">أصناف في المخزن</div>
              <div className="text-2xl font-extrabold text-slate-900">{data.stock.filter((x) => x.left > 0.0001).length}</div>
            </div>
            <div className="bg-white rounded-card shadow-card p-4">
              <div className="text-xs text-slate-500">قيمة اللي في المخزن دلوقتي</div>
              <div className="text-2xl font-extrabold text-slate-900">{formatEGP(totalValue)}</div>
            </div>
            <div className="bg-white rounded-card shadow-card p-4">
              <div className="text-xs text-slate-500">مرات الشرا</div>
              <div className="text-2xl font-extrabold text-slate-900">{data.purchases.length}</div>
            </div>
          </div>

          <div className="no-print flex gap-2">
            {(
              [
                ["stock", "اللي في المخزن"],
                ["purchases", "المشتريات"],
                ["moves", "اللي طلع من المخزن"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? "bg-primary text-white" : "bg-white text-slate-600 shadow-card"}`}>
                {label}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-card shadow-card p-4 overflow-x-auto">
            {tab === "stock" &&
              (data.stock.length === 0 ? (
                <div className="text-sm text-slate-400 p-4 text-center">المخزن فاضي — دوس «اشتريت حاجة».</div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-100">
                      <th className="text-start py-2">الصنف</th>
                      <th className="text-start py-2">فاضل</th>
                      <th className="text-start py-2">اتشرى / طلع</th>
                      <th className="text-start py-2">متوسط السعر</th>
                      <th className="text-start py-2">القيمة</th>
                      <th className="text-start py-2">شايله فين</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.stock.map((x) => (
                      <tr key={x.item} className="border-b border-slate-50">
                        <td className="py-2 font-semibold text-slate-800">{x.item}</td>
                        <td className={`py-2 font-bold ${x.left > 0.0001 ? "text-slate-900" : "text-slate-300"}`}>
                          {q(x.left)} {x.unit ?? ""}
                        </td>
                        <td className="py-2 text-slate-500">
                          {q(x.bought)} / {q(x.out)}
                        </td>
                        <td className="py-2 text-slate-500">{formatEGP(x.avg)}</td>
                        <td className="py-2 text-slate-700">{formatEGP(x.value)}</td>
                        <td className="py-2 text-slate-500">{x.locations.join("، ") || "—"}</td>
                        <td className="py-2 text-end no-print">
                          {x.left > 0.0001 && (
                            <button onClick={() => setIssuing(x)} className="rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-bold hover:bg-primary-dark">
                              طلّع منه
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            {tab === "purchases" && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-100">
                    <th className="text-start py-2">التاريخ</th>
                    <th className="text-start py-2">الصنف</th>
                    <th className="text-start py-2">الكمية × السعر</th>
                    <th className="text-start py-2">الإجمالي</th>
                    <th className="text-start py-2">اشتراه</th>
                    <th className="text-start py-2">شايله فين</th>
                    <th className="text-start py-2">من</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.purchases.map((p) => (
                    <tr key={p.id} className="border-b border-slate-50">
                      <td className="py-2 text-slate-500">{p.date}</td>
                      <td className="py-2 font-semibold text-slate-800">
                        {p.item}
                        {p.supplier && <span className="text-xs text-slate-400"> — {p.supplier}</span>}
                      </td>
                      <td className="py-2 text-slate-500">
                        {q(p.qty)} {p.unit ?? ""} × {formatEGP(p.unit_price)}
                      </td>
                      <td className="py-2 font-bold">{formatEGP(p.qty * p.unit_price)}</td>
                      <td className="py-2 text-slate-500">{p.bought_by ?? "—"}</td>
                      <td className="py-2 text-slate-500">{p.location ?? "—"}</td>
                      <td className="py-2 text-slate-500">{p.method ? paymentMethodLabel(p.method) : "مش من الخزنة"}</td>
                      <td className="py-2 text-end no-print">
                        <button
                          onClick={async () => {
                            if (!(await ask(`تمسح شرا «${p.item}»؟`))) return;
                            await storeApi.deletePurchase(p.id);
                            refresh();
                          }}
                          className="text-rose-500"
                          aria-label="امسح"
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.purchases.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-4 text-center text-slate-400">
                        مفيش مشتريات.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {tab === "moves" && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-100">
                    <th className="text-start py-2">التاريخ</th>
                    <th className="text-start py-2">الصنف</th>
                    <th className="text-start py-2">الكمية</th>
                    <th className="text-start py-2">راح فين</th>
                    <th className="text-start py-2">ملاحظة</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.moves.map((m) => (
                    <tr key={m.id} className="border-b border-slate-50">
                      <td className="py-2 text-slate-500">{m.date}</td>
                      <td className="py-2 font-semibold text-slate-800">{m.item}</td>
                      <td className="py-2">{q(m.qty)}</td>
                      <td className="py-2 text-slate-600">{m.kind === "equipment" ? `على معدة ${m.equipment_name ?? ""}` : m.kind === "custody" ? `عهدة مع ${m.holder ?? ""}` : "حاجة تانية"}</td>
                      <td className="py-2 text-slate-500">{m.note ?? "—"}</td>
                      <td className="py-2 text-end no-print">
                        <button
                          onClick={async () => {
                            if (!(await ask(`تمسح الحركة دي؟ «${m.item}» هترجع المخزن${m.kind === "equipment" ? " والمصروف هيتشال من المعدة" : ""}.`))) return;
                            await storeApi.deleteMove(m.id);
                            refresh();
                          }}
                          className="text-rose-500"
                          aria-label="امسح"
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.moves.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-400">
                        لسه مطلعش حاجة.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {buying && <BuyDialog known={data?.stock ?? []} onClose={() => setBuying(false)} onDone={() => { setBuying(false); refresh(); }} />}
      {issuing && <IssueDialog stock={issuing} onClose={() => setIssuing(null)} onDone={() => { setIssuing(null); refresh(); }} />}
    </div>
  );
}

function BuyDialog({ known, onClose, onDone }: { known: StoreStock[]; onClose: () => void; onDone: () => void }) {
  const [p, setP] = useState({ date: todayISO(), item: "", qty: "", unit: "", unit_price: "", bought_by: "", location: "", supplier: "", method: "cash", note: "" });
  const [error, setError] = useState("");
  const set = (k: keyof typeof p) => (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await storeApi.buy({ ...p, qty: Number(p.qty), unit_price: Number(p.unit_price) || 0, method: p.method || null });
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  const total = (Number(p.qty) || 0) * (Number(p.unit_price) || 0);
  return (
    <Modal title="اشتريت حاجة للمخزن" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 text-sm">
        <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
          الصنف
          <input list="store-items" value={p.item} onChange={set("item")} placeholder="زي: زيت 15W40، فلتر هوا، شاكوش" className={cls} autoFocus />
          <datalist id="store-items">
            {known.map((k) => (
              <option key={k.item} value={k.item} />
            ))}
          </datalist>
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          الكمية
          <input type="number" min="0" step="any" value={p.qty} onChange={set("qty")} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          الوحدة
          <input value={p.unit} onChange={set("unit")} placeholder="لتر، قطعة، جركن…" className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          سعر الوحدة
          <input type="number" min="0" step="any" value={p.unit_price} onChange={set("unit_price")} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          التاريخ
          <input type="date" value={p.date} onChange={set("date")} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          مين اشتراها
          <input value={p.bought_by} onChange={set("bought_by")} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          شايلها فين
          <input value={p.location} onChange={set("location")} placeholder="المخزن، الورشة، العربية…" className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          اتشرت من (المحل/المورد)
          <input value={p.supplier} onChange={set("supplier")} className={cls} />
        </label>
        <label className="grid gap-1 font-semibold text-slate-600">
          الفلوس طلعت من
          <select value={p.method} onChange={set("method")} className={cls}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
            <option value="">مش من الخزنة</option>
          </select>
        </label>
        <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
          ملاحظة
          <input value={p.note} onChange={set("note")} className={cls} />
        </label>
        {total > 0 && <div className="sm:col-span-2 font-bold text-slate-800">الإجمالي: {formatEGP(total)}</div>}
        {error && <div className="sm:col-span-2 text-rose-600 font-semibold">{error}</div>}
        <button type="submit" disabled={!p.item.trim() || !p.qty} className="sm:col-span-2 bg-primary text-white rounded-lg py-2.5 font-bold disabled:opacity-50">
          سجّل
        </button>
      </form>
    </Modal>
  );
}

function IssueDialog({ stock, onClose, onDone }: { stock: StoreStock; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<"equipment" | "custody" | "other">("equipment");
  const [qty, setQty] = useState("1");
  const [date, setDate] = useState(todayISO());
  const [eqId, setEqId] = useState("");
  const [cat, setCat] = useState("");
  const [holder, setHolder] = useState("");
  const [note, setNote] = useState("");
  const [equipment, setEquipment] = useState<{ id: number; name: string }[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    equipmentApi.list().then(setEquipment);
    expenseCategoriesApi.list().then(setCategories);
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await storeApi.issue({ item: stock.item, qty: Number(qty), date, kind, equipment_id: eqId ? Number(eqId) : undefined, category_id: await resolveCategory(cat), holder, note });
      onDone();
    } catch (x) {
      setError((x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    }
  }
  return (
    <Modal title={`طلّع من المخزن — ${stock.item}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <div className="text-slate-500">
          فاضل {q(stock.left)} {stock.unit ?? ""} — متوسط سعر الوحدة {formatEGP(stock.avg)}
        </div>
        <div className="flex gap-2">
          {(
            [
              ["equipment", "على معدة"],
              ["custody", "عهدة مع حد"],
              ["other", "حاجة تانية"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`flex-1 rounded-full py-2 font-bold ${kind === k ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 font-semibold text-slate-600">
            الكمية
            <input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} className={cls} />
          </label>
          <label className="grid gap-1 font-semibold text-slate-600">
            التاريخ
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cls} />
          </label>
          {kind === "equipment" && (
            <>
              <label className="grid gap-1 font-semibold text-slate-600">
                المعدة
                <select value={eqId} onChange={(e) => setEqId(e.target.value)} className={cls}>
                  <option value="">اختار</option>
                  {equipment.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-1 font-semibold text-slate-600">
                نوع المصروف
                <CategoryPicker categories={categories} value={cat} onChange={setCat} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white" />
              </div>
            </>
          )}
          {kind === "custody" && (
            <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
              مع مين
              <input value={holder} onChange={(e) => setHolder(e.target.value)} className={cls} />
            </label>
          )}
          <label className="grid gap-1 font-semibold text-slate-600 sm:col-span-2">
            ملاحظة
            <input value={note} onChange={(e) => setNote(e.target.value)} className={cls} />
          </label>
        </div>
        {kind === "equipment" && <div className="text-xs text-slate-500">هيتسجل مصروف على المعدة بـ {formatEGP((Number(qty) || 0) * stock.avg)} — ومش هيطلع من الخزنة تاني (اتدفع وقت الشرا).</div>}
        {error && <div className="text-rose-600 font-semibold">{error}</div>}
        <button type="submit" className="w-full bg-primary text-white rounded-lg py-2.5 font-bold">
          طلّع
        </button>
      </form>
    </Modal>
  );
}
