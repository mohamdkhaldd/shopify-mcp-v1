import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { setupOperationsDatabase } from "../electron/operationsDb";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const makeShared = require("../operations/electron/shared.js");
const sections = ["dailyLogs", "treasury", "hassanWorkers", "dashboard", "dues", "tax", "certificates", "gold", "equipmentProfit", "expenseCategories", "order", "tables", "tempPartners", "store", "monthlyExpenses"].map((n) => require(`../operations/electron/handlers/${n}.js`));

// شاشات التشغيل بتنادي على الدوال دي بنفس الأسماء (ipcMain.handle)
function ops() {
  const db = setupOperationsDatabase(new Database(":memory:"));
  const h: Record<string, (e: unknown, a: unknown) => unknown> = {};
  const ipc = { handle: (c: string, f: (e: unknown, a: unknown) => unknown) => (h[c] = f) };
  const shared = { ...makeShared(db), pushToCloud() {} };
  for (const s of sections) s(db, ipc, shared);
  require("../operations/electron/extras.js").registerExtraHandlers(db, { payrollSummary: shared.payrollSummary, partnersSummary: shared.partnersSummary }, ipc);
  const { clearCalcCache } = require("../operations/electron/calc.js");
  const call = (c: string, a: unknown) => (clearCalcCache(), h[c](null, a)) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { db, call };
}

describe("التشغيل: شيفت اتعمل بالغلط", () => {
  it("يتغيّر اسمه، ويتمسح هو وأيامه، والتراجع يرجّعه", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const s = call("equipmentShifts:create", { equipment_id: 1, label: "وردية 2" });
    call("dailyLogs:upsert", { equipment_id: 1, date: "2026-11-02", role: "contractor", shift_label: "وردية 2", person_name: "أحمد", actual_hours: 10, base_hours: 10, day_rate: 500 });
    expect(call("equipmentShifts:days", { id: s.id })).toBeGreaterThan(0);

    call("equipmentShifts:rename", { id: s.id, label: "ليل" });
    expect(call("dailyLogs:list", { equipment_id: 1, month: "2026-11", role: "contractor", shift_label: "ليل" })).toHaveLength(1);

    const r = call("equipmentShifts:delete", { id: s.id });
    expect(call("equipmentShifts:list", { equipment_id: 1 })).toHaveLength(0);
    expect(db.prepare("SELECT COUNT(*) AS n FROM daily_logs").get()).toEqual({ n: 0 });

    call("equipmentShifts:restore", { shift: r.shift, logs: r.logs });
    expect(call("equipmentShifts:list", { equipment_id: 1 })).toHaveLength(1);
    expect(call("dailyLogs:list", { equipment_id: 1, month: "2026-11", role: "contractor", shift_label: "ليل" })).toHaveLength(1);
  });
});

describe("التشغيل: تعديل أي سطر فلوس", () => {
  it("التاريخ والمبلغ والطريقة والبيان بيتعدّلوا، ومصروف المعدة بإجماليه", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO partners (id, name) VALUES (1, 'سامي')").run();
    db.prepare("INSERT INTO partner_payments (id, partner_id, date, amount, method, note) VALUES (1, 1, '2026-11-01', 1000, 'cash', 'قديم')").run();
    call("treasury:movementUpdate", { src: "partner_payments", src_id: 1, date: "2026-11-05", amount: 1500, account: "instapay", note: "جديد" });
    expect(db.prepare("SELECT date, amount, method, note FROM partner_payments").get()).toEqual({ date: "2026-11-05", amount: 1500, method: "instapay", note: "جديد" });

    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    db.prepare("INSERT INTO monthly_expenses (id, equipment_id, month, date, amount, paid_amount) VALUES (1, 1, '2026-11', '2026-11-01', 5000, 3000)").run();
    call("treasury:movementUpdate", { src: "monthly_expenses", src_id: 1, date: "2026-11-01", amount: 2000, expenseTotal: true });
    expect(db.prepare("SELECT amount, paid_amount FROM monthly_expenses").get()).toEqual({ amount: 2000, paid_amount: 2000 });

    db.prepare("INSERT INTO car_fuel (id, date, kind, amount) VALUES (1, '2026-11-01', 'بنزين', 300)").run();
    call("treasury:movementUpdate", { src: "car_fuel", src_id: 1, date: "2026-11-02", amount: 350, note: "تفويلة" });
    expect(db.prepare("SELECT date, amount, note FROM car_fuel").get()).toEqual({ date: "2026-11-02", amount: 350, note: "تفويلة" });
  });
});

describe("التشغيل: صدقات وهالك صاحب الكوميشن", () => {
  it("كل شيت لوحده، والمصاريف القديمة فاضلة في مصاريف التشغيل", () => {
    const { call } = ops();
    call("hassanTreasury:create", { date: "2026-11-03", amount: 100, category: "أكل", method: "cash" });
    call("hassanTreasury:create", { date: "2026-11-03", amount: 50, category: "صدقة", method: "cash", kind: "charity" });
    call("hassanTreasury:create", { date: "2026-11-04", amount: 70, category: "عدة باظت", method: "cash", kind: "waste" });
    const list = (kind?: string) => call("hassanTreasury:list", { month: "2026-11", kind }).filter((r: { computed?: boolean }) => !r.computed).map((r: { amount: number }) => r.amount);
    expect(list()).toEqual([100]);
    expect(list("charity")).toEqual([50]);
    expect(list("waste")).toEqual([70]);
    expect(call("hassanTreasury:categories", { kind: "waste" })).toEqual(["عدة باظت"]);
  });
});

