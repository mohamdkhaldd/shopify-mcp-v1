import { person } from "../person";
import { PaymentMethod } from "../api/types";

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "wallet", label: "اكسيس باي" },
  { value: "instapay", label: "انستا باي" },
  { value: "cash", label: "كاش" },
  { value: "vodafone_cash", label: "فودفون كاش" },
];

export function paymentMethodLabel(value: string | null): string {
  if (value === "custody") return "عهدة";
  if (value === "car") return "من فلوس العربية";
  if (value === "store") return "من المخزن";
  if (value === "hassan") return `خزنة ${person()}`;
  return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value ?? "—";
}

// أسماء الخزن اللي انت كاتبها — بتتحمل أول ما البرنامج يفتح وبعد أي تغيير
export function setAccountLabels(labels: Record<string, string>) {
  for (const m of PAYMENT_METHODS) if (labels[m.value]) m.label = labels[m.value];
}

// في صفحة صاحب الكوميشن: خزنته الأول، وبعدين خزن الشركة
export const HASSAN_METHODS: { value: string; label: string }[] = new Proxy([] as { value: string; label: string }[], {
  get(_t, k) {
    const list = [{ value: "hassan", label: `خزنة ${person()}` }, ...PAYMENT_METHODS];
    return (list as unknown as Record<string | symbol, unknown>)[k as string];
  },
});
