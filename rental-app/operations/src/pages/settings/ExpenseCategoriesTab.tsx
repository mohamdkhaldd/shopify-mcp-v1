import { FormEvent, useEffect, useState } from "react";
import { expenseCategoriesApi } from "../../api/client";
import { ExpenseCategory } from "../../api/types";
import Icon from "../../components/Icon";
import { toast } from "../../components/Dialogs";
import { useUndo } from "../../context/UndoContext";
import { person } from "../../person";
import { EXPENSE_GROUPS } from "../../utils/expenseGroups";

export default function ExpenseCategoriesTab() {
  const [items, setItems] = useState<ExpenseCategory[]>([]);
  const [name, setName] = useState("");
  const [countsAsCommission, setCountsAsCommission] = useState(false);
  const [grp, setGrp] = useState("maintenance");
  const [loading, setLoading] = useState(true);
  const { pushUndo } = useUndo();

  const refresh = () => expenseCategoriesApi.list().then(setItems);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await expenseCategoriesApi.create(trimmed, countsAsCommission, false, grp);
    setName("");
    setCountsAsCommission(false);
    await refresh();
  }

  // عادي / بيتحسب في الكوميشن / خزنة لوحدها (المكنيكي والسكن).
  async function handleMode(item: ExpenseCategory, mode: string) {
    await expenseCategoriesApi.update(item.id, item.name, mode === "commission", mode === "fund");
    await refresh();
  }

  async function handleDelete(id: number) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    setItems((list) => list.filter((i) => i.id !== id)); // يختفي فورًا، مش بعد ما الحفظ يخلص
    try {
      await expenseCategoriesApi.remove(id);
    } catch (e) {
      await refresh();
      toast((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "bad");
      return;
    }
    await refresh();
    pushUndo(`اتمسح نوع المصروف "${item.name}"`, async () => {
      await expenseCategoriesApi.create(item.name, item.counts_as_commission, !!item.own_fund, item.grp ?? undefined);
      await refresh();
    });
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-800 mb-1">أنواع المصروفات</h2>
      <p className="text-xs text-slate-500 mb-2">
        كل مصروف تحت نوع من الـ ٦ أنواع العامة (مصاريف إدارية، سائق، أعطال، نثريات، صيانة دورية، تطوير)، وتحت كل نوع البنود اللي بتكتبها انت (زي تحت الصيانة الدورية: زيت، فلاتر). مرتب
        السائق بيتحسب لوحده تحت «سائق».
      </p>
      <p className="text-xs text-slate-400 mb-4">
        "يتحسب في كوميشن {person()}": أي مصروف من النوع ده على أي معدة يتضاف لكوميشن {person()}. "خزنة لوحدها" (زي المكنيكي
        والسكن): بيدخل خزنة باسم النوع ده في صفحة {person()} ← الخزن، مش في الكوميشن.
      </p>

      <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2 mb-5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم البند (زي: زيت موتور، فلاتر)"
          className="flex-1 min-w-[160px] rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <select value={grp} onChange={(e) => setGrp(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white" aria-label="تحت أنهي نوع">
          {EXPENSE_GROUPS.map((g) => (
            <option key={g.key} value={g.key}>
              تحت: {g.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          <input
            type="checkbox"
            checked={countsAsCommission}
            onChange={(e) => setCountsAsCommission(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          يحسب في كوميشن {person()}
        </label>
        <button
          type="submit"
          className="shrink-0 flex items-center gap-1.5 bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark transition-colors"
        >
          <Icon name="settings" className="w-4 h-4" />
          إضافة بند
        </button>
      </form>

      {loading ? (
        <div className="text-sm text-slate-400">جاري التحميل...</div>
      ) : items.length === 0 ? (
        <div className="text-sm text-slate-400">لسه مفيش أنواع مصروفات مسجلة.</div>
      ) : (
        <div className="space-y-4">
          {EXPENSE_GROUPS.map((g) => {
            const list = items.filter((i) => (i.grp ?? "petty") === g.key);
            return (
              <div key={g.key} className="rounded-xl border border-slate-200">
                <div className="px-3 py-2 bg-slate-50 rounded-t-xl flex items-center justify-between">
                  <b className="text-sm text-slate-800">{g.label}</b>
                  <span className="text-xs text-slate-400">{g.key === "driver" ? "+ مرتب السائق لوحده" : `${list.length} بند`}</span>
                </div>
                {list.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-400">مفيش بنود تحته لسه.</div>
                ) : (
                  <ul className="divide-y divide-slate-50 px-3">
                    {list.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <span className="text-sm font-semibold text-slate-700">{item.name}</span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <select
                            value={item.grp ?? "petty"}
                            onChange={async (e) => {
                              await expenseCategoriesApi.setGroup(item.id, e.target.value);
                              refresh();
                            }}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white"
                            aria-label="انقله لنوع تاني"
                          >
                            {EXPENSE_GROUPS.map((x) => (
                              <option key={x.key} value={x.key}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={item.own_fund ? "fund" : item.counts_as_commission ? "commission" : "normal"}
                            onChange={(e) => handleMode(item, e.target.value)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white"
                          >
                            <option value="normal">مصروف عادي</option>
                            <option value="commission">يتحسب في كوميشن {person()}</option>
                            <option value="fund">خزنة لوحدها</option>
                          </select>
                          <button onClick={() => handleDelete(item.id)} className="text-xs text-rose-500 hover:text-rose-700 font-semibold">
                            حذف
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