describe("التشغيل: الرئيسية بالشهر وبعدين بالسنة", () => {
  it("الدخل قبل الكوميشن، المصروفات، الصافي، والمستحقات", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    db.prepare("INSERT INTO contractors (id, name, opening_balance) VALUES (1, 'المقاول', 0)").run();
    // أكتوبر: يوم واحد — المقاول ١٠٠٠ والسركي ٨٠٠ (كوميشن ٢٠٠)
    const day = (date: string, role: string, rate: number) =>
      call("dailyLogs:upsert", { equipment_id: 1, date, role, shift_label: "", person_name: role === "contractor" ? "المقاول" : "", actual_hours: 8, base_hours: 8, day_rate: rate });
    day("2026-10-05", "contractor", 1000); day("2026-10-05", "driver", 800);
    // نوفمبر: يومين
    day("2026-11-02", "contractor", 1000); day("2026-11-02", "driver", 800);
    day("2026-11-03", "contractor", 1000); day("2026-11-03", "driver", 800);
    db.prepare("INSERT INTO monthly_expenses (equipment_id, month, date, amount) VALUES (1, '2026-11', '2026-11-04', 300)").run();
    db.prepare("INSERT INTO contractor_payments (contractor_id, date, amount, method) VALUES (1, '2026-11-10', 500, 'cash')").run();

    const r = call("dashboard:period", { month: "2026-11" });
    expect(r.monthly.gross).toBe(2000);
    expect(r.monthly.commission).toBe(400);
    expect(r.monthly.companyIncome).toBe(1600);
    expect(r.monthly.expenses.total).toBe(300);
    expect(r.monthly.net.total).toBe(1300);
    expect(r.monthly.working).toBe(1);
    expect(r.yearly.gross).toBe(3000);
    expect(r.yearly.net.total).toBe(2100);
    // المقاول عليه: نوفمبر ٢٠٠٠ والدفعة ٥٠٠ بتسدد أكتوبر الأول (١٠٠٠) → نوفمبر كله لسه
    const company = (p: { dues: { key: string; amount: number }[] }) => p.dues.find((d) => d.key === "company")!.amount;
    expect(company(r.monthly)).toBe(2000);
    expect(company(r.yearly)).toBe(2500);
  });
});

describe("التشغيل: عهدة من شريك أو مقاول", () => {
  it("المقاول: دفعة منه، الشريك: بتزوّد اللي ليه، والخزنة متلمستش — والمسح بيشيلهم", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO partners (id, name) VALUES (1, 'سامي')").run();
    db.prepare("INSERT INTO contractors (id, name, opening_balance) VALUES (1, 'المقاول', 0)").run();
    const a = call("custodies:create", { holder: "أحمد", date: "2026-11-05", amount: 3000, funded_by: "contractor", funder_id: 1 });
    expect(db.prepare("SELECT amount, method FROM contractor_payments").get()).toEqual({ amount: 3000, method: "custody" });
    const b = call("custodies:create", { holder: "محمود", date: "2026-11-06", amount: 2000, funded_by: "partner", funder_id: 1 });
    expect(db.prepare("SELECT amount FROM partner_payments").get()).toEqual({ amount: -2000 });
    expect(db.prepare("SELECT method FROM custodies WHERE id = ?").get(a.id)).toEqual({ method: "external" });
    call("custodies:delete", { id: a.id });
    call("custodies:delete", { id: b.id });
    expect(db.prepare("SELECT COUNT(*) AS n FROM contractor_payments").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM partner_payments").get()).toEqual({ n: 0 });
  });
});

