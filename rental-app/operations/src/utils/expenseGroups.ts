// نفس الأنواع العامة اللي في operations/electron/expenseGroups.js
export const EXPENSE_GROUPS = [
  { key: "admin", label: "مصاريف إدارية" },
  { key: "driver", label: "سائق" },
  { key: "breakdown", label: "أعطال" },
  { key: "petty", label: "نثريات" },
  { key: "maintenance", label: "صيانة دورية" },
  { key: "development", label: "تطوير" },
] as const;
export type ExpenseGroupKey = (typeof EXPENSE_GROUPS)[number]["key"];
export const groupLabel = (k?: string | null) => EXPENSE_GROUPS.find((g) => g.key === k)?.label ?? "نثريات";
