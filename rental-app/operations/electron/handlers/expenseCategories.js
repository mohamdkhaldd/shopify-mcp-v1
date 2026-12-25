// بنود المصروفات
module.exports = function register(db, ipcMain, shared) {
  const { pushToCloud } = shared;

  // --- Expense categories ---
  const { FIXED_KEYS, guessGroup, listGroups } = require("../expenseGroups");
  const hasGroup = (key) => listGroups(db).some((g) => g.key === key);
  const grpOf = (grp, name) => (hasGroup(grp) ? grp : hasGroup(guessGroup(name)) ? guessGroup(name) : "petty");

  // --- الأنواع الكبيرة: الاسم واللون بإيدك ---
  ipcMain.handle("expenseGroups:save", (_e, { key, label, color }) => {
    const name = String(label ?? "").trim();
    if (!name) throw new Error("اكتب اسم النوع");
    const c = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : "#64748b";
    if (listGroups(db).some((g) => g.label === name && g.key !== key)) throw new Error("فيه نوع بنفس الاسم");
    if (key) {
      db.prepare("UPDATE expense_groups SET label = ?, color = ? WHERE key = ?").run(name, c, key);
      return { key };
    }
    const newKey = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const sort = db.prepare("SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM expense_groups").get().s;
    db.prepare("INSERT INTO expense_groups (key, label, color, sort) VALUES (?, ?, ?, ?)").run(newKey, name, c, sort);
    return { key: newKey };
  });
  ipcMain.handle("expenseGroups:delete", (_e, { key }) => {
    if (FIXED_KEYS.includes(key)) throw new Error("النوع ده البرنامج محتاجه — تقدر تغيّر اسمه ولونه بس");
    const used = db.prepare("SELECT COUNT(*) AS n FROM expense_categories WHERE grp = ?").get(key).n;
    if (used) throw new Error(`تحته ${used} بند — انقلهم أو امسحهم الأول`);
    db.prepare("DELETE FROM expense_groups WHERE key = ?").run(key);
    return { ok: true };
  });
  ipcMain.handle("expenseCategories:list", () =>
    db.prepare("SELECT * FROM expense_categories ORDER BY name").all()
  );
  ipcMain.handle("expenseCategories:groups", () => listGroups(db));
  // بتكتب اسم البند بنفسك: لو موجود تحت النوع ده بنستخدمه، لو مش موجود بنعمله
  ipcMain.handle("expenseCategories:ensure", (_e, { grp, name }) => {
    const n = String(name ?? "").trim();
    if (!n) throw new Error("اكتب البند");
    const g = grpOf(grp, n);
    const found = db.prepare("SELECT * FROM expense_categories WHERE name = ? AND COALESCE(grp, 'petty') = ?").get(n, g) ?? db.prepare("SELECT * FROM expense_categories WHERE name = ?").get(n);
    if (found) return found.id;
    const id = db.prepare("INSERT INTO expense_categories (name, counts_as_commission, own_fund, grp) VALUES (?, 0, 0, ?)").run(n, g).lastInsertRowid;
    pushToCloud("expense_categories", id, { name: n, counts_as_commission: false, own_fund: false, grp: g });
    return Number(id);
  });
  ipcMain.handle("expenseCategories:setGroup", (_e, { id, grp }) => {
    if (!hasGroup(grp)) throw new Error("مش فاهم النوع");
    db.prepare("UPDATE expense_categories SET grp = ? WHERE id = ?").run(grp, id);
    return { ok: true };
  });
  // own_fund: "خزنة لوحدها" (المكنيكي، السكن) — مبيتحسبش في الكوميشن.
  ipcMain.handle("expenseCategories:create", (_e, { name, counts_as_commission, own_fund, grp }) => {
    const fund = own_fund ? 1 : 0;
    const commission = counts_as_commission && !fund ? 1 : 0;
    const g = grpOf(grp, name);
    const info = db
      .prepare("INSERT INTO expense_categories (name, counts_as_commission, own_fund, grp) VALUES (?, ?, ?, ?)")
      .run(name.trim(), commission, fund, g);
    const created = { id: info.lastInsertRowid, name: name.trim(), counts_as_commission: !!commission, own_fund: !!fund, grp: g };
    pushToCloud("expense_categories", created.id, created);
    return created;
  });
  // بيسمح تحدد نوع مصروف زي "مكنيكي" أو "سكن" إن قيمته على كل معدة تتحسب
  // تلقائيًا ضمن كوميشن حسن — مفيش داعي تسجلها مرتين.
  ipcMain.handle("expenseCategories:update", (_e, { id, name, counts_as_commission, own_fund }) => {
    const existing = db.prepare("SELECT * FROM expense_categories WHERE id = ?").get(id);
    const trimmedName = name.trim();
    const fund = own_fund ? 1 : 0;
    db.prepare("UPDATE expense_categories SET name = ?, counts_as_commission = ?, own_fund = ? WHERE id = ?").run(
      trimmedName,
      counts_as_commission && !fund ? 1 : 0,
      fund,
      id
    );
    pushToCloud("expense_categories", id, { name: trimmedName, counts_as_commission: !!counts_as_commission, old_name: existing?.name });
    return db.prepare("SELECT * FROM expense_categories WHERE id = ?").get(id);
  });
  ipcMain.handle("expenseCategories:delete", (_e, { id }) => {
    const used = db.prepare("SELECT COUNT(*) AS n FROM monthly_expenses WHERE category_id = ?").get(id).n;
    if (used > 0) throw new Error(`النوع ده مستخدم في ${used} مصروف — غيّر نوعهم الأول وبعدين امسحه`);
    db.prepare("DELETE FROM expense_categories WHERE id = ?").run(id);
    return { ok: true };
  });
};
