/**
 * صافي أيام الشغل: ساعات الخصم (اليوم اللي اشتغل أقل من الأساسي) بتتشال من
 * الأوفر تايم — يعني ٧ ساعات يوم + ٩ ساعات يوم = يومين كاملين بالظبط.
 * الأرقام كلها بالساعات (مش ملّي).
 */
export interface NetWork {
  /** مجموع ساعات النقص في الأيام القصيرة */
  deficit: number;
  /** مجموع ساعات الأوفر تايم */
  overtime: number;
  /** الأوفر − الخصم (سالب = لسه عليه ساعات ناقصة) */
  net: number;
  /** صافي الشغل كأيام كاملة + ساعات زيادة */
  fullDays: number;
  extraHours: number;
  /** الساعات الأساسية لليوم اللي اتحسب عليها */
  base: number;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function netWork(days: { base: number; actual: number }[]): NetWork | null {
  const worked = days.filter((d) => d.base > 0);
  if (!worked.length) return null;
  let deficit = 0;
  let overtime = 0;
  let total = 0;
  const freq = new Map<number, number>();
  for (const d of worked) {
    deficit += Math.max(0, d.base - d.actual);
    overtime += Math.max(0, d.actual - d.base);
    total += d.actual;
    freq.set(d.base, (freq.get(d.base) ?? 0) + 1);
  }
  const base = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  total = round(total);
  const fullDays = Math.floor(round(total / base));
  return { deficit: round(deficit), overtime: round(overtime), net: round(overtime - deficit), fullDays, extraHours: round(total - fullDays * base), base };
}
