// الديون: دهب (بالجرام) أو فلوس — جنيه مصري (من غير مكسب ولا خسارة) أو عملة
// بسعرها يوم الدين وسعرها يوم السداد.
export const CURRENCIES = [
  { code: "EGP", label: "جنيه مصري", unit: "ج.م" },
  { code: "USD", label: "دولار", unit: "دولار" },
  { code: "EUR", label: "يورو", unit: "يورو" },
  { code: "SAR", label: "ريال سعودي", unit: "ريال" },
] as const;

export const isForeign = (c?: string | null) => !!c && c !== "EGP";
export const unitOf = (c?: string | null) => (c ? CURRENCIES.find((x) => x.code === c)?.unit ?? c : "جم");
export const qty = (n: number, c?: string | null) => `${Number(n.toFixed(3)).toLocaleString("en-US")} ${unitOf(c)}`;
/** «سعر الجرام» أو «سعر الدولار» */
export const rateName = (c?: string | null) => (c ? `سعر ال${CURRENCIES.find((x) => x.code === c)?.unit ?? c}` : "سعر الجرام");
