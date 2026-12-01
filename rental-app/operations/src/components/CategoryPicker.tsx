import { useEffect, useState } from "react";
import { ExpenseCategory } from "../api/types";
import { EXPENSE_GROUPS } from "../utils/expenseGroups";

// اختيار المصروف على خطوتين: النوع العام (إدارية، سائق، أعطال، نثريات، صيانة
// دورية، تطوير) وبعدين البند اللي تحته (زيت، فلاتر…). البنود بتتضاف من الإعدادات.
export default function CategoryPicker({
  categories,
  value,
  onChange,
  className = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white",
  emptyLabel = "اختر البند",
}: {
  categories: ExpenseCategory[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  emptyLabel?: string;
}) {
  const current = categories.find((c) => String(c.id) === value);
  const [grp, setGrp] = useState<string>(current?.grp ?? "");
  useEffect(() => {
    if (current?.grp) setGrp(current.grp);
  }, [current?.grp]);
  const items = categories.filter((c) => (c.grp ?? "petty") === grp);
  return (
    <span className="inline-flex gap-1.5 flex-wrap">
      <select
        value={grp}
        onChange={(e) => {
          setGrp(e.target.value);
          const only = categories.filter((c) => (c.grp ?? "petty") === e.target.value);
          onChange(only.length === 1 ? String(only[0].id) : "");
        }}
        className={className}
        aria-label="نوع المصروف العام"
      >
        <option value="">النوع العام</option>
        {EXPENSE_GROUPS.map((g) => (
          <option key={g.key} value={g.key}>
            {g.label}
          </option>
        ))}
      </select>
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={!grp} className={`${className} disabled:opacity-50`} aria-label="البند">
        <option value="">{grp && !items.length ? "مفيش بنود — ضيفها من الإعدادات" : emptyLabel}</option>
        {items.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </span>
  );
}
