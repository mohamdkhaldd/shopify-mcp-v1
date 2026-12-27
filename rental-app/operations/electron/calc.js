// حسابات التشغيل الصافية: قيمة اليوم والأوفر، مرتب السواق، ربح المعدة في الشهر.
// دوال بتاخد قاعدة البيانات وترجّع أرقام — من غير أي قناة للشاشة.

// Overtime rule (doc section 3), applied identically to السركي and المقاول:
// hourly rate = day_rate / 8, overtime = MAX(0, actual - base) hours,
// day value = day_rate + overtime_hours * hourly_rate. سركي سوق has no
// hours at all — the day value is just whatever fixed amount was entered.
function computeDayValue(log) {
  if (log.is_day_off) return 0;
  if (log.role === "market") return (log.fixed_value ?? 0) - (log.hassan_commission ?? 0);
  if (log.is_paid_leave) return 0;
  const dayRate = log.day_rate ?? 0;
  const baseHours = log.base_hours ?? 0;
  // سعر الساعة بيتحسب من ساعات الأساس المسجلة لليوم ده نفسه، مش رقم ثابت —
  // لو الأساسي 9 ساعات مثلاً، الساعة بتتحسب على أساس 9 مش 8.
  const hourlyRate = dayRate / (baseHours || 8);
  // لو الساعات الفعلية متكتبتش خالص (لسه فاضية)، معناها يوم عادي كامل —
  // نعتبرها زي الساعات الأساسية بالظبط (فرق = صفر)، مش صفر ساعة عمل (اللي
  // كان هيصفّر القيمة بالغلط). فوق ساعات الأساس بيزود، وتحتها بيخصم بنفس
  // النسبة — بس لما الساعات الفعلية تتكتب فعلاً.
  const actualHours = log.actual_hours ?? baseHours;
  const diffHours = actualHours - baseHours;
  // سعر ساعة الأوفر تايم بيتكتب بإيده في الشيت لو فيه أوفر تايم — لو
  // متكتبش بيفضل اليومية ÷ الساعات الأساسية زي الأول. الساعات الناقصة عن
  // الأساسي بتتخصم دايمًا بسعر الساعة العادي.
  if (diffHours > 0 && log.overtime_rate != null) return dayRate + diffHours * log.overtime_rate;
  return dayRate + diffHours * hourlyRate;
}

// حساب المقاول شهر بشهر: شغل كل شهر، واتدفع عنه كام، والباقي. الدفعة اللي
// اخترت إنها "عن شهر كذا" بتروح للشهر ده؛ والدفعة من غير شهر بتسدد الشهور
// اللي فاتت الأول (الأقدم فالأحدث).
// "opening" = الرصيد القديم قبل أول شهر.
// نسب الضرايب (من الإعدادات): القيمة المضافة والاستقطاع
function taxRates(db) {
  const get = (k, d) => {
    const v = Number(db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k)?.value);
    return Number.isFinite(v) && v >= 0 ? v : d;
  };
  return { vat: get("ops_vat_rate", 14), wht: get("ops_wht_rate", 3) };
}
// المقاول الشركة بيدفع قيمة الشغل + ١٤٪ − ٣٪ اللي بيستقطعها (لو متعلّم عليهم)
function contractorTaxFactor(db, contractor) {
  if (!contractor?.is_company) return 1;
  const r = taxRates(db);
  return 1 + (contractor.vat_applies ? r.vat / 100 : 0) - (contractor.wht_applies ? r.wht / 100 : 0);
}
// قيمة شغل المقاول كلها (بالضرايب) من أيام شيت المقاول
function contractorWorkTotal(db, contractor, logs) {
  return logs.reduce((s, l) => s + computeDayValue(l), 0) * contractorTaxFactor(db, contractor);
}

