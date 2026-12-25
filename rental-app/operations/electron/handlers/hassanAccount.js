const { computeDayValue } = require("../calc");
const { CAR_FROM, paidByManagement, managementReimbursements } = require("../mgmtDues");

// حساب صاحب الكوميشن (زي الشريك): ليه كوميشن كل شهر، بيتحوّله من خزن الشركة
// لخزنته، والباقي ليه عند الشركة. مصاريفه (تشغيل، مصروف وصدقات، هالك، عمال،
// أقساط، إيجارات، حساب شخصي، دهب) بتطلع من خزنته لو طريقة الدفع «hassan».
// بنبدأ من شهر البداية برصيد بداية (اللي ليه عند الشركة وقتها).
module.exports = function register(db, ipcMain, shared) {
  const { computeCommissionRows } = shared;
  const setting = (k, d) => db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k)?.value ?? d;
  const setSetting = (k, v) =>
    db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, String(v));
  const today = () => new Date().toISOString().slice(0, 10);
  const round = (n) => Math.round(n * 100) / 100;
  const monthsBetween = (a, b) => {
    const out = [];
    let [y, m] = a.split("-").map(Number);
    const [ty, tm] = b.split("-").map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      out.push(`${y}-${String(m).padStart(2, "0")}`);
      if (++m > 12) {
        m = 1;
        y++;
      }
    }
    return out;
  };

  function setup() {
    let start = setting("hassan_start", null);
    if (!start) {
      start = today().slice(0, 7);
      setSetting("hassan_start", start);
    }
    return { start, opening: Number(setting("hassan_opening", 0)) || 0, cashOpening: Number(setting("hassan_cash_opening", 0)) || 0 };
  }

  const commissionMonth = (m) => {
    const penalties = db.prepare("SELECT COALESCE(SUM(amount), 0) AS t FROM hassan_penalties WHERE date LIKE ?").get(`${m}%`).t;
    return computeCommissionRows(m).total - penalties;
  };
  const sumWhere = (sql, ...a) => db.prepare(sql).get(...a).t;
  const rentTotal = "rent + electricity + gas + water + other";
  // خد من الشركة = التحويلات لخزنته + أي مصروف ليه اتدفع من خزنة الشركة على طول
  const takenIn = (prefix) =>
    sumWhere("SELECT COALESCE(SUM(amount), 0) AS t FROM hassan_transfers WHERE date LIKE ?", `${prefix}%`) +
    sumWhere("SELECT COALESCE(SUM(amount), 0) AS t FROM hassan_treasury_expenses WHERE date LIKE ? AND method IS NOT NULL AND method <> 'hassan'", `${prefix}%`) +
    sumWhere(`SELECT COALESCE(SUM(${rentTotal}), 0) AS t FROM hassan_rentals WHERE month LIKE ? AND method IS NOT NULL AND method <> 'hassan'`, `${prefix}%`);

  // مصاريفه في شهر/سنة (من أي مكان)، متقسمة
  function spentIn(prefix) {
    const kinds = db
      .prepare("SELECT COALESCE(NULLIF(kind, ''), 'ops') AS k, SUM(amount) AS t FROM hassan_treasury_expenses WHERE date LIKE ? GROUP BY 1")
      .all(`${prefix}%`);
    const by = Object.fromEntries(kinds.map((r) => [r.k, r.t]));
    const rentals = sumWhere(`SELECT COALESCE(SUM(${rentTotal}), 0) AS t FROM hassan_rentals WHERE month LIKE ?`, `${prefix}%`);
    const ops = by.ops ?? 0;
    const personal = (by.personal ?? 0) + (by.charity ?? 0) + (by.waste ?? 0);
    return { ops, personal, charity: by.charity ?? 0, waste: by.waste ?? 0, rentals, total: ops + personal + rentals };
  }

  // اللي في خزنته دلوقتي
  // من شهر البداية بس (اللي قبله «من الصفر»)
  function cashBalance() {
    const { cashOpening, start } = setup();
    const from = `${start}-01`;
    const inn = sumWhere("SELECT COALESCE(SUM(amount), 0) AS t FROM hassan_transfers WHERE date >= ?", from);
    const exp = sumWhere("SELECT COALESCE(SUM(amount), 0) AS t FROM hassan_treasury_expenses WHERE method = 'hassan' AND date >= ?", from);
    const rentals = sumWhere(`SELECT COALESCE(SUM(${rentTotal}), 0) AS t FROM hassan_rentals WHERE method = 'hassan' AND month >= ?`, start);
    // اللي دفعه من جيبه على المعدات، وبنزين/مصاريف عربيته (بيستردهم من الشركة)
    const equipmentPaid = paidByManagement(db, "").filter((r) => r.date >= from).reduce((t, r) => t + r.amount, 0);
    const carFrom = `${start > CAR_FROM ? start : CAR_FROM}-01`;
    const carFuel = sumWhere(
      "SELECT COALESCE(SUM(f.amount), 0) AS t FROM car_fuel f LEFT JOIN cars c ON c.id = f.car_id WHERE COALESCE(c.kind, 'personal') <> 'work' AND f.date >= ?",
      carFrom
    );
    const ledger = sumWhere(
      "SELECT COALESCE(SUM(CASE WHEN type IN ('loan', 'collection') THEN amount ELSE -amount END), 0) AS t FROM hassan_ledger WHERE method = 'hassan' AND date >= ?",
      from
    );
    let gold = 0;
    try {
      const { goldCashDirection } = require("./gold");
      for (const r of db.prepare("SELECT g.direction, g.grams, g.price, p.direction AS parent_direction FROM hassan_gold g LEFT JOIN hassan_gold p ON p.id = g.ref_id WHERE g.method = 'hassan' AND g.date >= ?").all(from))
        gold += (goldCashDirection(r, r.parent_direction) === "in" ? 1 : -1) * r.grams * r.price;
    } catch {
      /* مفيش دهب */
    }
    return round(cashOpening + inn - exp - rentals + ledger + gold - equipmentPaid - carFuel);
  }

  function account(month) {
    const s = setup();
    const cur = month || today().slice(0, 7);
    const months = s.start <= cur ? monthsBetween(s.start, cur) : [];
    let owedCum = s.opening;
    const rows = months.map((m) => {
      const commission = commissionMonth(m);
      const taken = takenIn(m);
      const spent = spentIn(m);
      const extra = managementReimbursements(db, m).total;
      owedCum += commission + extra - taken;
      return { month: m, commission: round(commission), extra, taken: round(taken), spent: round(spent.total), net: round(taken - spent.total), owed: round(owedCum) };
    });
    const year = cur.slice(0, 4);
    const yRows = rows.filter((r) => r.month.startsWith(year));
    const sum = (rs, k) => round(rs.reduce((t, r) => t + r[k], 0));
    const reimb = managementReimbursements(db, cur);
    const mRow = rows.find((r) => r.month === cur) ?? { commission: round(commissionMonth(cur)), extra: reimb.total, taken: round(takenIn(cur)), spent: round(spentIn(cur).total), net: 0, owed: round(owedCum) };

    // الكوميشن على كل معدة الشهر ده، ونسبته من يومية المعدة (سعر المقاول)
    const byEq = new Map();
    for (const r of computeCommissionRows(cur).rows) {
      const e = byEq.get(r.equipment_id) ?? { equipment_id: r.equipment_id, name: r.equipment_name ?? "", commission: 0 };
      e.commission += r.commission;
      byEq.set(r.equipment_id, e);
    }
    const byEquipment = [...byEq.values()].map((e) => {
      const name = e.name || db.prepare("SELECT name FROM equipment WHERE id = ?").get(e.equipment_id)?.name || "";
      const logs = db.prepare("SELECT * FROM daily_logs WHERE equipment_id = ? AND role = 'contractor' AND date LIKE ?").all(e.equipment_id, `${cur}%`);
      const daily = logs.reduce((t, l) => t + computeDayValue(l), 0);
      return { ...e, name, daily: round(daily), pct: daily ? round((e.commission / daily) * 100) : null };
    });

    return {
      ...s,
      month: cur,
      owed: round(owedCum),
      cash: cashBalance(),
      thisMonth: { ...mRow, spentDetail: spentIn(cur) },
      thisYear: { extra: sum(yRows, "extra"), commission: sum(yRows, "commission"), taken: sum(yRows, "taken"), spent: sum(yRows, "spent"), net: round(sum(yRows, "taken") - sum(yRows, "spent")) },
      all: { commission: sum(rows, "commission"), taken: sum(rows, "taken") },
      rows: rows.reverse(),
      byEquipment,
      reimbursements: reimb,
      transfers: db.prepare("SELECT * FROM hassan_transfers ORDER BY date DESC, id DESC").all(),
    };
  }

  ipcMain.handle("hassanAccount:get", (_e, { month } = {}) => account(month));
  ipcMain.handle("hassanAccount:setup", (_e, { start, opening, cashOpening }) => {
    if (start) setSetting("hassan_start", start.slice(0, 7));
    if (opening != null) setSetting("hassan_opening", Number(opening) || 0);
    if (cashOpening != null) setSetting("hassan_cash_opening", Number(cashOpening) || 0);
    return setup();
  });
  ipcMain.handle("hassanAccount:transfer", (_e, { date, amount, method, note }) => {
    if (!(Number(amount) > 0)) throw new Error("اكتب المبلغ");
    if (!method || method === "hassan") throw new Error("اختار الخزنة اللي الفلوس طالعة منها");
    return { id: Number(db.prepare("INSERT INTO hassan_transfers (date, amount, method, note) VALUES (?, ?, ?, ?)").run(date || today(), Number(amount), method, note?.trim() || null).lastInsertRowid) };
  });
  ipcMain.handle("hassanAccount:deleteTransfer", (_e, { id }) => {
    db.prepare("DELETE FROM hassan_transfers WHERE id = ?").run(id);
    return { ok: true };
  });
  ipcMain.handle("hassanAccount:cash", () => ({ cash: cashBalance(), owed: account().owed }));

  // --- الإيجارات (شقق) ---
  ipcMain.handle("hassanRentals:list", (_e, { from, to } = {}) =>
    db.prepare("SELECT * FROM hassan_rentals WHERE (? IS NULL OR month >= ?) AND (? IS NULL OR month <= ?) ORDER BY month, unit").all(from ?? null, from ?? null, to ?? null, to ?? null)
  );
  ipcMain.handle("hassanRentals:save", (_e, r) => {
    if (!(r.unit ?? "").trim() || !r.month) throw new Error("اكتب الشقة والشهر");
    const v = (k) => Number(r[k]) || 0;
    const vals = [r.unit.trim(), r.month, r.date || today(), v("rent"), v("electricity"), v("gas"), v("water"), v("other"), r.method || "hassan", r.note?.trim() || null];
    if (r.id) db.prepare("UPDATE hassan_rentals SET unit = ?, month = ?, date = ?, rent = ?, electricity = ?, gas = ?, water = ?, other = ?, method = ?, note = ? WHERE id = ?").run(...vals, r.id);
    else return { id: Number(db.prepare("INSERT INTO hassan_rentals (unit, month, date, rent, electricity, gas, water, other, method, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...vals).lastInsertRowid) };
    return { id: r.id };
  });
  ipcMain.handle("hassanRentals:delete", (_e, { id }) => {
    db.prepare("DELETE FROM hassan_rentals WHERE id = ?").run(id);
    return { ok: true };
  });

  // --- جدول الأقساط: الشهور × كل قسط. كل خانة: ميعاد القسط في الشهر ده (رقمه
  // وقيمته) واتدفع ولا لسه، والإجمالي بيبقى «اتدفع كله» لما كل أقساط الشهر تتدفع ---
  ipcMain.handle("hassanInstallments:table", (_e, { from, to, kind }) => {
    const insts = db
      .prepare(`SELECT * FROM hassan_installments WHERE COALESCE(kind, '') ${kind === "charity" ? "=" : "<>"} 'charity' ORDER BY id`)
      .all();
    const pays = db.prepare("SELECT * FROM hassan_installment_payments").all();
    const ms = monthsBetween(from, to);
    const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
    const rows = ms.map((m) => {
      const cells = {};
      for (const i of insts) {
        const number = monthIndex(m) - monthIndex(i.start_date.slice(0, 7)) + 1;
        const paid = pays.filter((p) => p.installment_id === i.id && p.due_date.slice(0, 7) === m);
        if (paid.length) {
          cells[i.id] = { number: paid[0].number, due: i.amount, paid: true, paidAmount: paid.reduce((t, p) => t + p.amount, 0), paymentId: paid[0].id, paidDate: paid[0].paid_date };
        } else if (number >= 1 && (i.count == null || number <= i.count)) {
          cells[i.id] = { number, due: i.amount, paid: false, paidAmount: 0 };
        }
      }
      const list = Object.values(cells);
      const due = list.reduce((t, c) => t + c.due, 0);
      const paidAmount = list.reduce((t, c) => t + c.paidAmount, 0);
      return { month: m, cells, due, paidAmount, allPaid: list.length > 0 && list.every((c) => c.paid) };
    });
    return { installments: insts.map((i) => ({ id: i.id, title: i.title, amount: i.amount, count: i.count })), rows };
  });
};