describe("التشغيل: الالتزامات والمستحقات", () => {
  it("كل شهر لوحده: الحاجة بتظهر في شهرها بس (اتدفعت أو لسه)، والجزئي بيفضل باقي", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO contractors (id, name, opening_balance) VALUES (1, 'المقاول', 0)").run();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    call("dailyLogs:upsert", { equipment_id: 1, date: "2026-10-02", role: "contractor", shift_label: "", person_name: "المقاول", actual_hours: 8, base_hours: 8, day_rate: 1000 });
    call("dailyLogs:upsert", { equipment_id: 1, date: "2026-11-02", role: "contractor", shift_label: "", person_name: "المقاول", actual_hours: 8, base_hours: 8, day_rate: 1500 });
    db.prepare("INSERT INTO hassan_installments (id, title, amount, count, start_date) VALUES (1, 'العربية', 2000, 10, '2026-11-01')").run();
    call("dues:addManual", { title: "إيجار المخزن", amount: 3000, due_date: "2026-11-20", direction: "pay", repeat_monthly: true });

    let b = call("dues:board", { month: "2026-11" });
    const all = () => b.days.flatMap((d: { items: { group: string }[] }) => d.items);
    const find = (g: string) => all().find((x: { group: string }) => x.group === g);
    expect(b.days[0]).toMatchObject({ date: "2026-11-01", title: "يوم 1 - الأقساط" });
    // يوم ١٠ نوفمبر = شغل أكتوبر بس (مش تراكمي)
    expect(find("contractors")).toMatchObject({ direction: "receive", amount: 1000, remaining: 1000, due: "2026-11-10", forMonth: "2026-10" });
    expect(find("contractors").details[0].rows[0]).toMatchObject({ label: "لودر: 1 يوم", amount: 1000 });
    expect(find("manual")).toMatchObject({ remaining: 3000, due: "2026-11-20" });

    // استلمت شغل أكتوبر — بيفضل ظاهر في نوفمبر «اتستلم»، وشغل نوفمبر في ديسمبر لوحده
    call("dues:pay", { group: "contractors", ref: 1, forMonth: "2026-10", date: "2026-11-10", amount: 1000, method: "cash" });
    b = call("dues:board", { month: "2026-11" });
    expect(find("contractors")).toMatchObject({ paid: 1000, remaining: 0, done: true });
    expect(call("dues:board", { month: "2026-12" }).days.flatMap((d: { items: { group: string }[] }) => d.items).find((x: { group: string }) => x.group === "contractors")).toMatchObject({ amount: 1500, remaining: 1500, paid: 0 });

    // إيجار: جزء وبعدين الباقي
    const rent = find("manual");
    call("dues:pay", { group: "manual", ref: rent.ref, date: "2026-11-20", amount: 1000, method: "cash" });
    b = call("dues:board", { month: "2026-11" });
    expect(find("manual")).toMatchObject({ paid: 1000, remaining: 2000 });
    call("dues:pay", { group: "manual", ref: rent.ref, date: "2026-11-21", amount: 2000, method: "cash" });
    b = call("dues:board", { month: "2026-11" });
    expect(find("manual")).toMatchObject({ done: true, remaining: 0 });
    expect(find("manual").details[1].rows).toHaveLength(2);
    // شهري: الشهر الجاي اتعمل لوحده
    expect(call("dues:board", { month: "2026-12" }).days.some((d: { title: string }) => d.title.includes("التزامات"))).toBe(true);
    // القسط: ادفع — وقسط ديسمبر لسه
    call("dues:pay", { group: "installments", ref: 1, date: "2026-11-01", amount: 2000, method: "cash" });
    b = call("dues:board", { month: "2026-11" });
    expect(find("installments")).toMatchObject({ done: true, covers: "قسط رقم 1 من 10" });
    const dec = call("dues:board", { month: "2026-12" });
    expect(dec.days.flatMap((d: { items: { group: string }[] }) => d.items).find((x: { group: string }) => x.group === "installments")).toMatchObject({ remaining: 2000, canPay: true, covers: "قسط رقم 2 من 10" });

    // تراجع: الإيجار اللي اتقفل يرجع مفتوح، والشهر الجاي اللي اتعمل يتشال
    const rent2 = db.prepare("SELECT * FROM obligations WHERE title = 'إيجار المخزن' AND done_at IS NULL").get() as { id: number };
    const last = db.prepare("SELECT id FROM obligation_payments ORDER BY id DESC").get() as { id: number };
    call("dues:undo", { src: "obligation_payments", src_id: last.id, obligation_id: rent.ref, spawned: rent2.id });
    b = call("dues:board", { month: "2026-11" });
    expect(find("manual")).toMatchObject({ remaining: 2000 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM obligations").get()).toEqual({ n: 1 });

    // يوم الدفع بيتغيّر
    call("dues:setDay", { group: "contractors", day: 25 });
    expect(call("dues:board", { month: "2026-11" }).settings.contractors).toBe(25);
  });

  it("السواق: تفاصيل المرتب والسلف والخصم والدفعات، والشريك نصيب شهر واحد", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    db.prepare("INSERT INTO employees (id, name, wage_type, rate, fixed_salary) VALUES (1, 'سعيد', 'monthly', 6000, 1)").run();
    db.prepare("INSERT INTO employee_advances (employee_id, month, date, amount, note) VALUES (1, '2026-10', '2026-10-12', 1000, 'علاج')").run();
    db.prepare("INSERT INTO employee_deductions (employee_id, month, date, amount, reason) VALUES (1, '2026-10', '2026-10-15', 200, 'تأخير')").run();
    db.prepare("INSERT INTO salary_payments (employee_id, month, date, amount, payment_method) VALUES (1, '2026-10', '2026-11-01', 2000, 'cash')").run();
    const b = call("dues:board", { month: "2026-11" });
    const d = b.days.flatMap((x: { items: { group: string }[] }) => x.items).find((x: { group: string }) => x.group === "drivers");
    expect(d).toMatchObject({ forMonth: "2026-10", covers: "مرتب 2026-10", amount: 4800, paid: 2000, remaining: 2800 });
    const titles = d.details.map((s: { title: string }) => s.title);
    expect(titles).toEqual(expect.arrayContaining(["سلف", "خصومات", "اتدفعله من المرتب"]));
    expect(d.details.find((s: { title: string }) => s.title === "سلف").rows[0]).toMatchObject({ date: "2026-10-12", label: "سلفة — علاج", amount: -1000 });

    // الشريك: ٥٠٪ من صافي أكتوبر بس، ودفعة «عن أكتوبر» بتروحله
    db.prepare("INSERT INTO partners (id, name, opening_balance) VALUES (1, 'سامي', 0)").run();
    db.prepare("INSERT INTO equipment_partner_shares (equipment_id, partner_id, percentage) VALUES (1, 1, 50)").run();
    call("dailyLogs:upsert", { equipment_id: 1, date: "2026-10-02", role: "driver", shift_label: "", person_name: "", actual_hours: 8, base_hours: 8, day_rate: 4000 });
    call("dailyLogs:upsert", { equipment_id: 1, date: "2026-11-02", role: "driver", shift_label: "", person_name: "", actual_hours: 8, base_hours: 8, day_rate: 9000 });
    const partner = (m: string) => call("dues:board", { month: m }).days.flatMap((x: { items: { group: string }[] }) => x.items).find((x: { group: string }) => x.group === "partners");
    expect(partner("2026-11")).toMatchObject({ forMonth: "2026-10", amount: 2000 });
    call("dues:pay", { group: "partners", ref: 1, forMonth: "2026-10", date: "2026-11-05", amount: 2000, method: "cash" });
    expect(partner("2026-11")).toMatchObject({ done: true });
    expect(partner("2026-12")).toMatchObject({ forMonth: "2026-11", amount: 4500, paid: 0 });
  });
});

describe("التشغيل: كذا عربية", () => {
  it("العربية القديمة بقت أول عربية، الملاكي بيتخصم من الكوميشن، والشغل من الخزنة وبيدخّل", () => {
    const { db, call } = ops();
    // بيانات قديمة قبل كذا عربية
    db.prepare("INSERT INTO car_fuel (date, kind, amount) VALUES ('2026-11-02', 'بنزين', 500)").run();
    const cars = call("cars:list", {});
    expect(cars).toHaveLength(1);
    expect(cars[0]).toMatchObject({ name: "العربية الملاكي", kind: "personal" });
    expect(call("car:summary", { month: "2026-11" }).personal).toBe(500);

    const { id: truck } = call("cars:save", { name: "النقل", kind: "work" });
    call("carFuel:create", { date: "2026-11-03", kind: "بنزين", amount: 300, car_id: truck, method: "cash" });
    call("carIncome:create", { car_id: truck, date: "2026-11-04", amount: 1200, method: "cash", note: "نقلة" });
    const t = call("car:summary", { month: "2026-11", car_id: truck });
    expect(t).toMatchObject({ fuelTotal: 300, incomeTotal: 1200, net: 900, personal: 0 });
    // الملاكي متأثرش بعربية الشغل
    expect(call("car:summary", { month: "2026-11", car_id: cars[0].id }).personal).toBe(500);
    // الخزنة: مصروف الشغل طالع ودخله داخل
    const moves = call("treasury:monthMovements", { month: "2026-11" }).filter((m: { src: string }) => m.src === "car_fuel" || m.src === "car_income");
    expect(moves.map((m: { direction: string; amount: number }) => `${m.direction}:${m.amount}`).sort()).toEqual(["in:1200", "out:300"]);
  });
});