function _contractorMonthBreakdown(db, contractor) {
  const logs = db
    .prepare("SELECT * FROM daily_logs WHERE role = 'contractor' AND person_name = ?")
    .all(contractor.name);
  const payments = db
    .prepare("SELECT * FROM contractor_payments WHERE contractor_id = ? ORDER BY date, id")
    .all(contractor.id);
  const rows = new Map();
  const row = (month) => {
    if (!rows.has(month)) rows.set(month, { month, work: 0, paid: 0, remaining: 0, covered: [] });
    return rows.get(month);
  };
  if (contractor.opening_balance) row("opening").work += contractor.opening_balance;
  const factor = contractorTaxFactor(db, contractor);
  for (const l of logs) row(l.date.slice(0, 7)).work += computeDayValue(l) * factor;
  // "opening" < أي "YYYY-MM"؟ لأ — فبنرتب بإيدينا: الرصيد القديم الأول.
  const ordered = [...rows.values()].sort((a, b) =>
    a.month === "opening" ? -1 : b.month === "opening" ? 1 : a.month.localeCompare(b.month)
  );
  // الدفعة اللي متحدد إنها "عن شهر كذا" بتروح للشهر ده؛ والزيادة عنه
  // والدفعات اللي من غير شهر بتسدد الأقدم الأول (بترتيب تاريخ الدفعة).
  // وكل شهر بيعرف اتسدد من أنهي دفعة وبكام.
  const byMonth = new Map(ordered.map((r) => [r.month, r]));
  const spread = (p, amount) => {
    let left = amount;
    for (const r of ordered) {
      if (left <= 0) break;
      const take = Math.min(left, Math.max(0, r.work - r.paid));
      if (take <= 0) continue;
      r.paid += take;
      r.covered.push({ date: p.date, amount: take, payment_id: p.id });
      left -= take;
    }
    return left;
  };
  const leftovers = [];
  for (const p of payments.filter((x) => x.for_month)) {
    const r = byMonth.get(p.for_month);
    const take = r ? Math.min(p.amount, Math.max(0, r.work - r.paid)) : 0;
    if (take > 0) {
      r.paid += take;
      r.covered.push({ date: p.date, amount: take, payment_id: p.id });
    }
    if (p.amount - take > 0) leftovers.push({ p, amount: p.amount - take });
  }
  let pool = 0;
  for (const p of payments.filter((x) => !x.for_month)) leftovers.push({ p, amount: p.amount });
  leftovers.sort((a, b) => a.p.date.localeCompare(b.p.date) || a.p.id - b.p.id);
  for (const { p, amount } of leftovers) pool += spread(p, amount);
  for (const r of ordered) r.remaining = r.work - r.paid;
  // pool اللي فاضل = دفع زيادة (مقدّم) عن كل اللي عليه.
  return { months: ordered.filter((r) => r.work !== 0 || r.paid !== 0), advance: pool };
}

// ساعات الشغل من «من – إلى»: اليوم العادي ٩ ساعات (٨ شغل + ١ غدا)، فالساعة
// اللي بعد الـ ٨ لحد الـ ٩ هي الغدا ومبتتحسبش. لو اشتغل ساعة الغدا (lunch)
// بتتحسب ساعة زيادة. لو «إلى» قبل «من» يبقى الشغل عدّى نص الليل.
function workHours(start, end, lunch) {
  const mins = (t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? "");
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = mins(start);
  const b = mins(end);
  if (a == null || b == null || a === b) return null;
  const span = (b - a + (b < a ? 24 * 60 : 0)) / 60;
  const hours = span - Math.min(1, Math.max(0, span - 8)) + (lunch ? 1 : 0);
  return Math.round(hours * 100) / 100;
}

// خصم الساعات الناقصة من مرتب السواق (وأوفر وخصم السواق الشهري) بيتطبق من
// شهر التحديث ورايح — عشان الحسابات القديمة المقفولة متتغيرش.
const HOURS_RULE_FROM = "2026-12";
const hoursRuleApplies = (log) => !!log.start_time || String(log.date ?? "") >= HOURS_RULE_FROM;
// فرق ساعات اليوم عن الأساسي (بالسالب = ناقص)
function hoursDiff(log) {
  if (log.is_day_off || log.is_paid_leave || log.actual_hours == null || !(log.base_hours > 0)) return 0;
  const diff = log.actual_hours - log.base_hours;
  return diff < 0 && !hoursRuleApplies(log) ? 0 : diff;
}

