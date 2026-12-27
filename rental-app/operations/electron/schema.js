
// Full schema per the documented data model (doc section 13). Phase 2 wires
// up CRUD for the "settings" entities (equipment, partners, employees,
// contractors, expense categories); the remaining tables exist now so later
// phases don't need migrations.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  opening_balance REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS equipment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  purchase_price REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS equipment_partner_shares (
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  percentage REAL NOT NULL,
  PRIMARY KEY (equipment_id, partner_id)
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  wage_type TEXT NOT NULL CHECK (wage_type IN ('daily', 'monthly')),
  rate REAL NOT NULL,
  fixed_salary INTEGER NOT NULL DEFAULT 0
);

-- بيسجل تاريخ الأجر/نوعه لكل موظف بدل ما يبقى رقم واحد بس — أي شهر بيتحسب
-- بياخد السطر الساري وقتها (effective_month <= الشهر، أحدث واحد)، فتعديل
-- المرتب دلوقتي مبيغيرش حساب الشهور اللي فاتت خالص.
CREATE TABLE IF NOT EXISTS employee_rate_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  effective_month TEXT NOT NULL,
  wage_type TEXT NOT NULL CHECK (wage_type IN ('daily', 'monthly')),
  rate REAL NOT NULL,
  fixed_salary INTEGER NOT NULL DEFAULT 0,
  UNIQUE (employee_id, effective_month)
);

CREATE TABLE IF NOT EXISTS employee_advances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  note TEXT
);

CREATE TABLE IF NOT EXISTS employee_bonuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  note TEXT
);

-- خصم من صافي المرتب المستحق (زي غرامة تأخير أو تلفية) — مفيش فلوس بتتحرك
-- فعليًا زي السلفة، فمالوش أثر في الصادر ولا الخزنة، وبس بيقلل الباقي.
CREATE TABLE IF NOT EXISTS employee_deductions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL
);

-- بدل فوق المرتب (مواصلات، سكن…): بيزود الباقي للسواق، ومفيش فلوس بتتحرك
-- غير لما المرتب يتدفع.
CREATE TABLE IF NOT EXISTS employee_allowances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contractors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  opening_balance REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS contractor_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contractor_id INTEGER NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT,
  note TEXT,
  for_month TEXT
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  counts_as_commission INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS daily_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('driver', 'contractor', 'market')),
  person_name TEXT NOT NULL,
  actual_hours REAL,
  base_hours REAL,
  day_rate REAL,
  is_paid_leave INTEGER NOT NULL DEFAULT 0,
  is_day_off INTEGER NOT NULL DEFAULT 0,
  fixed_value REAL,
  hassan_commission REAL,
  note TEXT,
  shift_label TEXT NOT NULL DEFAULT '',
  site_name TEXT,
  overtime_rate REAL,
  UNIQUE (equipment_id, date, role, shift_label)
);

-- شيفتات إضافية مسمّاة لمعدة اشتغلت بأكتر من وردية في نفس اليوم (زي "وردية
-- 2") — الشيفت الأساسي (shift_label = '') مالوش سطر هنا خالص، السطر هنا بس
-- عشان اسم الشيفت الجديد يفضل موجود في التابات حتى لو لسه معملتلوش أي يوم.
CREATE TABLE IF NOT EXISTS equipment_shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  created_at TEXT,
  UNIQUE (equipment_id, label)
);

CREATE TABLE IF NOT EXISTS hassan_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('loan', 'repayment', 'due', 'collection')),
  amount REAL NOT NULL,
  party_name TEXT,
  description TEXT,
  note TEXT
);

-- فلوس حسن دفعها من خزنته الشخصية (اللي بتتغذى من الكوميشن) — زي قسط أو
-- إيجار. مالوش أي علاقة بخزنة الشركة (treasury_accounts).
CREATE TABLE IF NOT EXISTS hassan_treasury_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  description TEXT NOT NULL
);

-- جزاءات بتتخصم من كوميشن حسن (وبالتالي من رصيد خزنته).
CREATE TABLE IF NOT EXISTS hassan_penalties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT
);

-- عمال حسن اللي بيقبضوا من كوميشنه — مرتب شهري ثابت، وبيظهروا في شيت
-- المرتبات من أول شهر اتضافوا فيه. active = 0 معناها اتشال من القائمة بس
-- تاريخه القديم بيفضل.
CREATE TABLE IF NOT EXISTS hassan_workers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  job TEXT,
  monthly_salary REAL NOT NULL DEFAULT 0,
  start_month TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

-- حركات مرتبات عمال حسن: دفعة مرتب / سلفة (فلوس طالعة من خزنة حسن — ليها
-- سطر مربوط في hassan_treasury_expenses)، أو حافز / خصم (بيغيّروا المستحق
-- بس من غير فلوس طالعة).
CREATE TABLE IF NOT EXISTS hassan_worker_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id INTEGER NOT NULL REFERENCES hassan_workers(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('payment', 'advance', 'bonus', 'deduction')),
  amount REAL NOT NULL,
  note TEXT,
  treasury_expense_id INTEGER
);

CREATE TABLE IF NOT EXISTS partner_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS monthly_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  date TEXT,
  category_id INTEGER REFERENCES expense_categories(id),
  amount REAL NOT NULL,
  payment_method TEXT,
  note TEXT,
  receipt_image TEXT
);

CREATE TABLE IF NOT EXISTS treasury_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  current_balance REAL NOT NULL DEFAULT 0
);

-- إعدادات الشركة اللي بتتزامن على كل أجهزتها (مثلًا اسم صاحب الكوميشن).
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  value TEXT
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS supplier_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  description TEXT,
  amount REAL NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT,
  note TEXT
);

