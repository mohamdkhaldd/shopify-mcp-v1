// مستحقات الإدارة (صاحب الكوميشن) غير الكوميشن نفسه: حاجات بتدفعها من جيبها
// وتاخدها من الشركة. المصروف بيتخصم من المعدة عادي، وبيبقى مستحق للإدارة:
//  - أي مصروف معدة اتكتب إن «الإدارة دفعته» (سكن، مكنيكي…) — payment_method = hassan
//  - مشاوير الشغل بعربيتها (مصروف «عربية ملاكي» على المعدة)
// البنود اللي «بتتحسب في الكوميشن» مستثناة (محسوبة في الكوميشن أصلًا).

// العربيات بتدخل في الحساب من شهر التحديث — عشان الحساب القديم ميتغيرش.
const CAR_FROM = "2026-12";

const round = (n) => Math.round(n * 100) / 100;

// مصروفات المعدات اللي الإدارة دفعتها (أول دفعة + أي دفعات بعدها)
function paidByManagement(db, prefix) {
  const where = "COALESCE(ec.counts_as_commission, 0) = 0";
  return db
    .prepare(
      `SELECT me.id, me.month, COALESCE(me.date, me.month || '-01') AS date, COALESCE(me.paid_amount, me.amount) AS amount, me.note,
              COALESCE(ec.name, 'مصروف') AS category, e.name AS equipment_name
       FROM monthly_expenses me JOIN equipment e ON e.id = me.equipment_id LEFT JOIN expense_categories ec ON ec.id = me.category_id
       WHERE me.payment_method = 'hassan' AND me.month LIKE @m AND ${where}
       UNION ALL
       SELECT me.id, substr(p.date, 1, 7), p.date, p.amount, p.note, COALESCE(ec.name, 'مصروف'), e.name
       FROM expense_payments p JOIN monthly_expenses me ON me.id = p.expense_id JOIN equipment e ON e.id = me.equipment_id
         LEFT JOIN expense_categories ec ON ec.id = me.category_id
       WHERE p.method = 'hassan' AND p.date LIKE @m AND ${where}
       ORDER BY 3, 1`
    )
    .all({ m: `${prefix}%` });
}

// مشاوير الشغل بالعربيات الملاكي — ليها عند الشركة
function carTrips(db, prefix) {
  return db
    .prepare(
      `SELECT me.id, me.month, COALESCE(me.date, me.month || '-01') AS date, me.amount, me.note,
              'مصاريف عربيات' AS category, e.name AS equipment_name
       FROM monthly_expenses me JOIN equipment e ON e.id = me.equipment_id LEFT JOIN cars c ON c.id = me.car_id
       WHERE me.payment_method = 'car' AND COALESCE(c.kind, 'personal') <> 'work' AND me.month LIKE ? AND me.month >= ?
       ORDER BY 3, 1`
    )
    .all(`${prefix}%`, CAR_FROM);
}

const sum = (rows) => round(rows.reduce((s, r) => s + r.amount, 0));

// prefix = شهر أو سنة أو "" (الكل)
function managementReimbursements(db, prefix) {
  const rows = [...paidByManagement(db, prefix), ...carTrips(db, prefix)];
  const byCategory = new Map();
  for (const r of rows) byCategory.set(r.category, round((byCategory.get(r.category) ?? 0) + r.amount));
  return { rows, total: sum(rows), byCategory: [...byCategory].map(([category, amount]) => ({ category, amount })) };
}

module.exports = { CAR_FROM, paidByManagement, carTrips, managementReimbursements };
