import { FormEvent, useState } from "react";
import { expenseCategoriesApi } from "../../api/client";
import { toast } from "../../components/Dialogs";
import { ExpenseGroup } from "../../utils/expenseGroups";

export const PALETTE = ["#2563eb", "#d97706", "#e11d48", "#9333ea", "#16a34a", "#0284c7", "#0f766e", "#be185d", "#854d0e", "#475569"];
export const errorText = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** اسم النوع الكبير ولونه — جديد (من غير group) أو تعديل */
export default function ExpenseGroupForm({ group, onDone }: { group?: ExpenseGroup; onDone: () => void }) {
  const [label, setLabel] = useState(group?.label ?? "");
  const [color, setColor] = useState(group?.color ?? PALETTE[6]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await expenseCategoriesApi.saveGroup({ key: group?.key, label, color });
      if (!group) setLabel("");
      onDone();
    } catch (x) {
      toast(errorText(x), "bad");
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="اسم نوع كبير جديد (زي: مصاريف إدارية)"
        className="flex-1 min-w-[180px] rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
      />
      <span className="flex items-center gap-1 flex-wrap" aria-label="اللون">
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            aria-label={`لون ${c}`}
            className={`w-6 h-6 rounded-full border-2 ${color === c ? "border-slate-900" : "border-white"}`}
            style={{ background: c }}
          />
        ))}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} title="أي لون تاني" className="w-8 h-8 rounded cursor-pointer" />
      </span>
      <button type="submit" disabled={!label.trim()} className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
        {group ? "حفظ" : "إضافة نوع"}
      </button>
    </form>
  );
}