describe("التشغيل: الضرايب زي التأجير", () => {
  it("الشركة: الشغل + ١٤٪ − ٣٪، مقاول الباطن زي ما هو، والتوريد بيطلع من الخزنة", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    db.prepare("INSERT INTO contractors (id, name, opening_balance) VALUES (1, 'شركة النور', 0), (2, 'أبو أحمد', 0)").run();
    const day = (who: string) => call("dailyLogs:upsert", { equipment_id: 1, date: who === "شركة النور" ? "2026-11-02" : "2026-11-03", role: "contractor", shift_label: "", person_name: who, actual_hours: 8, base_hours: 8, day_rate: 1000 });
    day("شركة النور"); day("أبو أحمد");
    call("contractors:setTax", { id: 1, is_company: true, vat_applies: true, wht_applies: true });
    const t = call("tax:summary", { month: "2026-11" });
    expect(t.month.rows).toEqual([expect.objectContaining({ name: "شركة النور", base: 1000, vat: 140, wht: 30, collect: 1110 })]);
    const owed = call("dues:board", { month: "2026-12" }).days.flatMap((d: { items: { group: string; label: string; remaining: number }[] }) => d.items).filter((x: { group: string }) => x.group === "contractors");
    expect(Object.fromEntries(owed.map((x: { label: string; remaining: number }) => [x.label, Math.round(x.remaining)]))).toEqual({ "شركة النور": 1110, "أبو أحمد": 1000 });
    call("taxPayments:create", { date: "2026-12-05", kind: "vat", for_month: "2026-11", amount: 140, method: "cash" });
    expect(call("tax:summary", { month: "2026-11" }).month.vatDue).toBe(0);
    expect(call("treasury:monthMovements", { month: "2026-12" }).some((m: { src: string; direction: string }) => m.src === "tax_payments" && m.direction === "out")).toBe(true);
  });
});

describe("التشغيل: شهادات المعايرة والضمان", () => {
  it("بتتسجل، والرئيسية بتنبّه قبلها بـ ٥ أيام بس", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'ونش 50')").run();
    const iso = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    call("certificates:save", { kind: "calibration", equipment_id: 1, start_date: iso(-360), end_date: iso(4) });
    call("certificates:save", { kind: "battery", title: "فارتا", end_date: iso(40) });
    expect(call("certificates:list", {})).toHaveLength(2);
    const alerts = call("alerts:dashboard", {}).filter((a: { kind: string }) => a.kind === "certificate");
    expect(alerts).toEqual([expect.objectContaining({ title: "شهادة معايرة معدة ونش 50 قربت تخلص", days: 4 })]);
  });
});

describe("التشغيل: دهب صاحب الكوميشن", () => {
  it("السلفة: الفرق بين سعر يوم السلفة ويوم الرد، والتحويش: البيع − متوسط الشرا", () => {
    const { call } = ops();
    // استلفت ١٠ جرام والجرام بـ ٤٠٠٠، رديت ٦ والجرام بـ ٤٥٠٠ → خسرت ٣٠٠٠
    const { id } = call("gold:add", { kind: "loan", direction: "borrow", party: "عم سيد", date: "2026-01-10", grams: 10, price: 4000, karat: "21" });
    call("gold:add", { kind: "loan", direction: "repay", ref_id: id, date: "2026-06-01", grams: 6, price: 4500 });
    // سلّفت ٥ جرام بـ ٤٢٠٠ ورجعولي ٥ بـ ٤٦٠٠ → كسبت ٢٠٠٠
    const lend = call("gold:add", { kind: "loan", direction: "lend", party: "خالد", date: "2026-02-01", grams: 5, price: 4200, karat: "21" });
    call("gold:add", { kind: "loan", direction: "repay", ref_id: lend.id, date: "2026-07-01", grams: 5, price: 4600 });
    expect(() => call("gold:add", { kind: "loan", direction: "repay", ref_id: id, date: "2026-07-01", grams: 5, price: 4600 })).toThrow(/الباقي 4/);
    // تحويش: اشتريت ١٠ بـ ٤٠٠٠ و١٠ بـ ٥٠٠٠ (متوسط ٤٥٠٠)، بعت ٥ بـ ٥٢٠٠ → كسبت ٣٥٠٠
    call("gold:add", { kind: "save", direction: "buy", date: "2026-01-05", grams: 10, price: 4000, karat: "21" });
    call("gold:add", { kind: "save", direction: "buy", date: "2026-03-05", grams: 10, price: 5000, karat: "21" });
    call("gold:add", { kind: "save", direction: "sell", date: "2026-08-05", grams: 5, price: 5200, karat: "21" });
    const g = call("gold:summary", {});
    expect(g.loans.find((l: { id: number }) => l.id === id)).toMatchObject({ returned: 6, remaining: 4, gain: -3000 });
    expect(g.loans.find((l: { id: number }) => l.id === lend.id)).toMatchObject({ remaining: 0, gain: 2000 });
    expect(g.loanGain).toBe(-1000);
    expect(g.holdings[0]).toMatchObject({ karat: "21", grams: 15, avg: 4500, gain: 3500 });
    expect(() => call("gold:add", { kind: "save", direction: "sell", date: "2026-09-01", grams: 20, price: 5000, karat: "21" })).toThrow(/15/);
  });
});

describe("دهب صاحب الكوميشن من خزنة الشركة", () => {
  it("الشرا طالع والبيع داخل الخزنة ومن رصيده، و«الخزنة فيها كذا منهم كذا»", () => {
    const { db, call } = ops();
    db.prepare("UPDATE treasury_accounts SET opening_balance = 100000, opening_date = '2026-01-01' WHERE name = 'cash'").run();
    const before = call("hassan:cashStatus", {});
    expect(before.total).toBe(100000);
    expect(before.hassan).toBe(0);

    call("gold:add", { kind: "save", direction: "buy", date: "2026-03-01", grams: 10, price: 5000, karat: "21", method: "cash" });
    call("gold:add", { kind: "save", direction: "sell", date: "2026-04-01", grams: 4, price: 5500, karat: "21", method: "cash" });
    // سلفة دهب بس (من غير فلوس) مالهاش دعوة بالخزنة
    const loan = call("gold:add", { kind: "loan", direction: "borrow", party: "سيد", date: "2026-03-01", grams: 5, price: 5000, karat: "21" });
    // رد السلفة بدهب اتشرى بفلوس من الخزنة
    call("gold:add", { kind: "loan", direction: "repay", ref_id: loan.id, date: "2026-05-01", grams: 5, price: 5200, method: "cash" });

    const s = call("hassan:cashStatus", {});
    // -50000 + 22000 - 26000
    expect(s.total).toBe(100000 - 54000);
    expect(s.hassan).toBe(-54000);
    expect(s.company).toBe(100000);
    expect(call("hassan:treasuryBalance", { month: "2026-04" }).monthGold).toBe(22000);

    const moves = call("treasury:monthMovements", { month: "2026-03" });
    const buy = moves.find((m: { src: string }) => m.src === "hassan_gold");
    expect(buy).toMatchObject({ direction: "out", amount: 50000, account: "cash" });

    // تعديل المبلغ من الخزنة بيغيّر سعر الجرام
    call("treasury:movementUpdate", { src: "hassan_gold", src_id: buy.src_id, date: "2026-03-01", amount: 48000, account: "cash" });
    expect(db.prepare("SELECT price FROM hassan_gold WHERE id = ?").get(buy.src_id)).toEqual({ price: 4800 });
    expect(call("hassan:cashStatus", {}).hassan).toBe(-52000);
  });
});