-- فلوس علينا لجهات/ناس تانية (غير الموردين والشركاء): قرض، محامي، إيجار
-- متأخر... كل جهة ليها رصيد افتتاحي + حركات: دين جديد علينا (مبيلمسش
-- الخزنة) أو سداد (طالع من حساب في الخزنة).
CREATE TABLE IF NOT EXISTS creditors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  opening_balance REAL NOT NULL DEFAULT 0,
  note TEXT
);

CREATE TABLE IF NOT EXISTS creditor_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creditor_id INTEGER NOT NULL REFERENCES creditors(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('debt', 'payment')),
  amount REAL NOT NULL,
  method TEXT,
  note TEXT
);

-- العهد: مبلغ بيتسلم لشخص (طالع من حساب في الخزنة)، وهو بيصرف منه — المصروف
-- بيتخصم من العهدة مش من الخزنة. لو المصروف على معدة بيتسجل كمان في مصروفات
-- المعدة (طريقة الدفع "عهدة") ومربوط بسطر العهدة.
-- خزن لوحدها (المكنيكي، السكن...): نوع مصروف متعلّم "خزنة لوحدها" — كل
-- مصروف منه على أي معدة بيدخل خزنته هو (مش كوميشن صاحب الكوميشن)، واللي
-- بيتصرف منها بيتسجل هنا.
CREATE TABLE IF NOT EXISTS fund_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  description TEXT
);

-- أقساط صاحب الكوميشن (قسط عربية، جمعية...): قيمة القسط وعدده وأول ميعاد،
-- وكل قسط بيتدفع بيتسجل صرف من كوميشنه (طالع من خزنة الشركة).
CREATE TABLE IF NOT EXISTS hassan_installments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  amount REAL NOT NULL,
  count INTEGER,
  start_date TEXT NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS hassan_installment_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installment_id INTEGER NOT NULL REFERENCES hassan_installments(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  paid_date TEXT NOT NULL,
  amount REAL NOT NULL,
  treasury_expense_id INTEGER REFERENCES hassan_treasury_expenses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custodies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  holder TEXT NOT NULL,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  warn_amount REAL NOT NULL DEFAULT 0,
  note TEXT,
  closed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS custody_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  custody_id INTEGER NOT NULL REFERENCES custodies(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'topup', 'return')),
  amount REAL NOT NULL,
  description TEXT,
  method TEXT,
  expense_id INTEGER REFERENCES monthly_expenses(id) ON DELETE CASCADE,
  target TEXT,
  supplier_payment_id INTEGER REFERENCES supplier_payments(id) ON DELETE CASCADE,
  car_fuel_id INTEGER REFERENCES car_fuel(id) ON DELETE CASCADE,
  advance_id INTEGER REFERENCES employee_advances(id) ON DELETE CASCADE,
  salary_payment_id INTEGER REFERENCES salary_payments(id) ON DELETE CASCADE
);

-- صور السركي الورقي اللي بيتاخد من الشركة — لكل معدة وشهر (ممكن أكتر من ورقة).
CREATE TABLE IF NOT EXISTS equipment_paper_sheets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  image TEXT NOT NULL,
  note TEXT
);

-- العربية الملاكي: كل مرة بنزين/زيت/صيانة. المشاوير بتتسجل مصروف "عربية
-- ملاكي" على المعدة (من فلوس العربية — مش من الخزنة)، والباقي خاص من كوميشن حسن.
CREATE TABLE IF NOT EXISTS car_fuel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  note TEXT
);

-- مواعيد الاستحقاقات والالتزامات (مرتبات قبل يوم كذا، دفع للشركاء...).
CREATE TABLE IF NOT EXISTS obligations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  amount REAL,
  due_date TEXT NOT NULL,
  repeat_monthly INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  note TEXT
);

-- حضور وغياب عمال حسن (تسجيل بس — مبيخصمش من المرتب).
CREATE TABLE IF NOT EXISTS hassan_worker_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id INTEGER NOT NULL REFERENCES hassan_workers(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'leave_paid', 'leave_unpaid')),
  UNIQUE (worker_id, date)
);

