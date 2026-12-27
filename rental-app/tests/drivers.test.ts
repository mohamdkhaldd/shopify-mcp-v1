import { describe, expect, it, vi } from "vitest";
import { freshDb, egp } from "./helpers";
import { createClient, createContract, createEquipment, createSupplier } from "../core/services/master";
import { fillRange, upsertDay } from "../core/services/sarki";
import { computeBooks } from "../core/services/books";
import { recordCapital, recordExpense, recordPayout } from "../core/services/ledger";
import { supplierStatement } from "../core/services/reports";
import { createDriver, driversView, recordDriverPayment, updateDriver } from "../core/services/drivers";
import { managersReport, REFUND_NOTE } from "../core/services/managers";

function setup() {
  const db = freshDb({ withholding: true });
  const owner = createSupplier(db, { name: "محمد" });
  const eq = createEquipment(db, { name: "لودر ٩٥٠", supplierId: owner, siteName: "الموقع" });
  const client = createClient(db, { kind: "company", name: "شركة" });
  const contract = createContract(db, { clientId: client, equipmentId: eq, unit: "day", clientRatePt: egp(1000), supplierRatePt: egp(800), startDate: "2026-10-01" });
  fillRange(db, contract, "client", "2026-10-01", "2026-10-20", {});
  fillRange(db, contract, "supplier", "2026-10-01", "2026-10-20", {});
  recordCapital(db, { investorId: (db.prepare("INSERT INTO investors (name) VALUES ('م')").run().lastInsertRowid as number), kind: "deposit", date: "2026-10-01", amountPt: egp(100_000) });
  return { db, owner, eq, contract };
}

describe("السواقين", () => {
  it("إحنا بنقبّضه: المرتب − اللي خده = الباقي، وكل اللي خده بيتخصم من صاحب المعدة", () => {
    const { db, owner, eq } = setup();
    const ahmed = createDriver(db, { name: "أحمد", supplierId: owner, equipmentId: eq, payKind: "month", ratePt: egp(6000), startDate: "2026-10-01" });
    recordDriverPayment(db, { driverId: ahmed, date: "2026-10-10", amountPt: egp(2000), note: "سلفة" });
    const v = driversView(db, "2026-10", ahmed);
    expect(v.selected).toMatchObject({ earnedPt: egp(6000), paidPt: egp(2000), remainingPt: egp(4000), supplierName: "محمد", equipmentName: "لودر ٩٥٠" });
    expect(v.payments[0]).toMatchObject({ amountPt: egp(2000), note: "للسواق أحمد — سلفة" });
    // صاحب المعدة: ٢٠ يوم × ٨٠٠ = ١٦٠٠٠، اتخصم منه ٢٠٠٠ للسواق
    const st = supplierStatement(db, owner, "2026-10-31");
    expect(st.totals).toMatchObject({ fromSarkiPt: egp(16_000), deductionsPt: egp(2000), remainingPt: egp(14_000) });
    // الشهر الجاي: ٤٠٠٠ باقيين من أكتوبر + ٦٠٠٠ نوفمبر
    expect(driversView(db, "2026-11", ahmed).selected).toMatchObject({ earnedPt: egp(6000), previousPt: egp(4000), paidPt: 0, remainingPt: egp(10_000) });
  });

  it("يومية × أيام الشغل (يوم الساعة = يوم كامل) + الأوفر", () => {
    const { db, owner, eq, contract } = setup();
    // يوم ٣: اشتغل ساعة بس — يوم ٤: ١١ ساعة (٣ أوفر) — يوم ٥ إجازة
    upsertDay(db, contract, "2026-10-03", "client", { actualHoursMilli: 1000 });
    upsertDay(db, contract, "2026-10-04", "client", { actualHoursMilli: 11_000 });
    upsertDay(db, contract, "2026-10-05", "client", { isDayOff: true });
    const d = createDriver(db, { name: "سيد", supplierId: owner, equipmentId: eq, payKind: "day", ratePt: egp(240), startDate: "2026-10-01" });
    expect(driversView(db, "2026-10", d).selected).toMatchObject({ days: 19, overtimeHours: 3, overtimeRatePt: egp(30), basePt: egp(19 * 240), overtimePt: egp(90), earnedPt: egp(19 * 240 + 90) });
    // سعر ساعة أوفر مكتوب
    const m = createDriver(db, { name: "رضا", supplierId: owner, equipmentId: eq, payKind: "month", ratePt: egp(6000), overtimeRatePt: egp(40), startDate: "2026-10-01" });
    expect(driversView(db, "2026-10", m).selected).toMatchObject({ basePt: egp(6000), overtimePt: egp(120), earnedPt: egp(6120) });
  });

  it("البدلات فوق المرتب، وتغييرها مبيغيرش الشهور اللي فاتت", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
    const { db, owner, eq } = setup();
    const base = { name: "أحمد", supplierId: owner, equipmentId: eq, payKind: "month" as const, ratePt: egp(6000), startDate: "2026-10-01" };
    const d = createDriver(db, { ...base, allowances: [{ name: "مواصلات", amountPt: egp(500) }, { name: "سكن", amountPt: egp(1000) }] });
    expect(driversView(db, "2026-10", d).selected).toMatchObject({ earnedPt: egp(7500), remainingPt: egp(7500) });
    // نوفمبر: المواصلات بقت ٧٠٠ والسكن اتشال
    vi.setSystemTime(new Date("2026-11-10T12:00:00Z"));
    updateDriver(db, d, { ...base, allowances: [{ name: "مواصلات", amountPt: egp(700), from: "2026-10" }] });
    expect(driversView(db, "2026-10", d).selected!.earnedPt).toBe(egp(7500));
    expect(driversView(db, "2026-11", d).selected).toMatchObject({ earnedPt: egp(6700), remainingPt: egp(14_200), allowancesNow: [{ name: "مواصلات", amountPt: egp(700), from: "2026-11" }] });
    // تعديل من غير ذكر البدلات بيسيبها
    updateDriver(db, d, base);
    expect(driversView(db, "2026-11", d).selected!.earnedPt).toBe(egp(6700));
    expect(() => updateDriver(db, d, { ...base, allowances: [{ name: " ", amountPt: egp(1) }] })).toThrow("بدل إيه");
    vi.useRealTimers();
  });

  it("المعدة لازم تبقى بتاعة صاحب المعدة، والمرتب لازم يتكتب لو إحنا بنقبّضه", () => {
    const { db, owner, eq } = setup();
    const other = createSupplier(db, { name: "تاني" });
    expect(() => createDriver(db, { name: "x", supplierId: other, equipmentId: eq, payKind: "month", ratePt: egp(100) })).toThrow("مش بتاعة");
    expect(() => createDriver(db, { name: "y", supplierId: owner, payKind: "month" })).toThrow("اكتب مرتب");
  });
});