describe("التشغيل: المصروفات على ٦ أنواع", () => {
  it("البنود بتتحط تحت نوعها، والمعدة بتطلع كل نوع وإجماليه، ومرتب السائق تحت «سائق»", () => {
    const { db, call } = ops();
    const oil = call("expenseCategories:create", { name: "زيت موتور" });
    const tire = call("expenseCategories:create", { name: "كاوتش" });
    const cam = call("expenseCategories:create", { name: "كاميرا", grp: "development" });
    expect([oil.grp, tire.grp, cam.grp]).toEqual(["maintenance", "breakdown", "development"]);
    call("expenseCategories:setGroup", { id: tire.id, grp: "petty" });
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const add = db.prepare("INSERT INTO monthly_expenses (equipment_id, month, date, category_id, amount, payment_method) VALUES (1, '2026-12', '2026-12-03', ?, ?, 'cash')");
    add.run(oil.id, 1000); add.run(oil.id, 500); add.run(tire.id, 800); add.run(cam.id, 2000);
    const s = call("equipment:summary", { equipment_id: 1, month: "2026-12" });
    const { groupTotals } = require("../operations/electron/expenseGroups.js");
    const g = groupTotals(db, 1, "2026-12", 3000);
    const by = Object.fromEntries(g.groups.map((x: { key: string; amount: number }) => [x.key, x.amount]));
    expect(by).toMatchObject({ maintenance: 1500, petty: 800, development: 2000, driver: 3000, admin: 0, breakdown: 0 });
    expect(g.total).toBe(7300);
    expect(s.expenseGroups.find((x: { key: string }) => x.key === "maintenance")).toMatchObject({ amount: 1500, items: [{ label: "زيت موتور", amount: 1500 }] });
    expect(s.expenseTotal).toBe(s.expenseGroups.reduce((t: number, x: { amount: number }) => t + x.amount, 0));
  });

  it("الترتيب بإيدك بيتحفظ وبيظهر بيه في كل مكان", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'أ لودر'), (2, 'ب حفار'), (3, 'ج ونش')").run();
    call("order:save", { table: "equipment", ids: [3, 1, 2] });
    expect(db.prepare("SELECT name FROM equipment ORDER BY COALESCE(sort_order, 999999), name").all().map((r: any) => r.name)).toEqual(["ج ونش", "أ لودر", "ب حفار"]);
    expect(() => call("order:save", { table: "licenses", ids: [1] })).toThrow();
  });
});

describe("التشغيل: الجداول", () => {
  it("جدول المعدة شهر بشهر من غير كوميشن، والكوميشن لوحده، وجدول الشريك نصيبه من كل معدة", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO partners (id, name, opening_balance) VALUES (1, 'سامي', 0)").run();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر'), (2, 'حفار')").run();
    db.prepare("INSERT INTO equipment_partner_shares (equipment_id, partner_id, percentage) VALUES (1, 1, 50), (2, 1, 25)").run();
    const log = (e: number, d: string, role: string, rate: number) => call("dailyLogs:upsert", { equipment_id: e, date: d, role, shift_label: "", person_name: role === "contractor" ? "النور" : "", actual_hours: 8, base_hours: 8, day_rate: rate });
    log(1, "2026-10-02", "driver", 3000); log(1, "2026-10-02", "contractor", 3600);
    log(1, "2026-11-02", "driver", 5000);
    log(2, "2026-11-03", "driver", 8000);
    const oil = call("expenseCategories:create", { name: "زيت" });
    db.prepare("INSERT INTO monthly_expenses (equipment_id, month, date, category_id, amount, payment_method) VALUES (1, '2026-11', '2026-11-05', ?, 1000, 'cash')").run(oil.id);
    const t = call("tables:equipment", { equipment_id: 1, months: ["2026-10", "2026-11"] });
    expect(t.rows[0]).toMatchObject({ month: "2026-10", site: 3000, income: 3000, net: 3000, commission: 600, netWith: 3600 });
    expect(t.rows[1]).toMatchObject({ site: 5000, expenses: 1000, net: 4000, commission: 0 });
    expect(t.rows[1].groups.maintenance).toBe(1000);
    expect(t.totals).toMatchObject({ income: 8000, expenses: 1000, net: 7000 });
    const p = call("tables:partner", { partner_id: 1, months: ["2026-10", "2026-11"] });
    expect(p.rows[1].by).toEqual({ 1: 2000, 2: 2000 });
    expect(p.totals.total).toBe(1500 + 2000 + 2000);
    expect(p.equipment.map((e: { name: string }) => e.name)).toEqual(["حفار", "لودر"]);
  });
});

describe("التشغيل: المخزن والعهد العينية", () => {
  it("الشرا من الخزنة، الصرف على معدة مصروف من غير خزنة، والعهدة بترجع المخزن", () => {
    const { db, call } = ops();
    const h: Record<string, (e: unknown, a: unknown) => any> = {};
    require("../operations/electron/handlers/store.js")(db, { handle: (c: string, f: (e: unknown, a: unknown) => any) => (h[c] = f) });
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    h["store:buy"](null, { date: "2026-12-01", item: "زيت 15W40", qty: 10, unit: "لتر", unit_price: 100, method: "cash", bought_by: "أحمد", location: "المخزن" });
    h["store:buy"](null, { date: "2026-12-05", item: "زيت 15W40", qty: 10, unit: "لتر", unit_price: 120, method: "cash" });
    let s = h["store:summary"](null, {});
    expect(s.stock[0]).toMatchObject({ item: "زيت 15W40", left: 20, avg: 110, value: 2200 });
    expect(call("treasury:monthMovements", { month: "2026-12" }).filter((m: { src: string }) => m.src === "store_purchases").reduce((t: number, m: { amount: number }) => t + m.amount, 0)).toBe(2200);
    h["store:issue"](null, { item: "زيت 15W40", qty: 5, date: "2026-12-06", kind: "equipment", equipment_id: 1 });
    const exp = db.prepare("SELECT * FROM monthly_expenses").get() as any;
    expect(exp).toMatchObject({ amount: 550, payment_method: "store", month: "2026-12" });
    // مش طالع من الخزنة تاني
    expect(call("treasury:monthMovements", { month: "2026-12" }).some((m: { src: string }) => m.src === "monthly_expenses")).toBe(false);
    expect(() => h["store:issue"](null, { item: "زيت 15W40", qty: 50, kind: "other" })).toThrow(/فاضل/);
    h["store:issue"](null, { item: "زيت 15W40", qty: 2, kind: "custody", holder: "المكنيكي" });
    s = h["store:summary"](null, {});
    expect(s.stock[0].left).toBe(13);
    const ci = h["custodyItems:list"](null, {})[0];
    expect(ci).toMatchObject({ holder: "المكنيكي", from_store: 1 });
    h["custodyItems:return"](null, { id: ci.id });
    expect(h["store:summary"](null, {}).stock[0].left).toBe(15);
  });
});

