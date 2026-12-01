// الترتيب اللي انت بتختاره بإيدك (بتشد الاسم من الـ ☰ وتحطه مكانه).
const TABLES = { employees: 1, contractors: 1, partners: 1, equipment: 1 };

module.exports = function register(db, ipcMain) {
  ipcMain.handle("order:save", (_e, { table, ids }) => {
    if (!TABLES[table]) throw new Error("مينفعش");
    const st = db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`);
    db.transaction(() => (ids ?? []).forEach((id, i) => st.run(i + 1, id)))();
    return { ok: true };
  });
};
