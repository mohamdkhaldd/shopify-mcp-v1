// المخزن والعهد العينية.
// - الشرا: بيتسجل بالكمية وسعر الوحدة، ولو اتكتب الحساب بيطلع من الخزنة.
// - الصرف على معدة: بيتسجل مصروف على المعدة بمتوسط سعر الوحدة، ومبيطلعش
//   من الخزنة تاني (طريقة الدفع «store» — الفلوس اتحسبت وقت الشرا).
// - الصرف كعهدة عينية: الحاجة بتروح مع حد (custody_items) ولما ترجع بترجع المخزن.
module.exports = function register(db, ipcMain) {
  const round = (n) => Math.round(n * 100) / 100;
  const todayISO = () => new Date().toISOString().slice(0, 10);

  function stock() {
    const items = new Map();
    const it = (name) => {
      const k = name.trim();
      if (!items.has(k)) items.set(k, { item: k, bought: 0, cost: 0, out: 0, unit: null, locations: new Set(), last: null });
      return items.get(k);
    };
    for (const p of db.prepare("SELECT * FROM store_purchases ORDER BY date, id").all()) {
      const x = it(p.item);
      x.bought += p.qty;
      x.cost += p.qty * p.unit_price;
      x.unit = p.unit || x.unit;
      if (p.location) x.locations.add(p.location);
      x.last = p.date;
    }
    for (const m of db.prepare("SELECT * FROM store_moves ORDER BY date, id").all()) it(m.item).out += m.qty;
    return [...items.values()]
      .map((x) => ({ item: x.item, unit: x.unit, bought: round(x.bought), out: round(x.out), left: round(x.bought - x.out), avg: x.bought ? round(x.cost / x.bought) : 0, value: x.bought ? round(((x.bought - x.out) * x.cost) / x.bought) : 0, locations: [...x.locations], last: x.last }))
      .sort((a, b) => a.item.localeCompare(b.item, "ar"));
  }

  ipcMain.handle("store:summary", () => ({
    stock: stock(),
    purchases: db.prepare("SELECT * FROM store_purchases ORDER BY date DESC, id DESC").all(),
    moves: db
      .prepare("SELECT m.*, e.name AS equipment_name, c.holder FROM store_moves m LEFT JOIN equipment e ON e.id = m.equipment_id LEFT JOIN custody_items c ON c.id = m.custody_item_id ORDER BY m.date DESC, m.id DESC")
      .all(),
  }));

  ipcMain.handle("store:buy", (_e, p) => {
    if (!(p.item ?? "").trim()) throw new Error("اكتب اسم الحاجة");
    if (!(Number(p.qty) > 0)) throw new Error("اكتب الكمية");
    const info = db
      .prepare("INSERT INTO store_purchases (date, item, qty, unit, unit_price, bought_by, location, supplier, method, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(p.date || todayISO(), p.item.trim(), Number(p.qty), p.unit?.trim() || null, Number(p.unit_price) || 0, p.bought_by?.trim() || null, p.location?.trim() || null, p.supplier?.trim() || null, p.method || null, p.note?.trim() || null);
    return { id: Number(info.lastInsertRowid) };
  });
  ipcMain.handle("store:deletePurchase", (_e, { id }) => {
    db.prepare("DELETE FROM store_purchases WHERE id = ?").run(id);
    return { ok: true };
  });

  ipcMain.handle("store:issue", (_e, p) => {
    const qty = Number(p.qty);
    if (!(qty > 0)) throw new Error("اكتب الكمية");
    const s = stock().find((x) => x.item === (p.item ?? "").trim());
    if (!s || qty > s.left + 0.0001) throw new Error(`فاضل في المخزن ${s ? s.left : 0} بس`);
    const date = p.date || todayISO();
    const tx = db.transaction(() => {
      let expenseId = null;
      let custodyId = null;
      if (p.kind === "equipment") {
        if (!p.equipment_id) throw new Error("اختار المعدة");
        expenseId = db
          .prepare("INSERT INTO monthly_expenses (equipment_id, month, date, category_id, amount, payment_method, note) VALUES (?, ?, ?, ?, ?, 'store', ?)")
          .run(p.equipment_id, date.slice(0, 7), date, p.category_id || null, round(qty * s.avg), `من المخزن: ${s.item} × ${qty}${p.note ? ` — ${p.note}` : ""}`).lastInsertRowid;
      } else if (p.kind === "custody") {
        if (!(p.holder ?? "").trim()) throw new Error("اكتب مع مين");
        custodyId = db
          .prepare("INSERT INTO custody_items (holder, item, qty, date, value, note, from_store) VALUES (?, ?, ?, ?, ?, ?, 1)")
          .run(p.holder.trim(), s.item, qty, date, round(qty * s.avg), p.note?.trim() || null).lastInsertRowid;
      }
      return db
        .prepare("INSERT INTO store_moves (date, item, qty, kind, equipment_id, expense_id, custody_item_id, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(date, s.item, qty, p.kind || "other", p.equipment_id || null, expenseId, custodyId, p.note?.trim() || null).lastInsertRowid;
    });
    return { id: Number(tx()) };
  });
  ipcMain.handle("store:deleteMove", (_e, { id }) => {
    const m = db.prepare("SELECT * FROM store_moves WHERE id = ?").get(id);
    if (!m) return { ok: true };
    db.transaction(() => {
      if (m.expense_id) db.prepare("DELETE FROM monthly_expenses WHERE id = ?").run(m.expense_id);
      if (m.custody_item_id) db.prepare("DELETE FROM custody_items WHERE id = ?").run(m.custody_item_id);
      db.prepare("DELETE FROM store_moves WHERE id = ?").run(id);
    })();
    return { ok: true };
  });

  // --- العهد العينية ---
  ipcMain.handle("custodyItems:list", () => db.prepare("SELECT * FROM custody_items ORDER BY returned_at IS NOT NULL, date DESC, id DESC").all());
  ipcMain.handle("custodyItems:create", (_e, p) => {
    if (!(p.holder ?? "").trim() || !(p.item ?? "").trim()) throw new Error("اكتب مع مين وإيه");
    const id = db
      .prepare("INSERT INTO custody_items (holder, item, qty, date, value, note) VALUES (?, ?, ?, ?, ?, ?)")
      .run(p.holder.trim(), p.item.trim(), Number(p.qty) || 1, p.date || todayISO(), p.value ? Number(p.value) : null, p.note?.trim() || null).lastInsertRowid;
    return { id: Number(id) };
  });
  // رجعت: لو كانت من المخزن بترجع المخزن (حركة الصرف بتتشال)
  ipcMain.handle("custodyItems:return", (_e, { id, date }) => {
    db.transaction(() => {
      db.prepare("UPDATE custody_items SET returned_at = ? WHERE id = ?").run(date || todayISO(), id);
      db.prepare("DELETE FROM store_moves WHERE custody_item_id = ?").run(id);
    })();
    return { ok: true };
  });
  ipcMain.handle("custodyItems:delete", (_e, { id }) => {
    db.transaction(() => {
      db.prepare("DELETE FROM store_moves WHERE custody_item_id = ?").run(id);
      db.prepare("DELETE FROM custody_items WHERE id = ?").run(id);
    })();
    return { ok: true };
  });
};