describe("التشغيل: الشراكة المؤقتة وأسماء الخزن والبند المكتوب", () => {
  it("نصيب الشريك المؤقت بيتخصم من كوميشن حسن مش من الشركاء، والفلوس داخلة وطالعة من الخزنة", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const log = (d: string, role: string, rate: number) => call("dailyLogs:upsert", { equipment_id: 1, date: d, role, shift_label: "", person_name: role === "contractor" ? "النور" : "", actual_hours: 8, base_hours: 8, day_rate: rate });
    log("2026-12-02", "driver", 900); log("2026-12-02", "contractor", 1000);
    log("2026-12-03", "driver", 900); log("2026-12-03", "contractor", 1000);
    log("2026-11-20", "driver", 900); log("2026-11-20", "contractor", 1000); // قبل الشراكة
    const before = call("equipment:summary", { equipment_id: 1, month: "2026-12" }).netProfit;
    const commBefore = makeShared(db).computeCommissionRows("2026-12").total;
    // نسبة ١٠٪ من كوميشن حسن (الكوميشن = 100 في اليوم → 200 في الشهر)
    const { id } = call("tempPartners:save", { name: "عم سيد", equipment_id: 1, principal: 50000, pct: 10, mode: "pct", start_date: "2026-12-01", method_in: "cash" });
    expect(call("equipment:summary", { equipment_id: 1, month: "2026-12" }).netProfit).toBe(before); // أرباح المعدة زي ما هي
    const t = call("tempPartners:list", {})[0];
    expect(t.rows.find((r: { month: string }) => r.month === "2026-12")).toMatchObject({ days: 2, base: 200, share: 20 });
    expect(makeShared(db).computeCommissionRows("2026-12").total).toBeCloseTo(commBefore - 20, 5); // نصيبه اتخصم من كوميشن حسن
    call("tempPartners:pay", { id, date: "2026-12-31", amount: 20, method: "cash", for_month: "2026-12" });
    call("tempPartners:returnPrincipal", { id, date: "2026-12-31", method: "cash" });
    const moves = call("treasury:monthMovements", { month: "2026-12" }).filter((m: { src: string }) => m.src.startsWith("temp_partner"));
    expect(moves.map((m: { direction: string; amount: number }) => `${m.direction}:${m.amount}`).sort()).toEqual(["in:50000", "out:20", "out:50000"]);
    expect(call("tempPartners:list", {})[0]).toMatchObject({ owed: 0, principalOwed: 0 });
  });

  it("مبلغ ثابت في يوم الشغل بس، وأكبر من الكوميشن يطلع إيرور", () => {
    const { db, call } = ops();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const log = (d: string, role: string, rate: number) => call("dailyLogs:upsert", { equipment_id: 1, date: d, role, shift_label: "", person_name: role === "contractor" ? "النور" : "", actual_hours: 8, base_hours: 8, day_rate: rate });
    log("2026-12-02", "driver", 900); log("2026-12-02", "contractor", 1000);
    log("2026-12-03", "driver", 900); log("2026-12-03", "contractor", 1000);
    expect(() => call("tempPartners:save", { name: "س", equipment_id: 1, mode: "fixed", day_amount: 150, start_date: "2026-12-01" })).toThrow(/أكبر من كوميشن الإدارة/);
    expect(() => call("tempPartners:save", { name: "س", equipment_id: 1, mode: "pct", pct: 120, start_date: "2026-12-01" })).toThrow(/١٠٠/);
    call("tempPartners:save", { name: "س", equipment_id: 1, mode: "fixed", day_amount: 60, start_date: "2026-12-01" });
    const row = call("tempPartners:list", {})[0].rows.find((r: { month: string }) => r.month === "2026-12");
    expect(row).toMatchObject({ days: 2, base: 200, share: 120 }); // يومين شغل × 60
  });

  it("اسم الخزنة بيتغيّر، والبند المكتوب بإيدك بيتعمل تحت نوعه مرة واحدة بس", () => {
    const { db, call } = ops();
    const cash = db.prepare("SELECT id FROM treasury_accounts WHERE name = 'cash'").get() as { id: number };
    call("treasury:rename", { id: cash.id, label: "كاش المكتب" });
    expect(call("treasury:labels", {}).cash).toBe("كاش المكتب");
    expect(call("treasury:summary", { month: "2026-12" }).find((a: { name: string }) => a.name === "cash").name_ar).toBe("كاش المكتب");
    const a = call("expenseCategories:ensure", { grp: "maintenance", name: "زيت 15W40" });
    const b = call("expenseCategories:ensure", { grp: "maintenance", name: " زيت 15W40 " });
    expect(a).toBe(b);
    expect(db.prepare("SELECT grp FROM expense_categories WHERE id = ?").get(a)).toEqual({ grp: "maintenance" });
  });
});