CREATE TABLE IF NOT EXISTS waste_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_method TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS salary_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  note TEXT
);
`;

// Real starting data pulled from the company's existing Excel system, so the
// app opens already reflecting how the business actually operates instead
// of an empty shell. Everything here remains editable from the Settings page.
// Only the reference/master lists are seeded — daily logs, expenses,
// advances and every other transactional table always start empty.
const SEED_PARTNERS = ["الحج رمضان", "أبو طارق", "أبو أدهم", "مصطفى علي", "د. حازم", "محمد رمضان"];

const SEED_EQUIPMENT = [
  { name: "مان لفت 42", shares: [["الحج رمضان", 12.5], ["أبو طارق", 29.17], ["أبو أدهم", 58.33]] },
  { name: "مان لفت 28 أزرق", shares: [["أبو أدهم", 50], ["الحج رمضان", 25], ["أبو طارق", 25]] },
  { name: "مان لفت 28 أصفر", shares: [["الحج رمضان", 25], ["مصطفى علي", 75]] },
  { name: "بوكيت أزرق", shares: [["الحج رمضان", 33.33], ["أبو طارق", 33.33], ["أبو أدهم", 33.34]] },
  { name: "بوكيت أوتوماتيك", shares: [["مصطفى علي", 50], ["الحج رمضان", 50]] },
  { name: "بوكيت ميتسوبيشي", shares: [["الحج رمضان", 50], ["مصطفى علي", 50]] },
  { name: "بوكيت أخضر", shares: [["الحج رمضان", 50], ["أبو طارق", 50]] },
  { name: "بوكيت كامل", shares: [["د. حازم", 100]] },
  { name: "ونش 5 طن دبوسة", shares: [["الحج رمضان", 33.33], ["محمد رمضان", 33.33], ["أبو طارق", 33.34]] },
  { name: "ونش 3 وصلة", shares: [["الحج رمضان", 33.33], ["أبو طارق", 33.33], ["أبو أدهم", 33.34]] },
];

// العمود الرابع (fixed_salary) بيبقى true بس لموظف شهري مرتبه ثابت مهما
// حصل (زي المكنيكي) — مش مرتبط بحضوره في السركي زي السواقين الشهريين.
const SEED_EMPLOYEES = [
  ["سيد حسين", "daily", 600, false],
  ["أشرف", "daily", 550, false],
  ["فتحي", "daily", 500, false],
  ["محمد الصياد", "daily", 500, false],
  ["أسامة علي", "daily", 475, false],
  ["أبو نسمة", "daily", 400, false],
  ["محمود", "daily", 400, false],
  ["خالد", "daily", 375, false],
  ["بدري", "daily", 375, false],
  ["فكري", "daily", 375, false],
  ["عبدالله", "daily", 500, false],
  ["التربو", "monthly", 12000, true],
];

const SEED_CONTRACTORS = ["محمد حماد", "حسام مرزوق", "مصطفى عثمان", "عثمان معتمد", "محمود عبد الكريم", "سوق"];

const SEED_EXPENSE_CATEGORIES = [
  "زيت", "صيانة", "مكنيكي", "راتب سائق", "سكن", "سولار", "كارتة", "مواصلات", "قطع غيار", "شهادة معايرة", "زيت هيدروليك",
];

function seedIfEmpty(db) {
  const equipmentCount = db.prepare("SELECT COUNT(*) AS c FROM equipment").get().c;
  if (equipmentCount > 0) return;

  const insertPartner = db.prepare("INSERT INTO partners (name) VALUES (?)");
  const insertEquipment = db.prepare("INSERT INTO equipment (name) VALUES (?)");
  const insertShare = db.prepare(
    "INSERT INTO equipment_partner_shares (equipment_id, partner_id, percentage) VALUES (?, ?, ?)"
  );
  const insertEmployee = db.prepare(
    "INSERT INTO employees (name, wage_type, rate, fixed_salary) VALUES (?, ?, ?, ?)"
  );
  const insertContractor = db.prepare("INSERT INTO contractors (name) VALUES (?)");
  const insertCategory = db.prepare("INSERT INTO expense_categories (name) VALUES (?)");

  const seed = db.transaction(() => {
    const partnerIds = {};
    for (const name of SEED_PARTNERS) {
      partnerIds[name] = insertPartner.run(name).lastInsertRowid;
    }

    for (const equipment of SEED_EQUIPMENT) {
      const equipmentId = insertEquipment.run(equipment.name).lastInsertRowid;
      for (const [partnerName, percentage] of equipment.shares) {
        insertShare.run(equipmentId, partnerIds[partnerName], percentage);
      }
    }

    for (const [name, wageType, rate, fixedSalary] of SEED_EMPLOYEES) {
      insertEmployee.run(name, wageType, rate, fixedSalary ? 1 : 0);
    }

    for (const name of SEED_CONTRACTORS) {
      insertContractor.run(name);
    }

    for (const name of SEED_EXPENSE_CATEGORIES) {
      insertCategory.run(name);
    }
  });

  seed();
}

// إنشاء الجداول وكل الترحيلات — مشترك بين اللاب (better-sqlite3) والتابلت
// (sql.js جوه التطبيق)، عشان الاتنين يبقوا نفس القاعدة بالظبط. التابلت بيبدأ
// فاضي من غير بيانات أولية (seed: false) وبياخد كل حاجة من السحابة.
function setupDatabase(db, { seed = true } = {}) {
  db.exec(SCHEMA);

  // Databases created before opening_balance existed need it added on top —
  // CREATE TABLE IF NOT EXISTS above only applies to brand-new databases.
  for (const table of ["contractors", "partners"]) {
    const hasColumn = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((col) => col.name === "opening_balance");
    if (!hasColumn) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN opening_balance REAL NOT NULL DEFAULT 0`);
    }
  }

  // عمال حسن باليومية: يومية يوم الشغل ويومية الإجازة المدفوعة — المرتب بيتحسب
  // من شيت الحضور. لو اليومية فاضية بيفضل المرتب الشهري الثابت زي الأول.
  const workerCols = db.prepare("PRAGMA table_info(hassan_workers)").all().map((c) => c.name);
  if (!workerCols.includes("day_rate")) db.exec("ALTER TABLE hassan_workers ADD COLUMN day_rate REAL");
  if (!workerCols.includes("leave_rate")) db.exec("ALTER TABLE hassan_workers ADD COLUMN leave_rate REAL");

  // مصاريف التشغيل (اللي بيدفعها صاحب الكوميشن من خزنته): كل مصروف على بند
  // (إيجار، قسط، أكل...) عشان تبان إجماليات كل بند في الشهر.
  const expenseCols = db.prepare("PRAGMA table_info(hassan_treasury_expenses)").all().map((c) => c.name);
  if (!expenseCols.includes("category")) db.exec("ALTER TABLE hassan_treasury_expenses ADD COLUMN category TEXT");
  // خزنة واحدة: الصرف من الكوميشن بقى طالع من حساب في خزنة الشركة (method).
  // الصرف القديم (قبل التغيير ده) فاضي — مبيأثرش على الخزنة بأثر رجعي.
  if (!expenseCols.includes("method")) db.exec("ALTER TABLE hassan_treasury_expenses ADD COLUMN method TEXT");
  // الشيت اللي السطر متسجل فيه: مصاريف التشغيل (فاضي) / صدقات / هالك — كلهم بيتخصموا من الكوميشن
  if (!expenseCols.includes("kind")) db.exec("ALTER TABLE hassan_treasury_expenses ADD COLUMN kind TEXT");
  // السيارات (كذا عربية): ملاكي/خاصة (الخاص بيتخصم من الكوميشن زي الأول)
  // أو شغل (مصاريفها من الخزنة، وبتدخّل فلوس للخزنة)
  db.exec(`CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    plate TEXT,
    kind TEXT NOT NULL DEFAULT 'personal',
    note TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS car_income (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'cash',
    note TEXT
  )`);
  {
    const fuelCols = db.prepare("PRAGMA table_info(car_fuel)").all().map((c) => c.name);
    if (!fuelCols.includes("car_id")) db.exec("ALTER TABLE car_fuel ADD COLUMN car_id INTEGER REFERENCES cars(id) ON DELETE CASCADE");
    if (!fuelCols.includes("method")) db.exec("ALTER TABLE car_fuel ADD COLUMN method TEXT");
    const meCols = db.prepare("PRAGMA table_info(monthly_expenses)").all().map((c) => c.name);
    if (!meCols.includes("car_id")) db.exec("ALTER TABLE monthly_expenses ADD COLUMN car_id INTEGER");
  }
  // الضرايب (زي التأجير): المقاول شركة بضرايب ولا مقاول باطن من غيرها.
  // الشركة: ١٤٪ قيمة مضافة على الفاتورة (بتتورد للضرايب)، و٣٪ استقطاع بتخصمه هي.
  {
    const cCols = db.prepare("PRAGMA table_info(contractors)").all().map((c) => c.name);
    if (!cCols.includes("is_company")) db.exec("ALTER TABLE contractors ADD COLUMN is_company INTEGER NOT NULL DEFAULT 0");
    if (!cCols.includes("vat_applies")) db.exec("ALTER TABLE contractors ADD COLUMN vat_applies INTEGER NOT NULL DEFAULT 0");
    if (!cCols.includes("wht_applies")) db.exec("ALTER TABLE contractors ADD COLUMN wht_applies INTEGER NOT NULL DEFAULT 0");
  }
  db.exec(`CREATE TABLE IF NOT EXISTS tax_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'vat',
    for_month TEXT,
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'cash',
    note TEXT
  )`);
  // شهادات المعايرة وضمان البطاريات (وأي ورقة ليها تاريخ انتهاء): صورة +
  // تاريخ بداية ونهاية، والرئيسية بتنبّه قبل ما تخلص بـ ٥ أيام
  db.exec(`CREATE TABLE IF NOT EXISTS certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'calibration',
    title TEXT,
    equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
    start_date TEXT,
    end_date TEXT NOT NULL,
    image TEXT,
    note TEXT
  )`);
  // دهب صاحب الكوميشن: سلف دهب (استلفت/سلّفت وبعدين اترد) وتحويش (اشتريت/بعت)
  // — بالجرام وسعر الجرام ساعتها، والمكسب/الخسارة من فرق السعر.
  db.exec(`CREATE TABLE IF NOT EXISTS hassan_gold (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    direction TEXT NOT NULL,
    ref_id INTEGER REFERENCES hassan_gold(id) ON DELETE CASCADE,
    party TEXT,
    date TEXT NOT NULL,
    grams REAL NOT NULL,
    price REAL NOT NULL,
    karat TEXT,
    note TEXT
  )`);
  // الدهب بيدخل/يطلع من خزنة الشركة (من رصيد صاحب الكوميشن) لو اتكتب الحساب
  if (!db.prepare("PRAGMA table_info(hassan_gold)").all().some((c) => c.name === "method")) db.exec("ALTER TABLE hassan_gold ADD COLUMN method TEXT");
  // فهارس للجداول الكبيرة: مسح نوع مصروف أو فتح شهر كان بيعدّي على الجدول كله
  for (const [name, on] of [
    ["idx_daily_logs_eq_date", "daily_logs(equipment_id, date)"],
    ["idx_monthly_expenses_eq_month", "monthly_expenses(equipment_id, month)"],
    ["idx_monthly_expenses_category", "monthly_expenses(category_id)"],
    ["idx_fund_expenses_category", "fund_expenses(category_id)"],
    ["idx_hassan_treasury_date", "hassan_treasury_expenses(date)"],
    ["idx_hassan_inst_pay", "hassan_installment_payments(installment_id)"],
  ]) {
    try {
      db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${on}`);
    } catch {
      /* الجدول أو العمود مش موجود في النسخة دي */
    }
  }
  // خطة سداد سلفة الدهب على شهور: عدد الشهور وأولها، وكل رد بيتسجل «عن شهر كذا»
  const goldCols = db.prepare("PRAGMA table_info(hassan_gold)").all().map((c) => c.name);
  if (!goldCols.includes("plan_count")) db.exec("ALTER TABLE hassan_gold ADD COLUMN plan_count INTEGER");
  if (!goldCols.includes("plan_start")) db.exec("ALTER TABLE hassan_gold ADD COLUMN plan_start TEXT");
  if (!goldCols.includes("plan_month")) db.exec("ALTER TABLE hassan_gold ADD COLUMN plan_month TEXT");
  // الالتزامات والمستحقات: التزام ممكن يبقى "ندفع" أو "نستلم"، ويتدفع على دفعات
  const oblCols = db.prepare("PRAGMA table_info(obligations)").all().map((c) => c.name);
  if (!oblCols.includes("direction")) db.exec("ALTER TABLE obligations ADD COLUMN direction TEXT NOT NULL DEFAULT 'pay'");
  if (!oblCols.includes("party")) db.exec("ALTER TABLE obligations ADD COLUMN party TEXT");
  db.exec(`CREATE TABLE IF NOT EXISTS obligation_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    obligation_id INTEGER NOT NULL REFERENCES obligations(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'cash',
    note TEXT
  )`);
  // الحساب الشخصي: الحركة اتدفعت/اتقبضت من أنهي حساب في خزنة الشركة (فاضي = تسجيل بس).
  const ledgerCols = db.prepare("PRAGMA table_info(hassan_ledger)").all().map((c) => c.name);
  if (!ledgerCols.includes("method")) db.exec("ALTER TABLE hassan_ledger ADD COLUMN method TEXT");
  // دفعة المقاول "عن شهر كذا" (فاضي = تسدد الأقدم الأول).
  const contractorPayCols = db.prepare("PRAGMA table_info(contractor_payments)").all().map((c) => c.name);
  if (!contractorPayCols.includes("for_month")) db.exec("ALTER TABLE contractor_payments ADD COLUMN for_month TEXT");
  // خزنة صاحب الكوميشن لوحدها: بتحوّله فيها من خزن الشركة، ومصاريفه بتطلع منها
  // (طريقة الدفع «hassan»). والإيجارات (شقق) بالشهر.
  db.exec(`CREATE TABLE IF NOT EXISTS hassan_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL,
    note TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS hassan_rentals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit TEXT NOT NULL,
    month TEXT NOT NULL,
    date TEXT,
    rent REAL NOT NULL DEFAULT 0,
    electricity REAL NOT NULL DEFAULT 0,
    gas REAL NOT NULL DEFAULT 0,
    water REAL NOT NULL DEFAULT 0,
    other REAL NOT NULL DEFAULT 0,
    method TEXT,
    note TEXT
  )`);
  // الشراكة المؤقتة: حد إداك فلوس لفترة، وبتطلعله نسبة من يومية معدة لحد ما
  // ترجعله فلوسه. النسبة بتتخصم من ربح المعدة زي الكوميشن (قبل الشركاء).
  db.exec(`CREATE TABLE IF NOT EXISTS temp_partners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    principal REAL NOT NULL DEFAULT 0,
    pct REAL NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT,
    method_in TEXT,
    returned_at TEXT,
    return_method TEXT,
    note TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS temp_partner_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    temp_partner_id INTEGER NOT NULL REFERENCES temp_partners(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT,
    for_month TEXT,
    note TEXT
  )`);
  // الشريك المؤقت بفلوسه على كذا معدة: لكل معدة كام دخل فيها وسعر شرائها وسعرها في السوق،
  // ونسبته = فلوسه ÷ سعر السوق (بتتخصم من كوميشن حسن زي أي نسبة)
  db.exec(`CREATE TABLE IF NOT EXISTS temp_partner_stakes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    temp_partner_id INTEGER NOT NULL REFERENCES temp_partners(id) ON DELETE CASCADE,
    equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    amount REAL NOT NULL,
    purchase_price REAL,
    market_price REAL NOT NULL,
    pct REAL NOT NULL
  )`);
  // نوع نصيب الشريك المؤقت: pct = نسبة من كوميشن حسن على المعدة، fixed = مبلغ في كل يوم شغل
  if (!db.prepare("PRAGMA table_info(temp_partners)").all().some((c) => c.name === "mode")) {
    db.exec("ALTER TABLE temp_partners ADD COLUMN mode TEXT NOT NULL DEFAULT 'pct'");
    db.exec("ALTER TABLE temp_partners ADD COLUMN day_amount REAL NOT NULL DEFAULT 0");
  }
  // اسم الخزنة اللي بتختاره انت (بدل كاش/انستا باي…)
  if (!db.prepare("PRAGMA table_info(treasury_accounts)").all().some((c) => c.name === "label")) db.exec("ALTER TABLE treasury_accounts ADD COLUMN label TEXT");
  // المخزن: حاجات اتشرت ومتخزنة (مين اشتراها وشايلها فين)، وبتطلع منه على
  // معدة (مصروف عليها) أو عهدة عينية لحد. العهد العينية: عدة/أدوات مع حد.
  db.exec(`CREATE TABLE IF NOT EXISTS store_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    item TEXT NOT NULL,
    qty REAL NOT NULL,
    unit TEXT,
    unit_price REAL NOT NULL DEFAULT 0,
    bought_by TEXT,
    location TEXT,
    supplier TEXT,
    method TEXT,
    note TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS store_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    item TEXT NOT NULL,
    qty REAL NOT NULL,
    kind TEXT NOT NULL,
    equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
    expense_id INTEGER REFERENCES monthly_expenses(id) ON DELETE SET NULL,
    custody_item_id INTEGER,
    note TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS custody_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holder TEXT NOT NULL,
    item TEXT NOT NULL,
    qty REAL NOT NULL DEFAULT 1,
    date TEXT NOT NULL,
    value REAL,
    note TEXT,
    returned_at TEXT,
    from_store INTEGER NOT NULL DEFAULT 0
  )`);
  // بند المصروف تحت أنهي نوع عام (إدارية، سائق، أعطال، نثريات، صيانة دورية، تطوير)
  if (!db.prepare("PRAGMA table_info(expense_categories)").all().some((c) => c.name === "grp")) {
    db.exec("ALTER TABLE expense_categories ADD COLUMN grp TEXT");
  }
  {
    const { guessGroup } = require("./expenseGroups");
    const set = db.prepare("UPDATE expense_categories SET grp = ? WHERE id = ?");
    for (const c of db.prepare("SELECT id, name FROM expense_categories WHERE grp IS NULL").all()) set.run(guessGroup(c.name), c.id);
  }
  // ترتيب بإيدك (السواقين، المقاولين، الشركاء، المعدات) — بتشدها وتحطها مكانها
  for (const t of ["employees", "contractors", "partners", "equipment"]) {
    if (!db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === "sort_order")) db.exec(`ALTER TABLE ${t} ADD COLUMN sort_order INTEGER`);
  }
  // دفعة الشريك/المورد ممكن تبقى «عن شهر كذا» (من صفحة الالتزامات)
  for (const t of ["partner_payments", "supplier_payments"]) {
    if (!db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === "for_month")) db.exec(`ALTER TABLE ${t} ADD COLUMN for_month TEXT`);
  }

  // الصرف من العهدة بقى ممكن يكون لمورد / العربية الملاكي / سلفة أو مرتب سواق —
  // كل واحد بيتسجل في مكانه ومربوط بسطر العهدة.
  const custodyCols = db.prepare("PRAGMA table_info(custody_entries)").all().map((c) => c.name);
  if (!custodyCols.includes("target")) db.exec("ALTER TABLE custody_entries ADD COLUMN target TEXT");
  // العهدة ممكن تيجي من شريك أو مقاول (مش من خزنة الشركة): بيتسجل معاها
  // دفعة للمقاول (بتنزّل اللي عليه) أو دفعة بالسالب للشريك (بتزوّد اللي ليه)
  const custodyHeadCols = db.prepare("PRAGMA table_info(custodies)").all().map((c) => c.name);
  if (!custodyHeadCols.includes("funded_by")) db.exec("ALTER TABLE custodies ADD COLUMN funded_by TEXT");
  if (!custodyHeadCols.includes("funder_id")) db.exec("ALTER TABLE custodies ADD COLUMN funder_id INTEGER");
  if (!custodyHeadCols.includes("funder_payment_id")) db.exec("ALTER TABLE custodies ADD COLUMN funder_payment_id INTEGER");
  const custodyLinks = {
    supplier_payment_id: "supplier_payments",
    car_fuel_id: "car_fuel",
    advance_id: "employee_advances",
    salary_payment_id: "salary_payments",
  };
  for (const [col, parent] of Object.entries(custodyLinks)) {
    if (!custodyCols.includes(col)) db.exec(`ALTER TABLE custody_entries ADD COLUMN ${col} INTEGER REFERENCES ${parent}(id) ON DELETE CASCADE`);
  }

  const dailyLogsHasPaidLeave = db
    .prepare("PRAGMA table_info(daily_logs)")
    .all()
    .some((col) => col.name === "is_paid_leave");
  if (!dailyLogsHasPaidLeave) {
    db.exec("ALTER TABLE daily_logs ADD COLUMN is_paid_leave INTEGER NOT NULL DEFAULT 0");
  }

  const dailyLogsHasNote = db
    .prepare("PRAGMA table_info(daily_logs)")
    .all()
    .some((col) => col.name === "note");
  if (!dailyLogsHasNote) {
    db.exec("ALTER TABLE daily_logs ADD COLUMN note TEXT");
  }

  const dailyLogsHasDayOff = db
    .prepare("PRAGMA table_info(daily_logs)")
    .all()
    .some((col) => col.name === "is_day_off");
  if (!dailyLogsHasDayOff) {
    db.exec("ALTER TABLE daily_logs ADD COLUMN is_day_off INTEGER NOT NULL DEFAULT 0");
  }

  const employeesHasFixedSalary = db
    .prepare("PRAGMA table_info(employees)")
    .all()
    .some((col) => col.name === "fixed_salary");
  if (!employeesHasFixedSalary) {
    db.exec("ALTER TABLE employees ADD COLUMN fixed_salary INTEGER NOT NULL DEFAULT 0");
  }

  const monthlyExpensesHasDate = db
    .prepare("PRAGMA table_info(monthly_expenses)")
    .all()
    .some((col) => col.name === "date");
  if (!monthlyExpensesHasDate) {
    db.exec("ALTER TABLE monthly_expenses ADD COLUMN date TEXT");
  }

  const expenseCategoriesHasCommissionFlag = db
    .prepare("PRAGMA table_info(expense_categories)")
    .all()
    .some((col) => col.name === "counts_as_commission");
  if (!expenseCategoriesHasCommissionFlag) {
    db.exec("ALTER TABLE expense_categories ADD COLUMN counts_as_commission INTEGER NOT NULL DEFAULT 0");
  }

  // "خزنة لوحدها": المكنيكي والسكن كانوا بيتحسبوا في الكوميشن — أول ما العمود
  // يتضاف بيتنقلوا لخزنة لوحدهم (مرة واحدة بس؛ بعدها الاختيار من الإعدادات).
  const categoryCols = db.prepare("PRAGMA table_info(expense_categories)").all().map((c) => c.name);
  if (!categoryCols.includes("own_fund")) {
    db.exec("ALTER TABLE expense_categories ADD COLUMN own_fund INTEGER NOT NULL DEFAULT 0");
    db.exec(`UPDATE expense_categories SET own_fund = 1, counts_as_commission = 0
             WHERE counts_as_commission = 1 AND (name LIKE '%مكنيكي%' OR name LIKE '%ميكانيكي%' OR name LIKE '%سكن%')`);
  }

  const monthlyExpensesColumns = db.prepare("PRAGMA table_info(monthly_expenses)").all();
  if (!monthlyExpensesColumns.some((col) => col.name === "note")) {
    db.exec("ALTER TABLE monthly_expenses ADD COLUMN note TEXT");
  }
  if (!monthlyExpensesColumns.some((col) => col.name === "receipt_image")) {
    db.exec("ALTER TABLE monthly_expenses ADD COLUMN receipt_image TEXT");
  }

  const equipmentHasPurchasePrice = db
    .prepare("PRAGMA table_info(equipment)")
    .all()
    .some((col) => col.name === "purchase_price");
  if (!equipmentHasPurchasePrice) {
    db.exec("ALTER TABLE equipment ADD COLUMN purchase_price REAL NOT NULL DEFAULT 0");
  }

  // month = أي شهر مرتب الدفعة/السلفة/المكافأة دي بتخص (زي يونيو)، date = تاريخها
  // الحقيقي (ممكن يكون في يوليو لو اتأخرت) — لازم يتفصلوا عشان تحسب كلها على
  // شهرها الصح في كل مكان: شيت الرواتب، الصادر، الخزنة، ومصروف المعدة.
  for (const table of ["salary_payments", "employee_advances", "employee_bonuses"]) {
    const hasMonth = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((col) => col.name === "month");
    if (!hasMonth) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN month TEXT NOT NULL DEFAULT ''`);
    }
  }

  // كل موظف ملوش أي سطر تاريخ لسه (إما موظف قديم قبل ما الميزة دي تتعمل، أو
  // موظف جديد اتضاف من الإعدادات) بياخد سطر أساسي من "0000-01" بالقيم
  // الحالية بتاعته، عشان أي شهر (فات أو جاي) يفضل بيحسب صح لحد ما حد يعدّل
  // فعليًا من تاريخ معيّن.
  db.exec(`
    INSERT INTO employee_rate_history (employee_id, effective_month, wage_type, rate, fixed_salary)
    SELECT id, '0000-01', wage_type, rate, fixed_salary FROM employees
    WHERE id NOT IN (SELECT DISTINCT employee_id FROM employee_rate_history)
  `);

  // القيود القديمة كانت بتحصر وسيلة الدفع على wallet/instapay/cash بس — عشان
  // نضيف وسايل جديدة (زي فودفون كاش) من غير قيد تاني في المستقبل، لازم نشيل
  // القيد ده. SQLite ما بيدعمش تعديل CHECK مباشرة، فبنعيد بناء الجدول بنفس
  // بياناته بالظبط (مفيش أي داتا بتتفقد).
  function loosenPaymentMethodCheck(table) {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if (!row || !row.sql.includes("CHECK (payment_method IN")) return;
    const tx = db.transaction(() => {
      db.exec(`ALTER TABLE ${table} RENAME TO ${table}_migrate_old`);
      db.exec(`
        CREATE TABLE ${table} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          month TEXT NOT NULL DEFAULT '',
          date TEXT NOT NULL,
          amount REAL NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'cash',
          note TEXT
        )
      `);
      db.exec(`
        INSERT INTO ${table} (id, employee_id, month, date, amount, payment_method, note)
        SELECT id, employee_id, month, date, amount, payment_method, note FROM ${table}_migrate_old
      `);
      db.exec(`DROP TABLE ${table}_migrate_old`);
    });
    tx();
  }
  for (const table of ["employee_advances", "employee_bonuses", "salary_payments"]) {
    loosenPaymentMethodCheck(table);
  }

  const treasuryAccountsRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='treasury_accounts'").get();
  if (treasuryAccountsRow && treasuryAccountsRow.sql.includes("CHECK (name IN")) {
    const tx = db.transaction(() => {
      db.exec("ALTER TABLE treasury_accounts RENAME TO treasury_accounts_migrate_old");
      db.exec(`
        CREATE TABLE treasury_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          current_balance REAL NOT NULL DEFAULT 0
        )
      `);
      db.exec(
        "INSERT INTO treasury_accounts (id, name, current_balance) SELECT id, name, current_balance FROM treasury_accounts_migrate_old"
      );
      db.exec("DROP TABLE treasury_accounts_migrate_old");
    });
    tx();
  }

  // daily_logs القديم متقيّد بـ UNIQUE(equipment_id, date, role) — لازم يتوسع
  // لـ UNIQUE(equipment_id, date, role, shift_label) عشان معدة تقدر يبقى ليها
  // أكتر من شيفت (سركي/مقاول) في نفس اليوم. SQLite ما بيدعمش تعديل UNIQUE
  // مباشرة، فبنعيد بناء الجدول بنفس بياناته (shift_label = '' للسطور القديمة
  // كلها، يعني الشيفت الأساسي، من غير أي تغيير في المعنى).
  const dailyLogsRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='daily_logs'").get();
  if (dailyLogsRow && !dailyLogsRow.sql.includes("shift_label")) {
    const tx = db.transaction(() => {
      db.exec("ALTER TABLE daily_logs RENAME TO daily_logs_migrate_old");
      db.exec(`
        CREATE TABLE daily_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('driver', 'contractor', 'market')),
          person_name TEXT NOT NULL,
          actual_hours REAL,
          base_hours REAL,
          day_rate REAL,
          is_paid_leave INTEGER NOT NULL DEFAULT 0,
          is_day_off INTEGER NOT NULL DEFAULT 0,
          fixed_value REAL,
          hassan_commission REAL,
          note TEXT,
          shift_label TEXT NOT NULL DEFAULT '',
          UNIQUE (equipment_id, date, role, shift_label)
        )
      `);
      db.exec(`
        INSERT INTO daily_logs (id, equipment_id, date, role, person_name, actual_hours, base_hours, day_rate, is_paid_leave, is_day_off, fixed_value, hassan_commission, note, shift_label)
        SELECT id, equipment_id, date, role, person_name, actual_hours, base_hours, day_rate, is_paid_leave, is_day_off, fixed_value, hassan_commission, note, ''
        FROM daily_logs_migrate_old
      `);
      db.exec("DROP TABLE daily_logs_migrate_old");
    });
    tx();
  }

  // اسم الموقع اللي المعدة اشتغلت فيه اليوم ده — بيتكتب في شيت المقاول (أو
  // سركي السوق) وبيتنسخ لشيت السركي تلقائيًا. بييجي بعد إعادة بناء جدول
  // الشيفتات فوق عشان ميتمسحش لو الترحيلين اشتغلوا في نفس المرة.
  const dailyLogsHasSiteName = db
    .prepare("PRAGMA table_info(daily_logs)")
    .all()
    .some((col) => col.name === "site_name");
  if (!dailyLogsHasSiteName) {
    db.exec("ALTER TABLE daily_logs ADD COLUMN site_name TEXT");
  }

  // سعر ساعة الأوفر تايم اليدوي (لو فاضي بيتحسب اليومية ÷ الساعات الأساسية).
  const dailyLogsHasOvertimeRate = db
    .prepare("PRAGMA table_info(daily_logs)")
    .all()
    .some((col) => col.name === "overtime_rate");
  if (!dailyLogsHasOvertimeRate) {
    db.exec("ALTER TABLE daily_logs ADD COLUMN overtime_rate REAL");
  }

  // مصروف المعدة ممكن يتدفع جزء منه بس: paid_amount = اللي اتدفع وقت
  // التسجيل (NULL = اتدفع كله، زي كل المصروفات القديمة)، والباقي بيظهر في
  // صفحة الآجل لحد ما يتدفع على دفعات (expense_payments). payee = لمين.
  {
    const cols = db.prepare("PRAGMA table_info(monthly_expenses)").all().map((c) => c.name);
    if (!cols.includes("paid_amount")) db.exec("ALTER TABLE monthly_expenses ADD COLUMN paid_amount REAL");
    if (!cols.includes("payee")) db.exec("ALTER TABLE monthly_expenses ADD COLUMN payee TEXT");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS expense_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_id INTEGER NOT NULL REFERENCES monthly_expenses(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      note TEXT
    );
    -- تحويل فلوس بين حسابين (زي سحب من انستا باي لكاش) — مش مصروف ولا دخل.
    CREATE TABLE IF NOT EXISTS treasury_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      from_account TEXT NOT NULL,
      to_account TEXT NOT NULL,
      amount REAL NOT NULL,
      note TEXT
    );
    -- إيراد نادر مش من شغل المعدات (بيع خردة، شريك حط فلوس...) — بيزوّد
    -- الخزنة بس، ومالوش دعوة بربح أي معدة.
    CREATE TABLE IF NOT EXISTS other_income (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      description TEXT
    );
    -- تسوية الجرد: لما الفلوس المعدودة فعلًا تختلف عن المحسوبة، الفرق بيتسجل
    -- هنا (موجب = زيادة، سالب = عجز) عشان الرصيد يتظبط على الحقيقة.
    -- عمولة التحويل (انستا باي...) على حركة طالعة "تحويل" — مربوطة بيها (src/src_id)
    CREATE TABLE IF NOT EXISTS transfer_fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      account TEXT NOT NULL,
      amount REAL NOT NULL,
      base_amount REAL,
      src TEXT NOT NULL,
      src_id INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS treasury_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      expected REAL,
      counted REAL,
      note TEXT
    );
  `);
  // رصيد البداية لكل حساب: الرصيد بقى بيتحسب = البداية + كل حركة فلوس حقيقية
  // من تاريخها. للحسابات القديمة الرصيد اليدوي بيبقى رصيد بداية أول الشهر
  // الحالي — نفس الرقم اللي كان بيطلع "متوقع" قبل كده بالظبط.
  {
    const cols = db.prepare("PRAGMA table_info(treasury_accounts)").all().map((c) => c.name);
    if (!cols.includes("opening_balance")) {
      db.exec("ALTER TABLE treasury_accounts ADD COLUMN opening_balance REAL NOT NULL DEFAULT 0");
      db.exec("ALTER TABLE treasury_accounts ADD COLUMN opening_date TEXT");
      const now = new Date();
      const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      db.prepare("UPDATE treasury_accounts SET opening_balance = current_balance, opening_date = ?").run(monthStart);
    }
  }

  const accountCount = db.prepare("SELECT COUNT(*) AS c FROM treasury_accounts").get().c;
  if (seed && accountCount === 0) {
    const insertAccount = db.prepare(
      "INSERT INTO treasury_accounts (name, current_balance) VALUES (?, 0)"
    );
    insertAccount.run("wallet");
    insertAccount.run("instapay");
    insertAccount.run("cash");
    insertAccount.run("vodafone_cash");
  }
  const hasVodafoneCash = db.prepare("SELECT COUNT(*) AS c FROM treasury_accounts WHERE name = 'vodafone_cash'").get().c;
  if (seed && !hasVodafoneCash) {
    db.prepare("INSERT INTO treasury_accounts (name, current_balance) VALUES ('vodafone_cash', 0)").run();
  }

  // مزامنة الموبايل: كل قيد جاي من السحابة بيحمل sync_key فريد (جهاز+رقمه
  // المحلي)، وبنستخدمه كمفتاح فريد عشان لو نفس القيد وصل تاني (مثلاً بعد
  // إعادة فتح البرنامج) ميتكررش. NULL مسموح يتكرر عادي (قيود اللاب القديمة).
  for (const table of [
    "monthly_expenses",
    "employee_advances",
    "employee_bonuses",
    "employee_deductions",
    "salary_payments",
    "contractor_payments",
    "partner_payments",
    "equipment_shifts",
  ]) {
    const hasSyncKey = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((col) => col.name === "sync_key");
    if (!hasSyncKey) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN sync_key TEXT`);
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_sync_key ON ${table}(sync_key)`);
    }
  }

  // ===== تحديث: السركي من/إلى، البدلات، بنود المصروفات، العقود، تفاصيل المعدة، الصيانة =====
  const addColumn = (table, column, def) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  };
  addColumn("daily_logs", "start_time", "TEXT");
  addColumn("daily_logs", "end_time", "TEXT");
  addColumn("daily_logs", "lunch", "INTEGER NOT NULL DEFAULT 0");
  for (const t of ["employees", "hassan_workers"]) {
    addColumn(t, "allowance", "REAL NOT NULL DEFAULT 0");
    addColumn(t, "allowance_note", "TEXT");
  }
  addColumn("employee_rate_history", "allowance", "REAL NOT NULL DEFAULT 0");
  addColumn("hassan_installments", "kind", "TEXT"); // NULL = قسط، charity = صدقة ثابتة
  addColumn("hassan_gold", "currency", "TEXT"); // NULL = دهب، EGP/USD/EUR/SAR = دين فلوس
  addColumn("hassan_transfers", "for_month", "TEXT");
  db.exec(`CREATE TABLE IF NOT EXISTS expense_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    color TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    kind TEXT,
    end_date TEXT,
    note TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS contract_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    image TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS equipment_details (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    value TEXT,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS maintenance_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS maintenance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES maintenance_items(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    UNIQUE (equipment_id, item_id, month)
  )`);
  require("./expenseGroups").seedGroups(db);

  if (seed) seedIfEmpty(db);

  return db;
}

module.exports = { setupDatabase };
