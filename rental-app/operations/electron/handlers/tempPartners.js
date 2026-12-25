const { tempPartnerShares, baseCommissionRows } = require("../calc");

// الشراكة المؤقتة: الفلوس اللي دخلت (من الشريك المؤقت)، نصيبه كل شهر من
// كوميشن الإدارة على المعدة (مبلغ في يوم الشغل أو نسبة)، اللي اتدفعله، ورجوع فلوسه.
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

  const stakesOf = (tp) =>
    db
      .prepare("SELECT s.*, e.name AS equipment_name FROM temp_partner_stakes s JOIN equipment e ON e.id = s.equipment_id WHERE s.temp_partner_id = ? ORDER BY s.id")
      .all(tp.id);
  function detail(tp) {
    const end = tp.returned_at || (tp.end_date && tp.end_date < today() ? tp.end_date : today());
    const payments = db.prepare("SELECT * FROM temp_partner_payments WHERE temp_partner_id = ? ORDER BY date, id").all(tp.id);
    const stakes = tp.mode === "stake" ? stakesOf(tp) : [];
    const eqIds = tp.mode === "stake" ? stakes.map((s) => s.equipment_id) : [tp.equipment_id];
    const rows = months(tp.start_date, end).map((m) => {
      let days = 0;
      let base = 0;
      let share = 0;
      const perEquipment = [];
      for (const id of eqIds) {
        const x = tempPartnerShares(db, id, m).find((s) => s.tp.id === tp.id);
        if (!x) continue;
        days = Math.max(days, x.days);
        base += x.base;
        share += x.share;
        if (tp.mode === "stake") {
          const st = stakes.find((q) => q.equipment_id === id);
          perEquipment.push({ equipment_id: id, equipment_name: st?.equipment_name ?? "", pct: st?.pct ?? 0, base: x.base, share: x.share });
        }
      }
      return { month: m, days, base, share, perEquipment, paid: 0, remaining: 0 };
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
    return { ...tp, stakes, equipment_name: tp.mode === "stake" ? stakes.map((s) => s.equipment_name).join(" + ") : tp.equipment_name, rows, payments, shareTotal, paidTotal, owed: Math.max(0, shareTotal - paidTotal), principalOwed: tp.returned_at ? 0 : tp.principal };
  }

  ipcMain.handle("tempPartners:list", () =>
    db
      .prepare("SELECT t.*, e.name AS equipment_name FROM temp_partners t JOIN equipment e ON e.id = t.equipment_id ORDER BY t.returned_at IS NOT NULL, t.start_date DESC, t.id DESC")
      .all()
      .map(detail)
  );
  ipcMain.handle("tempPartners:save", (_e, t) => {
    if (!(t.name ?? "").trim()) throw new Error("اكتب الاسم");
    if (t.mode === "stake") return saveStakes(t);
    if (!t.equipment_id) throw new Error("اختار المعدة");
    if (!t.start_date) throw new Error("اكتب تاريخ البداية");
    const mode = t.mode === "fixed" ? "fixed" : "pct";
    const pct = mode === "pct" ? Number(t.pct) : 0;
    const dayAmount = mode === "fixed" ? Number(t.day_amount) : 0;
    if (mode === "pct") {
      if (!(pct > 0)) throw new Error("اكتب النسبة");
      if (pct > 100) throw new Error("النسبة أكبر من ١٠٠٪ من كوميشن الإدارة");
    } else {
      if (!(dayAmount > 0)) throw new Error("اكتب المبلغ في اليوم");
      // أكبر كوميشن ليوم شغل على المعدة دي — المبلغ مينفعش يعدّيه
      const perDay = new Map();
      for (const r of baseCommissionRows(db, null, Number(t.equipment_id))) if (r.source !== "expense") perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.commission);
      const max = Math.max(0, ...perDay.values());
      if (max > 0 && dayAmount > max + 0.005) throw new Error(`المبلغ أكبر من كوميشن الإدارة على المعدة دي (أكبر يوم ${Math.round(max * 100) / 100})`);
    }
    const vals = [t.name.trim(), t.equipment_id, Number(t.principal) || 0, pct, mode, dayAmount, t.start_date, t.end_date || null, t.method_in || null, t.note?.trim() || null];
    if (t.id) db.prepare("UPDATE temp_partners SET name = ?, equipment_id = ?, principal = ?, pct = ?, mode = ?, day_amount = ?, start_date = ?, end_date = ?, method_in = ?, note = ? WHERE id = ?").run(...vals, t.id);
    else return { id: Number(db.prepare("INSERT INTO temp_partners (name, equipment_id, principal, pct, mode, day_amount, start_date, end_date, method_in, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...vals).lastInsertRowid) };
    return { id: t.id };
  });
  // فلوسه على كذا معدة: لكل معدة (كام دخل فيها، سعر شرائها، سعرها في السوق) ونسبته = فلوسه ÷ سعر السوق
  function saveStakes(t) {
    if (!t.start_date) throw new Error("اكتب تاريخ البداية");
    const stakes = (t.stakes ?? []).filter((s) => s.equipment_id || Number(s.amount) || Number(s.market_price));
    if (!stakes.length) throw new Error("ضيف معدة واحدة على الأقل");
    const seen = new Set();
    const clean = stakes.map((s) => {
      if (!s.equipment_id) throw new Error("اختار المعدة في كل سطر");
      if (seen.has(Number(s.equipment_id))) throw new Error("المعدة اتكررت");
      seen.add(Number(s.equipment_id));
      const amount = Number(s.amount);
      const market = Number(s.market_price);
      if (!(amount > 0)) throw new Error("اكتب الفلوس اللي دخلها على كل معدة");
      if (!(market > 0)) throw new Error("اكتب سعر المعدة في السوق");
      const pct = Math.round((amount / market) * 100 * 100) / 100;
      if (pct > 100) throw new Error("فلوسه أكبر من سعر المعدة في السوق");
      return { equipment_id: Number(s.equipment_id), amount, purchase_price: Number(s.purchase_price) > 0 ? Number(s.purchase_price) : null, market_price: market, pct };
    });
    const principal = clean.reduce((a, s) => a + s.amount, 0);
    const vals = [t.name.trim(), clean[0].equipment_id, principal, 0, "stake", 0, t.start_date, t.end_date || null, t.method_in || null, t.note?.trim() || null];
    const tx = db.transaction(() => {
      let id = t.id;
      if (id) {
        db.prepare("UPDATE temp_partners SET name = ?, equipment_id = ?, principal = ?, pct = ?, mode = ?, day_amount = ?, start_date = ?, end_date = ?, method_in = ?, note = ? WHERE id = ?").run(...vals, id);
        db.prepare("DELETE FROM temp_partner_stakes WHERE temp_partner_id = ?").run(id);
      } else {
        id = Number(db.prepare("INSERT INTO temp_partners (name, equipment_id, principal, pct, mode, day_amount, start_date, end_date, method_in, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...vals).lastInsertRowid);
      }
      for (const s of clean) db.prepare("INSERT INTO temp_partner_stakes (temp_partner_id, equipment_id, amount, purchase_price, market_price, pct) VALUES (?, ?, ?, ?, ?, ?)").run(id, s.equipment_id, s.amount, s.purchase_price, s.market_price, s.pct);
      return id;
    });
    return { id: tx() };
  }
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