describe("التشغيل: خزنة صاحب الكوميشن وحسابه", () => {
  it("التحويل من خزنة الشركة لخزنته، مصاريفه منها، والباقي له عند الشركة", () => {
    const { db, call } = ops();
    const h: Record<string, (e: unknown, a: unknown) => any> = {};
    const shared = { ...require("../operations/electron/shared.js")(db), pushToCloud() {} };
    require("../operations/electron/handlers/hassanAccount.js")(db, { handle: (c: string, f: (e: unknown, a: unknown) => any) => (h[c] = f) }, shared);
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    for (const d of ["2026-12-02", "2026-12-03"]) {
      call("dailyLogs:upsert", { equipment_id: 1, date: d, role: "driver", shift_label: "", person_name: "", actual_hours: 8, base_hours: 8, day_rate: 900 });
      call("dailyLogs:upsert", { equipment_id: 1, date: d, role: "contractor", shift_label: "", person_name: "النور", actual_hours: 8, base_hours: 8, day_rate: 1000 });
    }
    h["hassanAccount:setup"](null, { start: "2026-12", opening: 5000, cashOpening: 0 });
    db.prepare("UPDATE treasury_accounts SET opening_balance = 100000, opening_date = '2026-01-01' WHERE name = 'cash'").run();
    h["hassanAccount:transfer"](null, { date: "2026-12-10", amount: 3000, method: "cash" });
    call("hassanTreasury:create", { date: "2026-12-11", amount: 1200, description: "بنزين", category: "بنزين", method: "hassan" });
    call("hassanTreasury:create", { date: "2026-12-12", amount: 300, description: "صدقة", category: "صدقة", method: "hassan", kind: "charity" });
    h["hassanRentals:save"](null, { unit: "شقة الخاص", month: "2026-12", rent: 2000, electricity: 300, gas: 0, water: 50, other: 0, method: "cash" });
    const a = h["hassanAccount:get"](null, { month: "2026-12" });
    // الكوميشن 200 (فرق 100 × يومين) — خد 3000 تحويل + 2350 إيجار من خزنة الشركة
    expect(a.thisMonth).toMatchObject({ commission: 200, taken: 5350 });
    expect(a.owed).toBe(5000 + 200 - 5350);
    expect(a.cash).toBe(3000 - 1200 - 300);
    expect(a.thisMonth.spentDetail).toMatchObject({ ops: 1200, personal: 300, rentals: 2350 });
    expect(a.byEquipment[0]).toMatchObject({ commission: 200, daily: 2000, pct: 10 });
    const moves = call("treasury:monthMovements", { month: "2026-12" });
    expect(moves.filter((m: { src: string }) => m.src === "hassan_transfers" || m.src === "hassan_rentals").map((m: { amount: number }) => m.amount).sort()).toEqual([2350, 3000]);
    // مصاريفه من خزنته مش طالعة من خزنة الشركة
    expect(moves.some((m: { src: string }) => m.src === "hassan_treasury_expenses")).toBe(false);
  });
});

