const { computeDayValue, driverSalaryForEquipment } = require("../calc");
const { groupTotals, EXPENSE_GROUPS } = require("../expenseGroups");

// الجداول: ملخص معدة شهر بشهر (الإيراد موقع/سوق، المصروفات بالـ ٦ أنواع،
// صافي الربح)، وجدول الشريك (نصيبه من كل معدة كل شهر).
// صافي الربح هنا «من غير كوميشن» (ده اللي الشركاء بيشوفوه وبيتقسم عليهم)،
// والكوميشن بيرجع لوحده عشان الشاشة تظهره بالباسورد بس.
module.exports = function register(db, ipcMain, shared) {
  const { computeCommissionRows } = shared;
  const sum = (logs) => logs.reduce((s, l) => s + computeDayValue(l), 0);
  const logs = (eid, role, m) => db.prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = ? AND date LIKE ?").all(eid, role, `${m}%`);
  const commissionCache = new Map();
  const commissionFor = (eid, m) => {
    if (!commissionCache.has(m)) commissionCache.set(m, computeCommissionRows(m).rows);
    return commissionCache.get(m).filter((r) => r.equipment_id === eid).reduce((s, r) => s + r.commission, 0);
  };

  function equipmentMonth(eid, m) {
    const site = sum(logs(eid, "driver", m));
    const market = sum(logs(eid, "market", m));
    const income = site + market;
    const { groups, total } = groupTotals(db, eid, m, driverSalaryForEquipment(db, eid, m));
    const net = income - total;
    const commission = commissionFor(eid, m);
    return { month: m, site, market, income, groups: Object.fromEntries(groups.map((g) => [g.key, g.amount])), expenses: total, net, commission, netWith: net + commission };
  }
  const totalsOf = (rows) => {
    const t = { site: 0, market: 0, income: 0, expenses: 0, net: 0, commission: 0, netWith: 0, groups: Object.fromEntries(EXPENSE_GROUPS.map((g) => [g.key, 0])) };
    for (const r of rows) {
      for (const k of ["site", "market", "income", "expenses", "net", "commission", "netWith"]) t[k] += r[k];
      for (const g of EXPENSE_GROUPS) t.groups[g.key] += r.groups[g.key];
    }
    return t;
  };

  function equipmentTable(eid, months) {
    commissionCache.clear();
    const equipment = db.prepare("SELECT id, name FROM equipment WHERE id = ?").get(eid);
    if (!equipment) throw new Error("المعدة مش موجودة");
    const rows = months.map((m) => equipmentMonth(eid, m));
    const shares = db
      .prepare("SELECT p.id, p.name, eps.percentage FROM equipment_partner_shares eps JOIN partners p ON p.id = eps.partner_id WHERE eps.equipment_id = ? ORDER BY COALESCE(p.sort_order, 999999), p.name")
      .all(eid);
    return { equipment, groups: EXPENSE_GROUPS, rows, totals: totalsOf(rows), shares };
  }

  ipcMain.handle("tables:equipment", (_e, { equipment_id, months }) => equipmentTable(equipment_id, months));

  ipcMain.handle("tables:partner", (_e, { partner_id, months }) => {
    commissionCache.clear();
    const partner = db.prepare("SELECT id, name FROM partners WHERE id = ?").get(partner_id);
    if (!partner) throw new Error("الشريك مش موجود");
    const equipment = db
      .prepare(
        `SELECT e.id, e.name, eps.percentage FROM equipment_partner_shares eps JOIN equipment e ON e.id = eps.equipment_id
         WHERE eps.partner_id = ? ORDER BY COALESCE(e.sort_order, 999999), e.name`
      )
      .all(partner_id);
    const tables = equipment.map((e) => ({ ...e, table: equipmentTable(e.id, months) }));
    const rows = months.map((m, i) => {
      const by = Object.fromEntries(tables.map((t) => [t.id, (t.table.rows[i].net * t.percentage) / 100]));
      return { month: m, by, total: Object.values(by).reduce((s, v) => s + v, 0) };
    });
    const totals = { by: Object.fromEntries(tables.map((t) => [t.id, rows.reduce((s, r) => s + r.by[t.id], 0)])), total: rows.reduce((s, r) => s + r.total, 0) };
    return { partner, equipment: tables, rows, totals };
  });
};
