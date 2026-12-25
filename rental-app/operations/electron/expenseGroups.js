// أنواع المصروفات العامة: انت بتكتب اسم النوع وتختار لونه من الإعدادات، وتحت
// كل نوع البنود اللي بتكتبها. دول الأنواع اللي البرنامج بيبدأ بيهم. «سائق»
// (مرتب السواق بيتحسب تحته) و«نثريات» (البند اللي مالوش نوع) مبيتمسحوش.
const DEFAULT_GROUPS = [
  { key: "admin", label: "مصاريف إدارية", color: "#2563eb" },
  { key: "driver", label: "سائق", color: "#d97706" },
  { key: "breakdown", label: "أعطال", color: "#e11d48" },
  { key: "petty", label: "نثريات", color: "#9333ea" },
  { key: "maintenance", label: "صيانة دورية", color: "#16a34a" },
  { key: "development", label: "تطوير", color: "#0284c7" },
];
const FIXED_KEYS = ["driver", "petty"];

function seedGroups(db) {
  if (db.prepare("SELECT COUNT(*) AS n FROM expense_groups").get().n) return;
  const add = db.prepare("INSERT INTO expense_groups (key, label, color, sort) VALUES (?, ?, ?, ?)");
  DEFAULT_GROUPS.forEach((g, i) => add.run(g.key, g.label, g.color, i));
}
const listGroups = (db) => db.prepare("SELECT key, label, color FROM expense_groups ORDER BY sort, id").all();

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

// مصروفات معدة في شهر متقسمة على الأنواع (+ الإجمالي = المصروفات الكلية).
function groupTotals(db, equipmentId, month, driverSalary) {
  const list = listGroups(db);
  const keys = list.map((g) => g.key);
  const totals = Object.fromEntries(keys.map((k) => [k, 0]));
  const subs = Object.fromEntries(keys.map((k) => [k, new Map()]));
  for (const r of db
    .prepare(
      `SELECT COALESCE(ec.grp, 'petty') AS grp, COALESCE(ec.name, 'مصروفات تانية') AS name, SUM(me.amount) AS amount
       FROM monthly_expenses me LEFT JOIN expense_categories ec ON ec.id = me.category_id
       WHERE me.equipment_id = ? AND me.month = ? GROUP BY 1, 2`
    )
    .all(equipmentId, month)) {
    const g = keys.includes(r.grp) ? r.grp : "petty";
    totals[g] += r.amount;
    subs[g].set(r.name, (subs[g].get(r.name) ?? 0) + r.amount);
  }
  if (driverSalary) {
    totals.driver += driverSalary;
    subs.driver.set("مرتب السائق", (subs.driver.get("مرتب السائق") ?? 0) + driverSalary);
  }
  const groups = list.map((g) => ({ ...g, amount: totals[g.key], items: [...subs[g.key]].map(([label, amount]) => ({ label, amount })) }));
  return { groups, total: groups.reduce((s, g) => s + g.amount, 0) };
}

module.exports = { DEFAULT_GROUPS, FIXED_KEYS, seedGroups, listGroups, guessGroup, groupTotals };