// مرتب السائق مبني على سعره الثابت المسجل في الإعدادات، مش على أي رقم متكتب
// في شيت السركي (ده بقى بيمثل قد إيه المعدة اشتغلت بيه، رقم مختلف تمامًا).
// بيتطبق على أصحاب الأجر اليومي بس — مفيش أوفر تايم ولا إجازة جمعة تلقائية،
// بيتحسب بس من الأيام المسجلة فعليًا.
function computeDriverWageValue(log, employeeRate) {
  // يوم المعدة مشتغلتش فيه بس اتعلّم "إجازة مدفوعة" للسواق ده — بياخد
  // يوميته الأساسية كاملة (من غير أوفر تايم طبعًا).
  if (log.is_day_off && log.is_paid_leave) return employeeRate;
  if (log.is_paid_leave || log.is_day_off) return 0;
  return employeeRate + hoursDiff(log) * (employeeRate / (log.base_hours || 8));
}

// نوع الأجر والسعر بتاع أي موظف في شهر معيّن — بياخد أحدث سطر تاريخ ساري
// وقت الشهر ده (مش أحدث تعديل عالإطلاق)، عشان تعديل المرتب دلوقتي ميغيرش
// حساب شهور فاتت. لو مفيش تاريخ مسجل (حالة نادرة)، بيرجع القيم الحالية.
function getEmployeeStateForMonth(db, employeeId, month) {
  const row = db
    .prepare(
      `SELECT wage_type, rate, fixed_salary, allowance FROM employee_rate_history
       WHERE employee_id = ? AND effective_month <= ? ORDER BY effective_month DESC LIMIT 1`
    )
    .get(employeeId, month);
  if (row) return { wage_type: row.wage_type, rate: row.rate, fixed_salary: !!row.fixed_salary, allowance: row.allowance || 0 };
  const emp = db.prepare("SELECT wage_type, rate, fixed_salary, allowance FROM employees WHERE id = ?").get(employeeId);
  return { wage_type: emp.wage_type, rate: emp.rate, fixed_salary: !!emp.fixed_salary, allowance: emp.allowance || 0 };
}

