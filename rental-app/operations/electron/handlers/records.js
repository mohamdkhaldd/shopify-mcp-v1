// العقود والتراخيص، وكل تفاصيل المعدة، وجدول الصيانة الدورية.
module.exports = function register(db, ipcMain) {
  const clean = (v) => String(v ?? "").trim();

  // ===== العقود =====
  ipcMain.handle("contracts:list", () =>
    db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM contract_pages p WHERE p.contract_id = c.id) AS pages,
                (SELECT image FROM contract_pages p WHERE p.contract_id = c.id ORDER BY p.id LIMIT 1) AS cover
         FROM contracts c ORDER BY c.end_date IS NULL, c.end_date, c.id DESC`
      )
      .all()
  );
  ipcMain.handle("contracts:pages", (_e, { id }) => db.prepare("SELECT id, image FROM contract_pages WHERE contract_id = ? ORDER BY id").all(id));
  ipcMain.handle("contracts:save", (_e, c) => {
    const title = clean(c.title);
    if (!title) throw new Error("اكتب اسم المستند");
    const row = [title, clean(c.kind) || null, c.end_date || null, clean(c.note) || null];
    const tx = db.transaction(() => {
      let id = c.id;
      if (id) db.prepare("UPDATE contracts SET title = ?, kind = ?, end_date = ?, note = ? WHERE id = ?").run(...row, id);
      else id = Number(db.prepare("INSERT INTO contracts (title, kind, end_date, note, created_at) VALUES (?, ?, ?, ?, ?)").run(...row, new Date().toISOString().slice(0, 10)).lastInsertRowid);
      for (const image of c.images ?? []) db.prepare("INSERT INTO contract_pages (contract_id, image) VALUES (?, ?)").run(id, image);
      return id;
    });
    return { id: tx() };
  });
  ipcMain.handle("contracts:deletePage", (_e, { id }) => {
    db.prepare("DELETE FROM contract_pages WHERE id = ?").run(id);
    return { ok: true };
  });
  ipcMain.handle("contracts:delete", (_e, { id }) => {
    db.prepare("DELETE FROM contract_pages WHERE contract_id = ?").run(id);
    db.prepare("DELETE FROM contracts WHERE id = ?").run(id);
    return { ok: true };
  });

  // ===== كل تفاصيل المعدة: اسم الخانة وقيمتها، المستخدم بيكتب الاتنين =====
  ipcMain.handle("equipmentDetails:list", (_e, { equipment_id }) => ({
    rows: db.prepare("SELECT id, label, value FROM equipment_details WHERE equipment_id = ? ORDER BY sort, id").all(equipment_id),
    labels: db.prepare("SELECT DISTINCT label FROM equipment_details ORDER BY label").all().map((r) => r.label),
  }));
  ipcMain.handle("equipmentDetails:save", (_e, { equipment_id, rows }) => {
    const tx = db.transaction(() => {
      const keep = [];
      (rows ?? [])
        .filter((r) => clean(r.label))
        .forEach((r, i) => {
          if (r.id) {
            db.prepare("UPDATE equipment_details SET label = ?, value = ?, sort = ? WHERE id = ? AND equipment_id = ?").run(clean(r.label), clean(r.value), i, r.id, equipment_id);
            keep.push(r.id);
          } else
            keep.push(Number(db.prepare("INSERT INTO equipment_details (equipment_id, label, value, sort) VALUES (?, ?, ?, ?)").run(equipment_id, clean(r.label), clean(r.value), i).lastInsertRowid));
        });
      for (const old of db.prepare("SELECT id FROM equipment_details WHERE equipment_id = ?").all(equipment_id))
        if (!keep.includes(old.id)) db.prepare("DELETE FROM equipment_details WHERE id = ?").run(old.id);
    });
    tx();
    return { ok: true };
  });

  // ===== الصيانة الدورية =====
  const index = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
  const monthKey = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

  // لكل صيانة على المعدة: آخر مرة اتعملت، وبقالها كام شهر لحد الشهر المختار.
  // صيانة عمرها ما اتسجلت على المعدة مش بتتعد (مش لازم كل المعدات تعملها).
  function maintenanceRows(equipmentId, month, months) {
    const records = db.prepare("SELECT * FROM maintenance_records WHERE equipment_id = ? AND month <= ? ORDER BY month").all(equipmentId, month);
    return db
      .prepare("SELECT * FROM maintenance_items ORDER BY sort, id")
      .all()
      .map((item) => {
        const mine = records.filter((r) => r.item_id === item.id);
        const last = mine.filter((r) => r.done).at(-1)?.month ?? null;
        const since = last ? index(month) - index(last) : mine.length ? index(month) - index(mine[0].month) + 1 : null;
        return {
          item_id: item.id,
          name: item.name,
          last,
          since,
          cells: Object.fromEntries(months.map((m) => [m, mine.find((r) => r.month === m) ?? null])),
        };
      });
  }

  ipcMain.handle("maintenance:table", (_e, { equipment_id, month }) => {
    const months = Array.from({ length: 6 }, (_x, i) => monthKey(index(month) - 5 + i));
    // الملخص: كل معدة وإيه اللي بقاله شهرين أو أكتر متغيرش
    const due = db
      .prepare("SELECT id, name FROM equipment ORDER BY COALESCE(sort_order, 999999), name")
      .all()
      .map((e) => ({ id: e.id, name: e.name, items: maintenanceRows(e.id, month, []).filter((r) => r.since >= 2).map((r) => ({ name: r.name, since: r.since, last: r.last })) }))
      .filter((e) => e.items.length);
    return { months, rows: equipment_id ? maintenanceRows(equipment_id, month, months) : [], due };
  });
  ipcMain.handle("maintenance:addItem", (_e, { name }) => {
    const n = clean(name);
    if (!n) throw new Error("اكتب اسم الصيانة");
    if (db.prepare("SELECT 1 FROM maintenance_items WHERE name = ?").get(n)) throw new Error("الصيانة دي موجودة");
    db.prepare("INSERT INTO maintenance_items (name, sort) VALUES (?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM maintenance_items))").run(n);
    return { ok: true };
  });
  ipcMain.handle("maintenance:deleteItem", (_e, { id }) => {
    db.prepare("DELETE FROM maintenance_records WHERE item_id = ?").run(id);
    db.prepare("DELETE FROM maintenance_items WHERE id = ?").run(id);
    return { ok: true };
  });
  // done: true = اتعملت، false = متعملتش، null = امسح الخانة
  ipcMain.handle("maintenance:set", (_e, { equipment_id, item_id, month, done, note }) => {
    if (done == null) db.prepare("DELETE FROM maintenance_records WHERE equipment_id = ? AND item_id = ? AND month = ?").run(equipment_id, item_id, month);
    else
      db.prepare(
        `INSERT INTO maintenance_records (equipment_id, item_id, month, done, note) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(equipment_id, item_id, month) DO UPDATE SET done = excluded.done, note = excluded.note`
      ).run(equipment_id, item_id, month, done ? 1 : 0, clean(note) || null);
    return { ok: true };
  });
};