describe("شركاء الإدارة بيصرفوا من جيبهم", () => {
  it("المصروف من جيب الشريك: مبيطلعش من الخزنة، وبيتحسب له", () => {
    const { db, contract } = setup();
    db.prepare("INSERT INTO contract_managers (contract_id, name, share_bp) VALUES (?, 'خالد', 5000), (?, 'عمرو', 5000)").run(contract, contract);
    const before = computeBooks(db, "2026-10-31").treasury.balancePt;
    recordExpense(db, { kind: "general", date: "2026-10-12", amountPt: egp(1500), note: "زيت هيدروليك", paidBy: "خالد" });
    const books = computeBooks(db, "2026-10-31");
    expect(books.treasury.balancePt).toBe(before);
    const r = managersReport(db, books, "2026-10");
    const khaled = r.people.find((p) => p.name === "خالد")!;
    const amr = r.people.find((p) => p.name === "عمرو")!;
    expect(khaled.pocketPt).toBe(egp(1500));
    expect(khaled.balancePt - amr.balancePt).toBe(egp(1500));
    // نرجّعله فلوسه حتى لو نصيب الإدارة لسه متحصّلش
    expect(khaled.pocketLeftPt).toBe(egp(1500));
    recordPayout(db, { payee: "management", managerName: "خالد", date: "2026-10-31", amountPt: egp(1500), note: REFUND_NOTE }, { confirmNegative: true });
    const after = managersReport(db, computeBooks(db, "2026-10-31"), "2026-10").people.find((p) => p.name === "خالد")!;
    expect([after.paidPt, after.refundedPt, after.pocketLeftPt]).toEqual([egp(1500), egp(1500), 0]);
  });
});

describe("الإقرارات", () => {
  it("إقرار ١٤٪ الشهري بالفواتير، وإقرار ٣٪ السنوي لكل شركة", async () => {
    const { db } = setup();
    const { taxView } = await import("../core/services/views");
    const v = taxView(db, "2026-10-31");
    expect(v.vatDeclarations).toHaveLength(1);
    expect(v.vatDeclarations[0]).toMatchObject({ month: "2026-10", basePt: egp(20_000), vatPt: egp(2_800), whtPt: egp(600) });
    expect(v.vatDeclarations[0].invoices[0]).toMatchObject({ client: "شركة", equipment: "لودر ٩٥٠" });
    expect(v.whtDeclarations[0]).toMatchObject({ year: "2026", basePt: egp(20_000), whtPt: egp(600) });
    expect(v.whtDeclarations[0].clients[0]).toMatchObject({ client: "شركة", months: 1 });
  });
});
