const { wrapIpc, setFeeDb } = require("./fees");
const ipcMain = wrapIpc(require("electron").ipcMain);
const { registerExtraHandlers } = require("./extras");
const makeShared = require("./shared");
const { pushToCloud } = require("./sync");

// كل قنوات برنامج التشغيل: كل قسم في ملف لوحده جوه handlers/،
// والحسابات المشتركة في calc.js و shared.js.
const SECTIONS = [
  require("./handlers/partners"),
  require("./handlers/order"),
  require("./handlers/tables"),
  require("./handlers/store"),
  require("./handlers/tempPartners"),
  require("./handlers/hassanAccount"),
  require("./handlers/employees"),
  require("./handlers/contractors"),
  require("./handlers/expenseCategories"),
  require("./handlers/equipment"),
  require("./handlers/dailyLogs"),
  require("./handlers/monthlyExpenses"),
  require("./handlers/equipmentProfit"),
  require("./handlers/payrollExtras"),
  require("./handlers/payroll"),
  require("./handlers/hassanCommission"),
  require("./handlers/hassanTreasury"),
  require("./handlers/hassanWorkers"),
  require("./handlers/hassanLedger"),
  require("./handlers/contractorPayments"),
  require("./handlers/partnerPayments"),
  require("./handlers/treasury"),
  require("./handlers/payables"),
  require("./handlers/suppliers"),
  require("./handlers/reports"),
  require("./handlers/dashboard"),
  require("./handlers/cashLedger"),
  require("./handlers/system"),
  require("./handlers/dues"),
  require("./handlers/tax"),
  require("./handlers/certificates"),
  require("./handlers/gold"),
  require("./handlers/records"),
];

function registerIpcHandlers(db) {
  // الحسابات المحفوظة بتتمسح مع أي كتابة في قاعدة البيانات (من الشاشة أو من المزامنة)
  const { clearCalcCache } = require("./calc");
  const rawPrepare = db.prepare.bind(db);
  const stmts = new Map();
  db.prepare = (sql) => {
    let s = stmts.get(sql);
    if (!s) {
      const st = rawPrepare(sql);
      s = {
        run: (...a) => {
          clearCalcCache();
          return st.run(...a);
        },
        get: (...a) => st.get(...a),
        all: (...a) => st.all(...a),
      };
      stmts.set(sql, s);
    }
    return s;
  };
  const rawExec = db.exec.bind(db);
  db.exec = (sql) => {
    clearCalcCache();
    return rawExec(sql);
  };
  // وكل طلب جديد من الشاشة بيبدأ من غير حسابات قديمة
  const ipc = {
    handle: (channel, fn) =>
      ipcMain.handle(channel, (...a) => {
        clearCalcCache();
        return fn(...a);
      }),
  };
  setFeeDb(db);
  // pushToCloud: المزامنة بتتبعت من هنا (على التابلت ملف sync بيتبدل بنسخة المتصفح)
  const shared = { ...makeShared(db), pushToCloud };
  for (const register of SECTIONS) register(db, ipc, shared);
  registerExtraHandlers(db, { payrollSummary: shared.payrollSummary, partnersSummary: shared.partnersSummary }, ipc);
}

module.exports = { registerIpcHandlers };
