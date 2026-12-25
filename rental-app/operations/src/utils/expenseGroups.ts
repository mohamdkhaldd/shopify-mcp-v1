import { useEffect, useState } from "react";
import { expenseCategoriesApi } from "../api/client";

// الأنواع العامة للمصروفات — انت اللي بتكتب اسمها وتختار لونها من الإعدادات
export interface ExpenseGroup {
  key: string;
  label: string;
  color: string;
}

export function useExpenseGroups() {
  const [groups, setGroups] = useState<ExpenseGroup[]>([]);
  const reload = () => expenseCategoriesApi.groups().then(setGroups);
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { groups, reload };
}

const mix = (hex: string, amount: number, base: number) => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "64748b", 16);
  const part = (v: number) => Math.round(v * amount + base * (1 - amount));
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => part(v).toString(16).padStart(2, "0")).join("")}`;
};
// لون لكل نوع (بيتطبع كمان): العنوان أغمق والسطور أفتح
export const groupColors = (color?: string) => ({
  head: mix(color ?? "", 0.3, 255),
  row: mix(color ?? "", 0.07, 255),
  text: mix(color ?? "", 0.55, 0),
});
