// بنود المصروفات
module.exports = function register(db, ipcMain, shared) {
  const { pushToCloud } = shared;

  // --- Expense categories ---
  const { GROUP_KEYS, guessGroup, EXPENSE_GROUPS } = require("../expenseGroups");
  const grpOf = (grp, name) => (GROUP_KEYS.includes(grp) ? grp : guessGroup(name));
  ipcMain.handle("expenseCategories:list", () =>
    db.prepare("SELECT * FROM expense_categories ORDER BY name").all()
  );
  ipcMain.handle("expenseCategories:groups", () => EXPENSE_GROUPS);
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
    if (!GROUP_KEYS.includes(grp)) throw new Error("مش فاهم النوع");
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