function daysInMonthList(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const daysCount = new Date(year, month, 0).getDate();
  return Array.from({ length: daysCount }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`);
}

// موظف بمرتب شهري وله حضور مرتبط بالسركي (سواق شهري مثلًا): مرتبه بيتقسم
// على عدد أيام الشهر، وأي يوم مفيش له حضور (سجل عادي) ولا إجازة مدفوعة
// مُعلّمة بيتخصم من مرتبه — من غير أي استثناء تلقائي ليوم الجمعة، لازم
// المكتب يعلّم بنفسه أي يوم عايز يتحسب مدفوع من غير شغل (سواء جمعة أو أي
// يوم تاني). أما الموظف اللي مرتبه ثابت مهما حصل (زي مكنيكي مش بيتسجل في
// سركي أي معدة أصلًا) فبياخد مرتبه كامل من غير أي حساب حضور.
function monthlyEmployeeGrossPay(db, emp, month) {
  const state = getEmployeeStateForMonth(db, emp.id, month);
  const days = daysInMonthList(month);
  const dailyRate = state.rate / days.length;
  if (state.fixed_salary) {
    return { grossPay: state.rate, deductedDays: 0, dailyRate, logs: [] };
  }
  const logs = db
    .prepare("SELECT * FROM daily_logs WHERE role = 'driver' AND person_name = ? AND date LIKE ?")
    .all(emp.name, `${month}%`);
  const accountedDates = new Set(logs.map((l) => l.date));
  let deductedDays = 0;
  for (const date of days) {
    if (accountedDates.has(date)) continue;
    deductedDays++;
  }
  // أوفر تايم الشهري وساعاته الناقصة: بسعر ساعة اليوم من مرتبه
  const hoursPay = logs.reduce((s, l) => s + hoursDiff(l) * (dailyRate / (l.base_hours || 8)), 0);
  return { grossPay: state.rate - deductedDays * dailyRate + (hoursRuleApplies({ date: `${month}-01` }) ? hoursPay : 0), deductedDays, dailyRate, logs };
}

// عدد أيام الشغل والإجازة لمعدة في فترة (شهر "2026-10" أو سنة "2026") —
// اليوم بيتحسب شغل لو فيه أي سطر (مقاول/سركي/سوق، أي شيفت) مش متعلّم
// "مشتغلش"، وإجازة لو كل سطوره متعلّمة "مشتغلش". الأيام اللي مفيهاش أي سطر
// خالص مش داخلة في الاتنين — عشان تبان لو فيه أيام لسه متسجلتش.
function equipmentDayCounts(db, equipmentId, periodPrefix) {
  const rows = db
    .prepare(
      `SELECT date, MIN(is_day_off) AS all_off FROM daily_logs
       WHERE equipment_id = ? AND date LIKE ? GROUP BY date`
    )
    .all(equipmentId, `${periodPrefix}%`);
  let workDays = 0;
  let offDays = 0;
  for (const r of rows) {
    if (r.all_off) offDays++;
    else workDays++;
  }
  return { workDays, offDays };
}

// بيرجع نص زي "مان لفت 42: 10 أيام، بوكيت: 5 أيام" لموظف اشتغل على أكتر من
// معدة في شهر معيّن — مستخدم في تفاصيل حركة الخزنة عشان يوضّح مرتب/سلفة/
// مكافأة أي سواق جت من شغله على أنهي معدات وقد إيه.
function equipmentDaysNote(db, employeeName, month) {
  const logs = db
    .prepare("SELECT equipment_id FROM daily_logs WHERE role = 'driver' AND person_name = ? AND date LIKE ?")
    .all(employeeName, `${month}%`);
  if (logs.length === 0) return null;
  const daysByEquipment = new Map();
  for (const l of logs) daysByEquipment.set(l.equipment_id, (daysByEquipment.get(l.equipment_id) ?? 0) + 1);
  return [...daysByEquipment.entries()]
    .map(([equipmentId, days]) => {
      const eq = db.prepare("SELECT name FROM equipment WHERE id = ?").get(equipmentId);
      return `${eq?.name ?? "—"}: ${days} يوم`;
    })
    .join("، ");
}

// مرتب السواق بيتحط كمصروف على المعدة يوم بيوم حسب الأيام اللي اشتغلها في
// السركي — حتى لو لسه متدفعلوش حاجة (ده مكانه صفحة المرتبات وبيفضل زي ما
// هو). صاحب الأجر اليومي: يوميته عن كل يوم (مع الأوفر تايم، ويوم الإجازة
// المدفوعة بيوميته الأساسية). صاحب المرتب الشهري: مرتبه ÷ عدد أيام الشهر عن
// كل يوم متسجل باسمه على المعدة. يعني لو اشتغل 10 أيام بـ 400 = 4000 مصروف.
function driverWageForLog(db, log, cache) {
  if (!log.person_name) return 0;
  const key = `${log.person_name}|${log.date.slice(0, 7)}`;
  let info = cache.get(key);
  if (info === undefined) {
    const employee = db.prepare("SELECT id FROM employees WHERE name = ?").get(log.person_name);
    info = employee ? getEmployeeStateForMonth(db, employee.id, log.date.slice(0, 7)) : null;
    if (info && info.wage_type === "monthly") info = { ...info, perDay: info.rate / daysInMonthList(log.date.slice(0, 7)).length };
    cache.set(key, info);
  }
  if (!info) return 0;
  if (info.wage_type === "monthly") {
    if (log.is_day_off && !log.is_paid_leave) return 0;
    return info.perDay + (!info.fixed_salary && hoursRuleApplies(log) ? hoursDiff(log) * (info.perDay / (log.base_hours || 8)) : 0);
  }
  return computeDriverWageValue(log, info.rate);
}

// حافز السواق بيتحط مصروف على المعدة اللي اشتغل عليها في شهر الحافز — ولو
// اشتغل الشهر ده على أكتر من معدة بيتقسم على أيام شغله على كل واحدة.
function driverBonusShares(db, equipmentId, month) {
  const bonuses = db
    .prepare(
      `SELECT b.amount, COALESCE(NULLIF(b.month, ''), substr(b.date, 1, 7)) AS month, e.name
       FROM employee_bonuses b JOIN employees e ON e.id = b.employee_id
       ${month ? "WHERE COALESCE(NULLIF(b.month, ''), substr(b.date, 1, 7)) = ?" : ""}`
    )
    .all(...(month ? [month] : []));
  const daysStmt = db.prepare(
    `SELECT equipment_id, COUNT(*) AS c FROM daily_logs
     WHERE role = 'driver' AND person_name = ? AND date LIKE ? AND NOT (is_day_off = 1 AND is_paid_leave = 0)
     GROUP BY equipment_id`
  );
  const byName = new Map();
  for (const b of bonuses) {
    const rows = daysStmt.all(b.name, `${b.month}%`);
    const total = rows.reduce((sum, r) => sum + r.c, 0);
    const mine = rows.find((r) => r.equipment_id === equipmentId)?.c ?? 0;
    if (!total || !mine) continue;
    byName.set(b.name, (byName.get(b.name) ?? 0) + (b.amount * mine) / total);
  }
  return [...byName.entries()].map(([name, amount]) => ({ name, amount }));
}

// بدل السواق (مواصلات…) بيتحط على المعدة زي الحافز: على أيام شغله عليها.
function driverAllowanceShares(db, equipmentId, month) {
  const months = month
    ? [month]
    : db.prepare("SELECT DISTINCT substr(date, 1, 7) AS m FROM daily_logs WHERE equipment_id = ? AND role = 'driver'").all(equipmentId).map((r) => r.m);
  const daysStmt = db.prepare(
    `SELECT equipment_id, COUNT(*) AS c FROM daily_logs
     WHERE role = 'driver' AND person_name = ? AND date LIKE ? AND NOT (is_day_off = 1 AND is_paid_leave = 0)
     GROUP BY equipment_id`
  );
  const byName = new Map();
  for (const m of months) {
    const people = db
      .prepare(
        `SELECT DISTINCT e.id, e.name FROM daily_logs l JOIN employees e ON e.name = l.person_name
         WHERE l.equipment_id = ? AND l.role = 'driver' AND l.date LIKE ?`
      )
      .all(equipmentId, `${m}%`);
    for (const p of people) {
      const entries = db.prepare("SELECT COALESCE(SUM(amount), 0) AS t FROM employee_allowances WHERE employee_id = ? AND month = ?").get(p.id, m).t;
      const allowance = getEmployeeStateForMonth(db, p.id, m).allowance + entries;
      if (!allowance) continue;
      const rows = daysStmt.all(p.name, `${m}%`);
      const total = rows.reduce((sum, r) => sum + r.c, 0);
      const mine = rows.find((r) => r.equipment_id === equipmentId)?.c ?? 0;
      if (mine) byName.set(p.name, (byName.get(p.name) ?? 0) + (allowance * mine) / total);
    }
  }
  return [...byName.entries()].map(([name, amount]) => ({ name, amount }));
}

function _driverSalaryForEquipment(db, equipmentId, month) {
  const logs = month
    ? db
        .prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'driver' AND date LIKE ?")
        .all(equipmentId, `${month}%`)
    : db.prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'driver'").all(equipmentId);
  const cache = new Map();
  const wages = logs.reduce((sum, l) => sum + driverWageForLog(db, l, cache), 0);
  const extras = [...driverBonusShares(db, equipmentId, month), ...driverAllowanceShares(db, equipmentId, month)];
  return wages + extras.reduce((sum, b) => sum + b.amount, 0);
}

// نفس حساب مرتب السائق بس مقسّم بالاسم — لو أكتر من سواق شغلوا على نفس
// المعدة في نفس الشهر (سواق اتغيّر نص الشهر مثلًا)، كل واحد بيظهر في شيت
// المصروفات بمرتبه لوحده بدل رقم واحد مجمّع مالوش اسم.
function driverSalaryBreakdownForEquipment(db, equipmentId, month) {
  const logs = db
    .prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'driver' AND date LIKE ?")
    .all(equipmentId, `${month}%`);
  const cache = new Map();
  const byDriver = new Map();
  for (const l of logs) {
    const amount = driverWageForLog(db, l, cache);
    if (amount > 0) byDriver.set(l.person_name, (byDriver.get(l.person_name) ?? 0) + amount);
  }
  const rows = [...byDriver.entries()].map(([name, amount]) => ({ name, amount }));
  for (const b of driverBonusShares(db, equipmentId, month)) rows.push({ name: `${b.name} — حافز`, amount: b.amount });
  for (const a of driverAllowanceShares(db, equipmentId, month)) rows.push({ name: `${a.name} — بدل`, amount: a.amount });
  return rows;
}

// صافي ربح معدة واحدة في شهر واحد — دخل السركي + السركي سوق ناقص المصروفات
// اليدوية ناقص مرتب السائق. مستخدمة في توزيع أرباح الشركاء بالشهر وبالسنة.
function _equipmentMonthBaseProfit(db, equipmentId, monthKey) {
  const driverIncome = db
    .prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'driver' AND date LIKE ?")
    .all(equipmentId, `${monthKey}%`)
    .reduce((sum, l) => sum + computeDayValue(l), 0);
  const marketIncome = db
    .prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'market' AND date LIKE ?")
    .all(equipmentId, `${monthKey}%`)
    .reduce((sum, l) => sum + computeDayValue(l), 0);
  const expense = db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM monthly_expenses WHERE equipment_id = ? AND month = ?")
    .get(equipmentId, monthKey).total;
  const driverSalaryExpense = driverSalaryForEquipment(db, equipmentId, monthKey);
  return driverIncome + marketIncome - expense - driverSalaryExpense;
}
// صافي ربح المعدة للشركاء = ربح تشغيلها. نصيب الشريك المؤقت مش من مصروفات
// المعدة — بيتحسب نسبة من تشغيلها لكن بيتخصم من كوميشن الإدارة (shared.js).
function _equipmentMonthNetProfit(db, equipmentId, monthKey) {
  return equipmentMonthBaseProfit(db, equipmentId, monthKey);
}

// تفصيل دخل معدة معينة مقسّم بالشيفت (سركي أساسي / وردية 2 / ...) — عرض بس،
// مالوش أي علاقة بحساب equipmentMonthNetProfit أو نصيب الشريك (المصروفات
// ومرتب السائق بيتخصموا مرة واحدة على مستوى المعدة كلها، مش لكل شيفت لوحده).
function equipmentShiftIncomeBreakdown(db, equipmentId, monthKey) {
  const logs = db
    .prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role IN ('driver','market') AND date LIKE ?")
    .all(equipmentId, `${monthKey}%`);
  const byShift = new Map();
  for (const log of logs) {
    const shiftLabel = log.shift_label ?? "";
    byShift.set(shiftLabel, (byShift.get(shiftLabel) ?? 0) + computeDayValue(log));
  }
  return [...byShift.entries()].map(([shift_label, income]) => ({ shift_label, income }));
}

// ذاكرة حسابات قصيرة: نفس الحساب (ربح معدة في شهر، مرتب سواقها، شهور المقاول)
// بيتطلب عشرات المرات في نفس الشاشة — بنحسبه مرة واحدة. بتتمسح مع أي تسجيل
// أو مسح، ومع كل طلب جديد من الشاشة (ipc.js)، فالأرقام دايمًا مظبوطة.
const memo = new Map();
function clearCalcCache() {
  memo.clear();
}
const keyOf = (a) => (a && typeof a === "object" ? JSON.stringify(a) : String(a));
function cached(name, fn) {
  return (db, ...args) => {
    const k = `${name}|${args.map(keyOf).join("|")}`;
    if (memo.has(k)) return memo.get(k);
    const v = fn(db, ...args);
    memo.set(k, v);
    return v;
  };
}
// الشراكة المؤقتة: نصيب الشريك بيتاخد من كوميشن حسن على المعدة (مش من أرباح
// الشركاء). نوعين: mode "fixed" = مبلغ في كل يوم فيه شغل (مش أكتر من كوميشن
// اليوم ده)، أو mode "pct" = نسبة من كوميشن حسن على المعدة في مدة الشراكة.
// بترجع [{ tp, days, base, share }] — base = كوميشن حسن في المدة.
const sharedByDb = new WeakMap();
function baseCommissionRows(db, month, equipmentId) {
  let s = sharedByDb.get(db);
  if (!s) {
    s = require("./shared")(db);
    sharedByDb.set(db, s);
  }
  return s.computeBaseCommissionRows(month, equipmentId).rows;
}
function _tempPartnerShares(db, equipmentId, month) {
  let tps = [];
  try {
    // نسبة ثابتة / مبلغ في اليوم على معدة واحدة، أو حصص بفلوسه على كذا معدة (نسبته على كل معدة لوحدها)
    tps = db.prepare("SELECT * FROM temp_partners WHERE equipment_id = ? AND COALESCE(mode, 'pct') <> 'stake'").all(equipmentId);
    for (const t of db.prepare("SELECT t.*, s.pct AS stake_pct FROM temp_partner_stakes s JOIN temp_partners t ON t.id = s.temp_partner_id WHERE s.equipment_id = ?").all(equipmentId))
      tps.push({ ...t, equipment_id: equipmentId, pct: t.stake_pct, mode: "stake" });
  } catch {
    return [];
  }
  if (!tps.length) return [];
  const rows = tps.some((t) => t.mode !== "stake") ? baseCommissionRows(db, month, equipmentId) : [];
  return tps.map((tp) => {
    const until = tp.returned_at || tp.end_date || "9999-12-31";
    if (tp.mode === "stake") {
      // «حسب فلوسه»: نسبته من ربح تشغيل المعدة في الشهر (بعد المصاريف ومرتب السواق)،
      // وبتتخصم من كوميشن الإدارة. لو الشراكة مغطية جزء من الشهر بس، النسبة على الأيام دي.
      const [y, mo] = month.split("-").map(Number);
      const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      const first = `${month}-01`;
      const last = `${month}-${String(dim).padStart(2, "0")}`;
      const from = tp.start_date > first ? tp.start_date : first;
      const to = until < last ? until : last;
      const covered = from > to ? 0 : Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
      if (covered <= 0) return { tp, stake: true, days: 0, base: 0, share: 0, pct: tp.pct };
      const monthProfit = equipmentMonthBaseProfit(db, equipmentId, month);
      const base = (monthProfit * covered) / dim;
      const days = db.prepare("SELECT COUNT(DISTINCT date) AS n FROM daily_logs WHERE equipment_id = ? AND date BETWEEN ? AND ?").get(equipmentId, from, to).n;
      return { tp, stake: true, days, base, share: (Math.max(0, base) * tp.pct) / 100, pct: tp.pct };
    }
    const work = new Map(); // يوم فيه شغل -> كوميشن اليوم
    let base = 0;
    for (const r of rows) {
      if (r.date < tp.start_date || r.date > until) continue;
      base += r.commission;
      if (r.source !== "expense") work.set(r.date, (work.get(r.date) ?? 0) + r.commission);
    }
    let share = 0;
    if (tp.mode === "fixed") {
      for (const c of work.values()) if (c > 0) share += Math.min(tp.day_amount ?? 0, c);
    } else {
      share = (Math.max(0, base) * tp.pct) / 100;
    }
    return { tp, days: work.size, base, share };
  });
}
const tempPartnerShares = cached("tps", _tempPartnerShares);
const contractorMonthBreakdown = cached("cmb", _contractorMonthBreakdown);
const driverSalaryForEquipment = cached("dse", _driverSalaryForEquipment);
const equipmentMonthBaseProfit = cached("embp", _equipmentMonthBaseProfit);
const equipmentMonthNetProfit = cached("emp", _equipmentMonthNetProfit);

module.exports = { workHours, HOURS_RULE_FROM, driverAllowanceShares, clearCalcCache, cached, tempPartnerShares, baseCommissionRows, computeDayValue, taxRates, contractorTaxFactor, contractorWorkTotal, contractorMonthBreakdown, computeDriverWageValue, getEmployeeStateForMonth, daysInMonthList, monthlyEmployeeGrossPay, equipmentDayCounts, equipmentDaysNote, driverWageForLog, driverBonusShares, driverSalaryForEquipment, driverSalaryBreakdownForEquipment, equipmentMonthNetProfit, equipmentMonthBaseProfit, equipmentShiftIncomeBreakdown };
