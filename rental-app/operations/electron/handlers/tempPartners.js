const { tempPartnerShares, baseCommissionRows } = require("../calc");

// الشراكة المؤقتة: الفلوس اللي دخلت (من الشريك المؤقت)، نصيبه كل شهر من
// كوميشن حسن على المعدة (مبلغ في يوم الشغل أو نسبة)، اللي اتدفعله، ورجوع فلوسه.
module.exports = function register(db, ipcMain) {
  const months = (from, to) => {
    const out = [];
    let [y, m] = from.slice(0, 7).split("-").map(Number);
    const [ty, tm] = to.slice(0, 7).split("-").map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      out.push(`${y}-${String(m).padStart(2, "0")}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
    return out;
  };
  const today = () => new Date().toISOString().slice(0, 10);

  function detail(tp) {
    const end = tp.returned_at || (tp.end_date && tp.end_date < today() ? tp.end_date : today());
    const payments = db.prepare("SELECT * FROM temp_partner_payments WHERE temp_partner_id = ? ORDER BY date, id").all(tp.id);
    const rows = months(tp.start_date, end).map((m) => {
      const x = tempPartnerShares(db, tp.equipment_id, m).find((s) => s.tp.id === tp.id) ?? { days: 0, base: 0, share: 0 };
      return { month: m, days: x.days, base: x.base, share: x.share, paid: 0, remaining: 0 };
    });
    // الدفعات: اللي «عن شهر» بتروح له، والباقي بيسدد الأقدم
    let free = 0;
    for (const p of payments) {
      const r = p.for_month && rows.find((x) => x.month === p.for_month);
      if (r) {
        const t = Math.min(p.amount, Math.max(0, r.share - r.paid));
        r.paid += t;
        free += p.amount - t;
      } else free += p.amount;
    }
    for (const r of rows) {
      const t = Math.min(free, Math.max(0, r.share - r.paid));
      r.paid += t;
      free -= t;
      r.remaining = Math.max(0, r.share - r.paid);
    }
    const shareTotal = rows.reduce((s, r) => s + r.share, 0);
    const paidTotal = payments.reduce((s, p) => s + p.amount, 0);
    return { ...tp, rows, payments, shareTotal, paidTotal, owed: Math.max(0, shareTotal - paidTotal), principalOwed: tp.returned_at ? 0 : tp.principal };
  }

  ipcMain.handle("tempPartners:list", () =>
    db
      .prepare("SELECT t.*, e.name AS equipment_name FROM temp_partners t JOIN equipment e ON e.id = t.equipment_id ORDER BY t.returned_at IS NOT NULL, t.start_date DESC, t.id DESC")
      .all()
      .map(detail)
  );
  ipcMain.handle("tempPartners:save", (_e, t) => {
    if (!(t.name ?? "").trim()) throw new Error("اكتب الاسم");
    if (!t.equipment_id) throw new Error("اختار المعدة");
    if (!t.start_date) throw new Error("اكتب تاريخ البداية");
    const mode = t.mode === "fixed" ? "fixed" : "pct";
    const pct = mode === "pct" ? Number(t.pct) : 0;
    const dayAmount = mode === "fixed" ? Number(t.day_amount) : 0;
    if (mode === "pct") {
      if (!(pct > 0)) throw new Error("اكتب النسبة");
      if (pct > 100) throw new Error("النسبة أكبر من ١٠٠٪ من كوميشن حسن");
    } else {
      if (!(dayAmount > 0)) throw new Error("اكتب المبلغ في اليوم");
      // أكبر كوميشن ليوم شغل على المعدة دي — المبلغ مينفعش يعدّيه
      const perDay = new Map();
      for (const r of baseCommissionRows(db, null, Number(t.equipment_id))) if (r.source !== "expense") perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.commission);
      const max = Math.max(0, ...perDay.values());
      if (max > 0 && dayAmount > max + 0.005) throw new Error(`المبلغ أكبر من كوميشن حسن على المعدة دي (أكبر يوم ${Math.round(max * 100) / 100})`);
    }
    const vals = [t.name.trim(), t.equipment_id, Number(t.principal) || 0, pct, mode, dayAmount, t.start_date, t.end_date || null, t.method_in || null, t.note?.trim() || null];
    if (t.id) db.prepare("UPDATE temp_partners SET name = ?, equipment_id = ?, principal = ?, pct = ?, mode = ?, day_amount = ?, start_date = ?, end_date = ?, method_in = ?, note = ? WHERE id = ?").run(...vals, t.id);
    else return { id: Number(db.prepare("INSERT INTO temp_partners (name, equipment_id, principal, pct, mode, day_amount, start_date, end_date, method_in, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...vals).lastInsertRowid) };
    return { id: t.id };
  });
  ipcMain.handle("tempPartners:delete", (_e, { id }) => {
    db.prepare("DELETE FROM temp_partners WHERE id = ?").run(id);
    return { ok: true };
  });
  ipcMain.handle("tempPartners:pay", (_e, { id, date, amount, method, for_month, note }) => {
    if (!(Number(amount) > 0)) throw new Error("اكتب المبلغ");
    return { id: Number(db.prepare("INSERT INTO temp_partner_payments (temp_partner_id, date, amount, method, for_month, note) VALUES (?, ?, ?, ?, ?, ?)").run(id, date || today(), Number(amount), method || "cash", for_month || null, note?.trim() || null).lastInsertRowid) };
  });
  ipcMain.handle("tempPartners:deletePayment", (_e, { id }) => {
    db.prepare("DELETE FROM temp_partner_payments WHERE id = ?").run(id);
    return { ok: true };
  });
  // رجّعت له فلوسه: الشراكة بتقف من اليوم ده، والفلوس بتطلع من الخزنة
  ipcMain.handle("tempPartners:returnPrincipal", (_e, { id, date, method }) => {
    db.prepare("UPDATE temp_partners SET returned_at = ?, return_method = ? WHERE id = ?").run(date || today(), method || "cash", id);
    return { ok: true };
  });
  ipcMain.handle("tempPartners:undoReturn", (_e, { id }) => {
    db.prepare("UPDATE temp_partners SET returned_at = NULL, return_method = NULL WHERE id = ?").run(id);
    return { ok: true };
  });
};
