// أنواع المصروفات العامة (ثابتة)، وتحت كل واحد البنود اللي بتكتبها انت من
// الإعدادات (زي تحت الصيانة الدورية: زيت، فلاتر…). مرتب السائق بيتحسب لوحده
// تحت «سائق».
const EXPENSE_GROUPS = [
  { key: "admin", label: "مصاريف إدارية" },
  { key: "driver", label: "سائق" },
  { key: "breakdown", label: "أعطال" },
  { key: "petty", label: "نثريات" },
  { key: "maintenance", label: "صيانة دورية" },
  { key: "development", label: "تطوير" },
];
const GROUP_KEYS = EXPENSE_GROUPS.map((g) => g.key);

// أول مرة: بنخمّن النوع العام من اسم البند — وانت تغيّره من الإعدادات.
function guessGroup(name) {
  const n = String(name ?? "");
  if (/زيت|فلتر|فلاتر|شحم|غيار زيت|صيانة|سيرفيس/.test(n)) return "maintenance";
  if (/عطل|أعطال|اعطال|كاوتش|إطار|اطار|إصلاح|اصلاح|تصليح|قطع غيار|ورشة|خراطة|لحام|مكنيكي|ميكانيكي|كهرب/.test(n)) return "breakdown";
  if (/سواق|سائق|سايق|مرتب|إقامة|اقامة|أكل|اكل|سكن/.test(n)) return "driver";
  if (/ترخيص|تأمين|تامين|رسوم|إداري|اداري|مكتب|نقل|ونش|كارتة|كارته/.test(n)) return "admin";
  if (/تطوير|تعديل|إضافة|اضافة|جديد|كاميرا|جي بي اس|GPS/i.test(n)) return "development";
  return "petty";
}

// مصروفات معدة في شهر متقسمة على الـ ٦ أنواع (+ الإجمالي = المصروفات الكلية).
function groupTotals(db, equipmentId, month, driverSalary) {
  const totals = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0]));
  const subs = Object.fromEntries(GROUP_KEYS.map((k) => [k, new Map()]));
  for (const r of db
    .prepare(
      `SELECT COALESCE(ec.grp, 'petty') AS grp, COALESCE(ec.name, 'مصروفات تانية') AS name, SUM(me.amount) AS amount
       FROM monthly_expenses me LEFT JOIN expense_categories ec ON ec.id = me.category_id
       WHERE me.equipment_id = ? AND me.month = ? GROUP BY 1, 2`
    )
    .all(equipmentId, month)) {
    const g = GROUP_KEYS.includes(r.grp) ? r.grp : "petty";
    totals[g] += r.amount;
    subs[g].set(r.name, (subs[g].get(r.name) ?? 0) + r.amount);
  }
  for (const x of require("./calc").tempPartnerShares(db, equipmentId, month)) {
    if (!x.stake || !x.share) continue;
    totals.admin += x.share;
    const label = `شراكة مؤقتة — ${x.tp.name} (${x.tp.pct}%)`;
    subs.admin.set(label, (subs.admin.get(label) ?? 0) + x.share);
  }
  if (driverSalary) {
    totals.driver += driverSalary;
    subs.driver.set("مرتب السائق", (subs.driver.get("مرتب السائق") ?? 0) + driverSalary);
  }
  const groups = EXPENSE_GROUPS.map((g) => ({ ...g, amount: totals[g.key], items: [...subs[g.key]].map(([label, amount]) => ({ label, amount })) }));
  return { groups, total: groups.reduce((s, g) => s + g.amount, 0) };
}

module.exports = { EXPENSE_GROUPS, GROUP_KEYS, guessGroup, groupTotals };
