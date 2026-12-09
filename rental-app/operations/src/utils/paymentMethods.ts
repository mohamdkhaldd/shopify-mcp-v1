import { person } from "../person";
import { PaymentMethod } from "../api/types";

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "wallet", label: "اكسيس باي" },
  { value: "instapay", label: "انستا باي" },
  { value: "cash", label: "كاش" },
  { value: "vodafone_cash", label: "فودفون كاش" },
];

// اسم خزنة صاحب الكوميشن لو انت كتبته
let hassanTreasuryLabel = "";
export const hassanLabel = () => hassanTreasuryLabel || `خزنة ${person()}`;

export function paymentMethodLabel(value: string | null): string {
  if (value === "custody") return "عهدة";
  if (value === "car") return "من فلوس العربية";
  if (value === "store") return "من المخزن";
  if (value === "hassan") return hassanLabel();
  return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value ?? "—";
}

// أسماء الخزن اللي انت كاتبها — بتتحمل أول ما البرنامج يفتح وبعد أي تغيير
export function setAccountLabels(labels: Record<string, string>) {
  hassanTreasuryLabel = labels.hassan ?? "";
  for (const m of PAYMENT_METHODS) if (labels[m.value]) m.label = labels[m.value];
  // خزن جديدة انت ضفتها
  for (const [value, label] of Object.entries(labels)) {
    if (value !== "hassan" && !PAYMENT_METHODS.some((m) => m.value === value)) PAYMENT_METHODS.push({ value, label });
  }
}

// في صفحة صاحب الكوميشن: خزنته الأول، وبعدين خزن الشركة
export const HASSAN_METHODS: { value: string; label: string }[] = new Proxy([] as { value: string; label: string }[], {
  get(_t, k) {
    const list = [{ value: "hassan", label: hassanLabel() }, ...PAYMENT_METHODS];
    return (list as unknown as Record<string | symbol, unknown>)[k as string];
  },
});
