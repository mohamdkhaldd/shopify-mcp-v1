import { useEffect, useId, useState } from "react";
import { ExpenseCategory } from "../api/types";
import { expenseCategoriesApi } from "../api/client";
import { useExpenseGroups } from "../utils/expenseGroups";

// المصروف على خطوتين: تختار النوع العام (إدارية، سائق، أعطال، نثريات، صيانة
// دورية، تطوير) وبعدين تكتب البند بنفسك (زيت 15W40، كاوتش أمامي…) — والبنود
// اللي كتبتها قبل كده بتطلعلك اقتراحات. القيمة: رقم البند، أو «new:نوع:اسم»
// لبند جديد بيتعمل وقت الحفظ (resolveCategory).
export async function resolveCategory(value: string): Promise<number | null> {
  if (!value) return null;
  if (value.startsWith("new:")) {
    const [, grp, ...rest] = value.split(":");
    return expenseCategoriesApi.ensure(grp, rest.join(":"));
  }
  return Number(value) || null;
}

export default function CategoryPicker({
  categories,
  value,
  onChange,
  className = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white",
}: {
  categories: ExpenseCategory[];
  value: string;
  onChange: (v: string) => void;
  className?: string;
  emptyLabel?: string;
}) {
  const listId = useId();
  const { groups } = useExpenseGroups();
  const current = categories.find((c) => String(c.id) === value);
  const [grp, setGrp] = useState<string>(current?.grp ?? (value.startsWith("new:") ? value.split(":")[1] : ""));
  const [text, setText] = useState(current?.name ?? (value.startsWith("new:") ? value.split(":").slice(2).join(":") : ""));
  // الفورم اتمسح بعد الحفظ
  useEffect(() => {
    if (!value) setText("");
    else if (current) {
      setText(current.name);
      if (current.grp) setGrp(current.grp);
    }
  }, [value, current?.id]);
  const items = categories.filter((c) => (c.grp ?? "petty") === grp);
  const pick = (g: string, name: string) => {
    const n = name.trim();
    if (!g || !n) return onChange("");
    const hit = categories.find((c) => c.name === n && (c.grp ?? "petty") === g);
    onChange(hit ? String(hit.id) : `new:${g}:${n}`);
  };
  return (
    <span className="inline-flex gap-1.5 flex-wrap">
      <select
        value={grp}
        onChange={(e) => {
          setGrp(e.target.value);
          pick(e.target.value, text);
        }}
        className={className}
        aria-label="نوع المصروف العام"
      >
        <option value="">النوع العام</option>
        {groups.map((g) => (
          <option key={g.key} value={g.key}>
            {g.label}
          </option>
        ))}
      </select>
      <input
        list={listId}
        value={text}
        disabled={!grp}
        onChange={(e) => {
          setText(e.target.value);
          pick(grp, e.target.value);
        }}
        placeholder={grp ? "اكتب البند (زيت، كاوتش…)" : "اختار النوع الأول"}
        className={`${className} min-w-[150px] disabled:opacity-50`}
        aria-label="البند"
      />
      <datalist id={listId}>
        {items.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
    </span>
  );
}
