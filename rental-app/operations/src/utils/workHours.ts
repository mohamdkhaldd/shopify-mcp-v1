/**
 * ساعات الشغل من «من – إلى». اليوم العادي ٩ ساعات (٨ شغل + ١ غدا): الساعة اللي
 * بعد الـ ٨ لحد الـ ٩ هي الغدا ومبتتحسبش، ولو اشتغلها (lunch) بتتحسب زيادة.
 * «إلى» قبل «من» = الشغل عدّى نص الليل. (نفس حساب electron/calc.js)
 */
export function workHours(start: string, end: string, lunch: boolean): number | null {
  const mins = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = mins(start);
  const b = mins(end);
  if (a == null || b == null || a === b) return null;
  const span = (b - a + (b < a ? 24 * 60 : 0)) / 60;
  const hours = span - Math.min(1, Math.max(0, span - 8)) + (lunch ? 1 : 0);
  return Math.round(hours * 100) / 100;
}
