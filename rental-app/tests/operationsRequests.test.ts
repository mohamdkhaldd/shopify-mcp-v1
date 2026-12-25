import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { setupOperationsDatabase } from "../electron/operationsDb";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const makeShared = require("../operations/electron/shared.js");
const sections = ["dailyLogs", "dues", "gold", "hassanAccount", "hassanWorkers", "hassanLedger", "monthlyExpenses", "expenseCategories", "records"].map((n) => require(`../operations/electron/handlers/${n}.js`));
const { clearCalcCache, workHours } = require("../operations/electron/calc.js");

type Call = (c: string, a?: unknown) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
function ops() {
  const db = setupOperationsDatabase(new Database(":memory:"));
  const h: Record<string, (e: unknown, a: unknown) => unknown> = {};
  const ipc = { handle: (c: string, f: (e: unknown, a: unknown) => unknown) => (h[c] = f) };
  const shared = { ...makeShared(db), pushToCloud() {} };
  for (const s of sections) s(db, ipc, shared);
  require("../operations/electron/extras.js").registerExtraHandlers(db, { payrollSummary: shared.payrollSummary, partnersSummary: shared.partnersSummary }, ipc);
  const call: Call = (c, a = {}) => (clearCalcCache(), h[c](null, a));
  return { db, call, shared };
}

describe("التشغيل: مواعيد السركي", () => {
  it("من كذا لكذا: ساعة الغدا، الأوفر تايم والساعات الناقصة", () => {
    expect(workHours("08:00", "17:00", 0)).toBe(8);
    expect(workHours("08:00", "16:00", 0)).toBe(8);
    expect(workHours("08:00", "17:00", 1)).toBe(9);
    expect(workHours("08:00", "14:00", 0)).toBe(6);
    expect(workHours("08:00", "19:00", 0)).toBe(10);
  });
});

describe("التشغيل: مستحقات الإدارة", () => {
  it("اللي دفعته من جيبها بيتخصم من المعدة ومستحق لها، وبيتدفع من الالتزامات", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('hassan_start', '2026-12')").run();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const category = call("expenseCategories:ensure", { grp: "admin", name: "سكن" });
    call("monthlyExpenses:create", { equipment_id: 1, month: "2026-12", date: "2026-12-05", category_id: category, amount: 3000, payment_method: "hassan", note: null, receipt_image: null, paid_amount: null, payee: null });

    const a = call("hassanAccount:get", { month: "2026-12" });
    expect(a.reimbursements.total).toBe(3000);
    expect(a.owed).toBe(3000);
    expect(a.cash).toBe(-3000);

    const items = () => call("dues:board", { month: "2027-01" }).days.flatMap((d: { items: { group: string }[] }) => d.items);
    const due = items().find((x: { group: string }) => x.group === "management");
    expect(due).toMatchObject({ forMonth: "2026-12", amount: 3000, remaining: 3000 });
    call("dues:pay", { group: "management", ref: 0, forMonth: "2026-12", date: "2027-01-05", amount: 3000, method: "cash" });
    expect(items().find((x: { group: string }) => x.group === "management")).toMatchObject({ paid: 3000, remaining: 0 });
    expect(call("hassanAccount:get", { month: "2027-01" }).owed).toBe(0);
  });
});

describe("التشغيل: الديون والسلف والصدقات الثابتة", () => {
  it("دين بالدولار بيطلع مكسب/خسارة، والجنيه من غير فرق", () => {
    const { call } = ops();
    call("gold:add", { kind: "loan", direction: "borrow", party: "علي", date: "2026-12-01", grams: 100, price: 50, currency: "USD" });
    call("gold:add", { kind: "loan", direction: "borrow", party: "سعيد", date: "2026-12-01", grams: 2000, price: 0, currency: "EGP" });
    const loans = () => call("gold:summary").loans as { id: number; party: string; remaining: number; gain: number; value: number }[];
    const usd = loans().find((l) => l.party === "علي")!;
    call("gold:add", { kind: "loan", direction: "repay", ref_id: usd.id, date: "2026-12-20", grams: 100, price: 52 });
    expect(loans().find((l) => l.party === "علي")).toMatchObject({ remaining: 0, gain: -200 });
    const egp = loans().find((l) => l.party === "سعيد")!;
    expect(egp.value).toBe(2000);
    call("gold:add", { kind: "loan", direction: "repay", ref_id: egp.id, date: "2026-12-20", grams: 500, price: 0 });
    expect(loans().find((l) => l.party === "سعيد")).toMatchObject({ remaining: 1500, gain: 0 });
  });

  it("سلفة متدخلش الخزنة بتتسجل من غير ما تغيّر الفلوس", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('hassan_start', '2026-12')").run();
    const before = call("hassanAccount:get", { month: "2026-12" }).cash;
    const bar = call("hassan:treasuryBalance", { month: "2026-12" }).balance;
    call("hassanLedger:create", { date: "2026-12-02", type: "loan", amount: 900, party_name: "أ", method: "none" });
    expect(call("hassanAccount:get", { month: "2026-12" }).cash).toBe(before);
    expect(call("hassan:treasuryBalance", { month: "2026-12" }).balance).toBe(bar);
    expect(call("hassanLedger:balance").netDebt).toBe(900);
  });

  it("الصدقة الثابتة ليها جدولها، ودفعها بيتسجل صدقة", () => {
    const { db, call } = ops();
    call("installments:create", { title: "كفالة", amount: 300, count: null, start_date: "2026-12-01", note: null, kind: "charity" });
    expect(call("installments:list")).toEqual([]);
    const t = call("hassanInstallments:table", { from: "2026-12", to: "2026-12", kind: "charity" });
    expect(t.rows[0]).toMatchObject({ due: 300, allPaid: false });
    call("installments:pay", { id: t.installments[0].id, date: "2026-12-03", method: "cash", number: 1 });
    expect(db.prepare("SELECT kind, amount FROM hassan_treasury_expenses").get()).toEqual({ kind: "charity", amount: 300 });
  });
});

describe("التشغيل: العقود وتفاصيل المعدة والصيانة", () => {
  it("المستند بصوره، وخانات المعدة، والصيانة اللي بقالها شهرين", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    call("contracts:save", { title: "ترخيص", end_date: "2027-03-01", images: ["data:a", "data:b"] });
    expect(call("contracts:list")[0]).toMatchObject({ title: "ترخيص", pages: 2, cover: "data:a" });

    call("equipmentDetails:save", { equipment_id: 1, rows: [{ label: "رقم الشاسيه", value: "123" }, { label: "اللون", value: "أزرق" }] });
    const rows = call("equipmentDetails:list", { equipment_id: 1 }).rows;
    call("equipmentDetails:save", { equipment_id: 1, rows: [rows[1]] });
    expect(call("equipmentDetails:list", { equipment_id: 1 }).rows).toMatchObject([{ label: "اللون", value: "أزرق" }]);

    call("maintenance:addItem", { name: "زيت" });
    const item = call("maintenance:table", { equipment_id: 1, month: "2026-12" }).rows[0].item_id;
    call("maintenance:set", { equipment_id: 1, item_id: item, month: "2026-10", done: true });
    call("maintenance:set", { equipment_id: 1, item_id: item, month: "2026-11", done: false });
    const t = call("maintenance:table", { equipment_id: 1, month: "2026-12" });
    expect(t.rows[0]).toMatchObject({ last: "2026-10", since: 2 });
    expect(t.due).toMatchObject([{ name: "لودر", items: [{ name: "زيت", since: 2 }] }]);
    expect(call("alerts:dashboard", {})).toBeTruthy();
  });
});
