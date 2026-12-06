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

// لون لكل نوع (بيتطبع كمان): العنوان أغمق والسطور أفتح
export const GROUP_COLORS: Record<string, { head: string; row: string; text: string }> = {
  admin: { head: "#dbeafe", row: "#f1f6fe", text: "#1e3a8a" },
  driver: { head: "#fde68a", row: "#fffbeb", text: "#78350f" },
  breakdown: { head: "#fecdd3", row: "#fff1f2", text: "#881337" },
  petty: { head: "#e9d5ff", row: "#faf5ff", text: "#581c87" },
  maintenance: { head: "#bbf7d0", row: "#f0fdf4", text: "#14532d" },
  development: { head: "#bae6fd", row: "#f0f9ff", text: "#0c4a6e" },
};