describe("التشغيل: شراكة مؤقتة على كذا معدة، جدول الأقساط، ديون الدهب، الخزن", () => {
  const withHassan = () => {
    const o = ops();
    const h: Record<string, (e: unknown, a: unknown) => any> = {};
    const shared = { ...makeShared(o.db), pushToCloud() {} };
    const ipc = { handle: (c: string, f: (e: unknown, a: unknown) => any) => (h[c] = f) };
    require("../operations/electron/handlers/hassanAccount.js")(o.db, ipc, shared);
    require("../operations/electron/handlers/gold.js")(o.db, ipc);
    const call2 = (c: string, a: unknown) => (require("../operations/electron/calc.js").clearCalcCache(), h[c](null, a));
    return { ...o, call2, shared };
  };
  const work = (call: (c: string, a: unknown) => any, eq: number, d: string) => {
    call("dailyLogs:upsert", { equipment_id: eq, date: d, role: "driver", shift_label: "", person_name: "", actual_hours: 8, base_hours: 8, day_rate: 900 });
    call("dailyLogs:upsert", { equipment_id: eq, date: d, role: "contractor", shift_label: "", person_name: "النور", actual_hours: 8, base_hours: 8, day_rate: 1000 });
  };

  it("٣٠٠ ألف على معدتين: نسبته من سعر السوق على كل معدة ونسبته من ربح تشغيل المعدة بتتخصم من كوميشن الإدارة", () => {
    const { db, call, shared } = withHassan();
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر'), (2, 'بوكلين')").run();
    for (const d of ["2026-12-02", "2026-12-03"]) {
      work(call, 1, d);
      work(call, 2, d);
    }
    const before = shared.computeCommissionRows("2026-12").total; // 100 × يومين × معدتين = 400
    expect(before).toBe(400);
    call("tempPartners:save", {
      name: "عم سيد", mode: "stake", start_date: "2026-12-01", method_in: "cash",
      stakes: [
        { equipment_id: 1, amount: 100000, purchase_price: 900000, market_price: 1000000 }, // 10%
        { equipment_id: 2, amount: 200000, purchase_price: 400000, market_price: 800000 }, // 25%
      ],
    });
    const t = call("tempPartners:list", {})[0];
    expect(t.principal).toBe(300000);
    expect(t.stakes.map((s: { pct: number }) => s.pct)).toEqual([10, 25]);
    // ربح تشغيل كل معدة 1800: 10% × 1800 + 25% × 1800 = 630، بتتخصم من كوميشن الإدارة مش من ربح المعدة
    const row = t.rows.find((r: { month: string }) => r.month === "2026-12");
    expect(row).toMatchObject({ share: 630 });
    expect(row.perEquipment.map((q: { pct: number; share: number }) => [q.pct, q.share])).toEqual([[10, 180], [25, 450]]);
    expect(shared.computeCommissionRows("2026-12").total).toBe(before - 630);
    expect(call("equipment:summary", { equipment_id: 1, month: "2026-12" }).netProfit).toBe(1800);
    expect(call("equipment:summary", { equipment_id: 2, month: "2026-12" }).netProfit).toBe(1800);
    expect(() => call("tempPartners:save", { name: "س", mode: "stake", start_date: "2026-12-01", stakes: [{ equipment_id: 1, amount: 2000000, market_price: 1000000 }] })).toThrow(/أكبر من سعر المعدة/);
  });

  it("جدول الأقساط: ادفع قسط شهر معيّن بيلوّنه، وإجمالي الشهر بيخلص لما كله يتدفع", () => {
    const { call, call2 } = withHassan();
    call("installments:create", { title: "عربية", amount: 1000, count: 3, start_date: "2026-12-05", note: null });
    call("installments:create", { title: "جمعية", amount: 500, count: null, start_date: "2026-12-10", note: null });
    let t = call2("hassanInstallments:table", { from: "2026-12", to: "2027-02" });
    expect(t.rows[0]).toMatchObject({ due: 1500, paidAmount: 0, allPaid: false });
    expect(t.rows[2].cells[1].number).toBe(3);
    // ادفع قسط يناير (رقم ٢) قبل ديسمبر
    call("installments:pay", { id: 1, date: "2027-01-05", method: "cash", number: 2 });
    expect(() => call("installments:pay", { id: 1, date: "2027-01-05", method: "cash", number: 2 })).toThrow(/اتدفع قبل كده/);
    call("installments:pay", { id: 2, date: "2026-12-10", method: "cash", number: 1 });
    call("installments:pay", { id: 1, date: "2026-12-05", method: "cash" }); // الجاي = رقم ١
    t = call2("hassanInstallments:table", { from: "2026-12", to: "2027-02" });
    expect(t.rows[0]).toMatchObject({ allPaid: true, paidAmount: 1500 });
    expect(t.rows[1].cells[1]).toMatchObject({ paid: true, number: 2 });
    expect(t.rows[1].allPaid).toBe(false); // جمعية يناير لسه
    expect(call("installments:list", {}).find((i: { id: number }) => i.id === 1)).toMatchObject({ paidCount: 2, nextNumber: 3 });
  });

  it("ديون الدهب بخطة شهور: كل شهر جرامات، وكسبت ولا خسرت، والحصيلة في الآخر", () => {
    const { call2 } = withHassan();
    const { id } = call2("gold:add", { kind: "loan", direction: "borrow", party: "أحمد", date: "2026-12-01", grams: 30, price: 4000, karat: "21", plan_count: 3, plan_start: "2027-01" });
    let l = call2("gold:summary", {}).loans[0];
    expect(l.plan.months.map((m: { month: string; grams: number }) => `${m.month}:${m.grams}`)).toEqual(["2027-01:10", "2027-02:10", "2027-03:10"]);
    call2("gold:add", { kind: "loan", direction: "repay", ref_id: id, date: "2027-01-28", grams: 10, price: 4200, plan_month: "2027-01" }); // الدهب غلي: خسرت
    expect(() => call2("gold:add", { kind: "loan", direction: "repay", ref_id: id, date: "2027-01-29", grams: 10, price: 4200, plan_month: "2027-01" })).toThrow(/اتسدد قبل كده/);
    call2("gold:add", { kind: "loan", direction: "repay", ref_id: id, date: "2027-02-28", grams: 10, price: 3900, plan_month: "2027-02" }); // رخص: كسبت
    l = call2("gold:summary", {}).loans[0];
    expect(l.plan.months[0].repay.gain).toBe(-2000);
    expect(l.plan.months[1].repay.gain).toBe(1000);
    expect(l.gain).toBe(-1000);
    expect(l.paidValue).toBe(10 * 4200 + 10 * 3900);
    expect(l.remaining).toBe(10);
  });

  it("خزنة جديدة باسمك بتتحط في كل أماكن الدفع، واسم خزنة حسن بإيدك، ونوع مصروف مستخدم مبيتمسحش", () => {
    const { db, call, call2 } = withHassan();
    const a = call("treasury:create", { label: "بنك مصر" });
    expect(() => call("treasury:create", { label: "بنك مصر" })).toThrow(/فيه خزنة/);
    call("treasury:renameHassan", { label: "بنك حسن" });
    const labels = call("treasury:labels", {});
    expect(labels[a.name]).toBe("بنك مصر");
    expect(labels.hassan).toBe("بنك حسن");
    expect(call("treasury:list", {}).some((r: { name: string; name_ar: string }) => r.name === a.name && r.name_ar === "بنك مصر")).toBe(true);
    // الدفع من الخزنة الجديدة بيحسب في رصيدها
    call("treasury:setOpening", { id: a.id, opening_balance: 10000, opening_date: "2026-01-01" });
    call("hassanTreasury:create", { date: "2026-12-11", amount: 400, description: "بنزين", category: "بنزين", method: a.name });
    expect(call("treasury:summary", { month: "2026-12" }).find((r: { id: number }) => r.id === a.id).balance).toBe(9600);
    // رأس مال السنة الجديدة: رصيد من يوم معيّن + التزامات
    call("treasury:setOpening", { id: a.id, opening_balance: 50000, opening_date: "2027-01-01" });
    call("dues:addManual", { title: "رصيد بداية السنة", party: "فلان", amount: 7000, due_date: "2027-01-01", direction: "receive", repeat_monthly: false });
    expect(call("treasury:summary", { month: "2027-01" }).find((r: { id: number }) => r.id === a.id).balance).toBe(50000);
    expect(call2("hassanAccount:cash", {})).toBeDefined();
    // نوع مصروف مستخدم
    db.prepare("INSERT INTO equipment (id, name) VALUES (1, 'لودر')").run();
    const cat = call("expenseCategories:create", { name: "زيت", grp: "maintenance" });
    call("monthlyExpenses:create", { equipment_id: 1, month: "2026-12", date: "2026-12-05", category_id: cat.id, amount: 100, payment_method: null, note: null, receipt_image: null });
    expect(() => call("expenseCategories:delete", { id: cat.id })).toThrow(/مستخدم في 1 مصروف/);
  });
});

describe("التشغيل: بدل للسواق في صفحته", () => {
  it("بيزود الباقي له، وبيتعدّل ويتمسح", () => {
    const db = setupOperationsDatabase(new Database(":memory:"));
    const h: Record<string, (e: unknown, a: unknown) => any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    const ipc = { handle: (c: string, f: (e: unknown, a: unknown) => unknown) => (h[c] = f) };
    const shared = { ...makeShared(db), pushToCloud() {} };
    for (const n of ["payroll", "payrollExtras", "treasury"]) require(`../operations/electron/handlers/${n}.js`)(db, ipc, shared);
    db.prepare("INSERT INTO employees (id, name, wage_type, rate, fixed_salary) VALUES (1, 'سيد', 'monthly', 6000, 1)").run();
    const a = h["employeeAllowances:create"](null, { employee_id: 1, month: "2026-10", date: "2026-10-05", amount: 500, note: "مواصلات" });
    const detail = () => h["payroll:detail"](null, { employee_id: 1, month: "2026-10" });
    expect(detail()).toMatchObject({ allowancesTotal: 500, netPay: 6500, remaining: 6500 });
    expect(shared.payrollSummary("2026-10")[0]).toMatchObject({ allowances_total: 500, remaining: 6500 });
    h["treasury:movementUpdate"](null, { src: "employee_allowances", src_id: a.id, date: "2026-10-06", amount: 700, note: "سكن" });
    expect(detail().allowances[0]).toMatchObject({ date: "2026-10-06", amount: 700, note: "سكن" });
    h["employeeAllowances:delete"](null, { id: a.id });
    expect(detail()).toMatchObject({ allowancesTotal: 0, remaining: 6000 });
  });
});
