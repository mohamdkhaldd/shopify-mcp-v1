export interface Partner {
  id: number;
  name: string;
  opening_balance: number;
}

export type WageType = "daily" | "monthly";

export interface Driver {
  id: number;
  name: string;
  wage_type: WageType;
  rate: number;
  fixed_salary: boolean;
  /** بدل ثابت فوق المرتب كل شهر (مواصلات…) */
  allowance?: number;
  allowance_note?: string | null;
}

export interface EquipmentPartnerShare {
  partner_id: number;
  percentage: number;
}

export interface Equipment {
  id: number;
  name: string;
  purchase_price: number;
  allTimeProfit: number;
  roiPercent: number | null;
  shares: EquipmentPartnerShare[];
}

export interface Contractor {
  id: number;
  name: string;
  opening_balance: number;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  counts_as_commission: boolean;
  // "خزنة لوحدها" (المكنيكي، السكن) — مبيتحسبش في الكوميشن.
  own_fund?: boolean;
  /** النوع العام: admin | driver | breakdown | petty | maintenance | development */
  grp?: string | null;
}

export interface FundSummary {
  category_id: number;
  name: string;
  monthIn: number;
  monthOut: number;
  allIn: number;
  allOut: number;
  balance: number;
}

export interface FundDetail {
  incoming: { id: number; date: string; amount: number; note: string | null; equipment_name: string }[];
  outgoing: { id: number; category_id: number; date: string; amount: number; description: string | null }[];
}

export type DailyLogRole = "driver" | "contractor" | "market";

export interface DailyLog {
  id: number;
  equipment_id: number;
  date: string;
  role: DailyLogRole;
  person_name: string;
  actual_hours: number | null;
  base_hours: number | null;
  day_rate: number | null;
  is_paid_leave: boolean;
  is_day_off: boolean;
  fixed_value: number | null;
  hassan_commission: number | null;
  note: string | null;
  shift_label: string;
  site_name: string | null;
  overtime_rate: number | null;
  /** «من – إلى» بصيغة HH:MM */
  start_time?: string | null;
  end_time?: string | null;
  lunch?: boolean | number;
  day_value: number;
}

export interface EquipmentShift {
  id: number;
  equipment_id: number;
  label: string;
}

export interface EquipmentShiftIncome {
  shift_label: string;
  income: number;
}

export interface MonthlyExpense {
  category_grp?: string | null;
  id: number;
  equipment_id: number;
  month: string;
  date: string | null;
  category_id: number | null;
  category_name: string | null;
  amount: number;
  payment_method: string | null;
  note: string | null;
  receipt_image: string | null;
  // null = اتدفع كله وقت التسجيل؛ غير كده اللي اتدفع والباقي في الآجل.
  paid_amount: number | null;
  payee: string | null;
  /** مشوار بعربية من السيارات */
  car_id?: number | null;
  paid_total?: number;
  remaining?: number;
  /** عمولة التحويل (انستا باي) اللي اتدفعت عليه، لو اتبعت "تحويل" */
  transfer_fee?: number | null;
}

export interface PartnerDistributionRow {
  partner_id: number;
  partner_name: string;
  percentage: number;
  amount: number;
}

export interface DriverSalaryBreakdownRow {
  name: string;
  amount: number;
}

export interface EquipmentSummary {
  /** المصروفات متقسمة على الـ ٦ أنواع العامة */
  expenseGroups?: { key: string; label: string; color?: string; amount: number; items: { label: string; amount: number }[] }[];
  driverIncome: number;
  marketIncome: number;
  income: number;
  driverSalaryExpense: number;
  driverSalaryBreakdown: DriverSalaryBreakdownRow[];
  manualExpenseTotal: number;
  expenseTotal: number;
  netProfit: number;
  distribution: PartnerDistributionRow[];
}

// eslint-disable-next-line @typescript-eslint/ban-types
export type PaymentMethod = "wallet" | "instapay" | "cash" | "vodafone_cash" | (string & {});

export interface EmployeeAdvance {
  id: number;
  employee_id: number;
  month: string;
  date: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string | null;
}

export interface EmployeeBonus {
  id: number;
  employee_id: number;
  month: string;
  date: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string | null;
}

export interface EmployeeDeduction {
  id: number;
  employee_id: number;
  month: string;
  date: string;
  amount: number;
  reason: string;
}

export interface EmployeeAllowance {
  id: number;
  employee_id: number;
  month: string;
  date: string;
  amount: number;
  note: string;
}

export interface SalaryPayment {
  id: number;
  employee_id: number;
  month: string;
  date: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string | null;
}

export interface PayrollRow {
  /** اشتغل الشهر ده أو ليه/عليه فلوس فيه */
  active?: boolean;
  id: number;
  name: string;
  wage_type: WageType;
  rate: number;
  fixed_salary: boolean;
  days_worked: number | null;
  gross_pay: number;
  /** البدل الثابت (داخل في gross_pay) */
  allowance?: number;
  advances_total: number;
  bonuses_total: number;
  deductions_total: number;
  allowances_total: number;
  net_pay: number;
  paid_total: number;
  taken_total: number;
  remaining: number;
}

export interface PayrollDayEntry {
  date: string;
  equipment_name: string;
  actual_hours: number | null;
  base_hours: number | null;
  day_rate: number | null;
  day_value: number;
}

export interface PayrollDetail {
  employee: Driver;
  days: PayrollDayEntry[];
  advances: EmployeeAdvance[];
  bonuses: EmployeeBonus[];
  deductions: EmployeeDeduction[];
  allowances: EmployeeAllowance[];
  allowancesTotal: number;
  payments: SalaryPayment[];
  grossPay: number;
  allowance?: number;
  allowanceNote?: string | null;
  advancesTotal: number;
  bonusesTotal: number;
  deductionsTotal: number;
  paidTotal: number;
  takenTotal: number;
  netPay: number;
  remaining: number;
}

export interface HassanCommissionRow {
  equipment_id: number;
  equipment_name: string;
  date: string;
  shift_label?: string;
  source: "paired" | "market" | "expense";
  category_name?: string | null;
  commission: number;
}

export interface HassanCommissionSummary {
  rows: HassanCommissionRow[];
  total: number;
}

export interface HassanEquipmentCommissionDay {
  date: string;
  shift_label?: string;
  source: "paired" | "market" | "expense";
  category_name?: string | null;
  contractor_rate: number | null;
  driver_rate: number | null;
  commission: number;
}

export interface HassanEquipmentCommissionDetail {
  equipment_id: number;
  equipment_name: string;
  days: HassanEquipmentCommissionDay[];
  monthTotal: number;
  yearTotal: number;
}

export type HassanLedgerType = "loan" | "repayment" | "due" | "collection";

export interface HassanLedgerEntry {
  id: number;
  date: string;
  type: HassanLedgerType;
  amount: number;
  party_name: string | null;
  description: string | null;
  note: string | null;
  /** من/لـ أنهي حساب في خزنة الشركة (فاضي = تسجيل بس) */
  method?: string | null;
}

export interface HassanBalance {
  netDebt: number;
  netDue: number;
}

export interface HassanPartyBalance {
  party_name: string;
  netDebt: number;
  netDue: number;
}

/** الشيت: مصاريف التشغيل / صدقات / هالك — كلهم بيتخصموا من الكوميشن */
export type HassanExpenseKind = "ops" | "charity" | "waste" | "personal";

export interface HassanTreasuryExpense {
  kind?: HassanExpenseKind | null;
  id: number | string;
  date: string;
  amount: number;
  description: string;
  /** البند (إيجار، قسط، أكل...) — في القايمة: البند ده أو البيان لو مفيش */
  category?: string | null;
  /** طالع من أنهي حساب في خزنة الشركة (فاضي = صرف قديم قبل الخزنة الواحدة) */
  method?: string | null;
  // سطر محسوب (الخاص من العربية الملاكي) — مبيتمسحش من هنا.
  computed?: boolean;
}

export interface HassanTreasuryBalance {
  balance: number;
  allTimeGold?: number;
  monthGold?: number;
  allTimeCommission: number;
  allTimeSpent: number;
  monthCommission: number;
  monthSpent: number;
  monthPenalties: number;
  allTimePenalties: number;
  /** صافي فلوس الحساب الشخصي اللي دخلت/طلعت من خزنة الشركة */
  allTimeLedger?: number;
  monthLedger?: number;
}

export interface HassanPenalty {
  id: number;
  date: string;
  amount: number;
  reason: string | null;
}

export interface HassanWorker {
  id: number;
  name: string;
  job: string | null;
  monthly_salary: number;
  start_month: string;
  active: number;
  // باليومية — المرتب من شيت الحضور (لو فاضي: مرتب شهري ثابت).
  day_rate: number | null;
  leave_rate: number | null;
  allowance?: number;
  allowance_note?: string | null;
}

export type HassanWorkerEntryType = "payment" | "advance" | "bonus" | "deduction";

export interface HassanWorkerEntry {
  id: number;
  worker_id: number;
  worker_name: string;
  month: string;
  date: string;
  type: HassanWorkerEntryType;
  amount: number;
  note: string | null;
}

export interface HassanWorkerPayrollRow {
  allowance?: number;
  allowance_note?: string | null;
  worker_id: number;
  name: string;
  job: string | null;
  active: boolean;
  monthly_salary: number;
  daily: boolean;
  day_rate: number | null;
  leave_rate: number | null;
  days_worked: number;
  paid_leave_days: number;
  unpaid_days: number;
  bonuses: number;
  deductions: number;
  net: number;
  payments: number;
  advances: number;
  paid: number;
  remaining: number;
}

export interface HassanWorkerPayroll {
  month: string;
  rows: HassanWorkerPayrollRow[];
  totalNet: number;
  totalPaid: number;
  totalRemaining: number;
}

export interface ContractorPayment {
  id: number;
  contractor_id: number;
  date: string;
  amount: number;
  method: string;
  note: string | null;
  // الدفعة عن أنهي شهر (YYYY-MM أو "opening" للرصيد القديم)؛ فاضي = تسدد الأقدم الأول.
  for_month?: string | null;
}

export interface ContractorMonthRow {
  month: string;
  work: number;
  paid: number;
  remaining: number;
  /** الدفعات اللي سددت الشهر ده (الأقدم بيتسدد الأول) */
  covered: { date: string; amount: number; payment_id: number }[];
}

export interface ContractorSummary {
  id: number;
  name: string;
  opening_balance: number;
  totalWork: number;
  totalPaid: number;
  remaining: number;
}

export interface ContractorWorkByEquipment {
  equipment_name: string;
  days: number;
  totalValue: number;
}

export interface ContractorDetail {
  contractor: Contractor;
  workByEquipment: ContractorWorkByEquipment[];
  // الأحدث الأول.
  months: ContractorMonthRow[];
  // دفع زيادة عن كل اللي عليه.
  advance: number;
  payments: ContractorPayment[];
  totalWork: number;
  totalPaid: number;
  remaining: number;
}

export interface PartnerPayment {
  id: number;
  partner_id: number;
  date: string;
  amount: number;
  method: string;
  note: string | null;
}

export interface PartnerSummary {
  id: number;
  name: string;
  opening_balance: number;
  totalDue: number;
  totalPaid: number;
  remaining: number;
}

export interface PartnerEquipmentBreakdown {
  equipment_name: string;
  percentage: number;
  monthAmount: number;
  shiftIncome: EquipmentShiftIncome[];
}

export interface PartnerEquipmentYearBreakdown {
  equipment_name: string;
  percentage: number;
  yearAmount: number;
}

export interface PartnerDetail {
  partner: Partner;
  monthDue: number;
  equipmentBreakdown: PartnerEquipmentBreakdown[];
  year: string;
  yearDue: number;
  yearlyEquipmentBreakdown: PartnerEquipmentYearBreakdown[];
  totalDue: number;
  totalPaid: number;
  remaining: number;
  payments: PartnerPayment[];
}

// eslint-disable-next-line @typescript-eslint/ban-types
export type TreasuryAccountName = "wallet" | "instapay" | "cash" | "vodafone_cash" | (string & {});

export interface TreasuryAccount {
  id: number;
  name: TreasuryAccountName;
  name_ar: string;
  current_balance: number;
}

export interface TreasuryTransaction {
  date: string;
  direction: "in" | "out";
  label: string;
  amount: number;
  balance: number | null;
  transfer_id?: number;
  other_income_id?: number;
  adjustment_id?: number;
}

export interface TreasuryStatement {
  openingForMonth: number;
  rows: TreasuryTransaction[];
  closing: number;
}

export interface TreasurySummaryRow {
  id: number;
  name: TreasuryAccountName;
  name_ar: string;
  openingBalance: number;
  openingDate: string | null;
  balance: number;
  monthIncoming: number;
  monthOutgoing: number;
  netMovement: number;
  lastCountDate: string | null;
}

export interface TreasuryExtras {
  transfers: { id: number; date: string; from_account: string; to_account: string; amount: number; note: string | null }[];
  otherIncome: { id: number; date: string; amount: number; method: string; description: string | null }[];
  adjustments: { id: number; account: string; date: string; amount: number; expected: number | null; counted: number | null; note: string | null }[];
}

export interface PayableExpense {
  id: number;
  equipment_name: string;
  category_name: string | null;
  payee: string | null;
  date: string;
  note: string | null;
  amount: number;
  paid: number;
  remaining: number;
}

export interface PayablesSummary {
  month: string;
  expenses: PayableExpense[];
  partners: { id: number; name: string; monthDue: number; yearDue: number; openingBalance: number; totalDue: number }[];
  receivables: { id: number; name: string; openingBalance: number; work: number; paid: number; remaining: number }[];
  suppliersDue: number;
  recentPayments: {
    id: number;
    expense_id: number;
    date: string;
    amount: number;
    method: string;
    note: string | null;
    equipment_name: string;
    category_name: string | null;
    payee: string | null;
  }[];
  expensesDue: number;
  partnersMonthDue: number;
  partnersYearDue: number;
  partnersOpening: number;
  partnersTotalDue: number;
  receivablesTotal: number;
  creditors?: CreditorBalance[];
  creditorsDue?: number;
  totalDue: number;
}

export interface SupplierPurchase {
  id: number;
  supplier_id: number;
  date: string;
  description: string | null;
  amount: number;
  note: string | null;
  supplier_name?: string;
}

export interface SupplierPayment {
  id: number;
  supplier_id: number;
  date: string;
  amount: number;
  method: string;
  note: string | null;
  supplier_name?: string;
}

export interface SupplierDashboardRow {
  id: number;
  name: string;
  purchaseCount: number;
  totalPurchases: number;
  totalPaid: number;
  remaining: number;
  purchases: SupplierPurchase[];
  payments: SupplierPayment[];
}

export interface ReportEquipmentRow {
  equipment_name: string;
  income: number;
  expense: number;
  netProfit: number;
  workDays: number;
  offDays: number;
}

export interface MonthlyReport {
  month: string;
  equipmentRows: ReportEquipmentRow[];
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  payrollTotal: number;
  hassanCommissionTotal: number;
  treasuryBalances: { name: TreasuryAccountName; name_ar: string; balance: number }[];
}

export interface DashboardMonthlyProfit {
  month: string;
  profit: number;
}

export interface DashboardEquipmentExpense {
  name: string;
  annualExpense: number;
  annualIncome: number;
  annualProfit: number;
  workDays: number;
  offDays: number;
}

export interface DashboardSummary {
  totalAnnualProfit: number;
  totalAnnualExpense: number;
  equipmentCount: number;
  currentMonthLabel: string;
  currentMonthProfit: number;
  totalReceivables: number;
  totalPartnersDue: number;
  totalSuppliersDue: number;
  monthlyProfitTrend: DashboardMonthlyProfit[];
  equipmentExpenses: DashboardEquipmentExpense[];
}

export interface WasteEntry {
  id: number;
  date: string;
  amount: number;
  payment_method: string | null;
  note: string | null;
}

export interface OutgoingEquipmentExpenseRow {
  id: number;
  equipment_id: number;
  equipment_name: string;
  month: string;
  date: string | null;
  category_id: number | null;
  category_name: string | null;
  amount: number;
  payment_method: string | null;
}

export interface OutgoingCategoryTotal {
  category_name: string;
  total: number;
}

export interface OutgoingPartnerPaymentRow {
  id: number;
  partner_id: number;
  partner_name: string;
  date: string;
  amount: number;
  method: string;
  note: string | null;
}

export interface OutgoingSupplierPaymentRow {
  id: number;
  supplier_id: number;
  supplier_name: string;
  date: string;
  amount: number;
  method: string;
  note: string | null;
}

export interface OutgoingPayrollRow {
  id: number;
  employee_id: number;
  employee_name: string;
  date: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string | null;
  kind: "advance" | "bonus" | "salary";
}

export interface OutgoingSummary {
  equipmentExpenses: OutgoingEquipmentExpenseRow[];
  categoryTotals: OutgoingCategoryTotal[];
  equipmentExpensesTotal: number;
  partnerPayments: OutgoingPartnerPaymentRow[];
  partnerPaymentsTotal: number;
  supplierPayments: OutgoingSupplierPaymentRow[];
  supplierPaymentsTotal: number;
  creditorPayments?: CreditorEntry[];
  creditorPaymentsTotal?: number;
  payroll: OutgoingPayrollRow[];
  payrollTotal: number;
  waste: WasteEntry[];
  wasteTotal: number;
  totalOutgoing: number;
}

export interface IncomingContractorPaymentRow {
  id: number;
  contractor_id: number;
  contractor_name: string;
  date: string;
  amount: number;
  method: string;
  note: string | null;
}

export interface IncomingSummary {
  contractorPayments: IncomingContractorPaymentRow[];
  totalIncoming: number;
}

export interface AppUpdateStatus {
  // "apk" = نسخة تابلت أحدث متاحة للتنزيل من url.
  state: "dev" | "not-available" | "downloaded" | "error" | "apk";
  version?: string;
  message?: string;
  url?: string;
}

export interface MonthDueRow {
  id: number;
  name: string;
  due: number;
  paid: number;
  remaining: number;
}

export interface DashboardMonthDues {
  month: string;
  contractors: MonthDueRow[];
  partners: MonthDueRow[];
  contractorsRemaining: number;
  partnersRemaining: number;
}

export interface EquipmentSheetMismatch {
  equipment_id: number;
  months: { month: string; days: number }[];
}

export interface SyncStatus {
  deviceId: string;
  deviceName: string;
  pending: number;
  deferred: number;
  online: boolean;
  // الجهاز محتاج باسورد المزامنة (أول مرة، أو بعد ما الباسورد اتغير).
  needsLogin?: boolean;
  lastError: string | null;
  lastSyncAt: string | null;
}

export interface SyncActivityRow {
  id: number | string;
  tbl: string;
  gid: string;
  op: "insert" | "update" | "delete" | string;
  data: Record<string, any>;
  refs: Record<string, string>;
  device_id: string;
  device_name: string;
  at: string;
  pending: boolean;
  // اتعمله "تراجع" من الجهاز ده.
  undone?: boolean;
}

export interface SyncActivity {
  rows: SyncActivityRow[];
  pending: SyncActivityRow[];
  devices: string[];
}

// فلوس علينا لجهات تانية (غير الموردين والشركاء).
export interface CreditorBalance {
  id: number;
  name: string;
  note: string | null;
  openingBalance: number;
  debts: number;
  paid: number;
  remaining: number;
}

export interface CreditorEntry {
  id: number;
  creditor_id: number;
  creditor_name?: string;
  date: string;
  type: "debt" | "payment";
  amount: number;
  method: string | null;
  note: string | null;
  balance?: number;
}

export interface CreditorStatement extends CreditorBalance {
  entries: CreditorEntry[];
}

// العهد
export interface Custody {
  id: number;
  holder: string;
  /** العهدة جاية من شريك أو مقاول (مش من الخزنة) */
  funded_by?: "partner" | "contractor" | null;
  funder_id?: number | null;
  date: string;
  amount: number;
  method: string;
  warn_amount: number;
  note: string | null;
  closed: boolean;
  given: number;
  topups: number;
  spent: number;
  returned: number;
  remaining: number;
  low: boolean;
}

export type CustodyTarget = "general" | "equipment" | "supplier" | "car" | "advance" | "salary";

export interface CustodyEntry {
  id: number;
  custody_id: number;
  target: CustodyTarget | null;
  supplier_name: string | null;
  car_kind: string | null;
  employee_name: string | null;
  date: string;
  type: "expense" | "topup" | "return";
  amount: number;
  description: string | null;
  method: string | null;
  expense_id: number | null;
  equipment_name: string | null;
  category_name: string | null;
  balance: number;
}

export interface CustodyStatement extends Custody {
  entries: CustodyEntry[];
}

// العربية الملاكي
export interface CarFuel {
  id: number;
  date: string;
  kind: string;
  amount: number;
  note: string | null;
  car_id?: number | null;
  /** عربية شغل: طالع من أنهي حساب في الخزنة */
  method?: string | null;
}

export interface CarSummary {
  month: string;
  car: { id: number; name: string; plate: string | null; kind: "personal" | "work" } | null;
  income: { id: number; date: string; amount: number; method: string; note: string | null }[];
  incomeTotal: number;
  /** عربية شغل: الدخل + المشاوير − المصاريف */
  net: number | null;
  fuel: CarFuel[];
  trips: { id: number; date: string | null; month: string; amount: number; note: string | null; equipment_name: string }[];
  byEquipment: { equipment_name: string; amount: number }[];
  fuelTotal: number;
  tripsTotal: number;
  personal: number;
  over: number;
  categoryId: number | null;
  yearPersonal: number;
}

// الالتزامات
export interface Obligation {
  id: number;
  title: string;
  kind: string;
  amount: number | null;
  due_date: string;
  repeat_monthly: number;
  done_at: string | null;
  note: string | null;
  /** مرتبات / شركاء من غير مبلغ مكتوب: اللي عليك دلوقتي، محسوب لوحده */
  auto_amount?: number;
  /** المرتبات: الشهر اللي المبلغ ده بتاعه */
  for_month?: string;
}

export interface DashboardAlert {
  kind: "custody" | "obligation" | "installment" | "certificate" | "contract";
  level: "warn" | "danger";
  id: number;
  title: string;
  amount: number | null;
  due_date?: string;
  days?: number;
}

export type AttendanceStatus = "present" | "absent" | "leave_paid" | "leave_unpaid";
export interface AttendanceRow {
  id: number;
  worker_id: number;
  date: string;
  status: AttendanceStatus;
}

// صورة السركي الورقي اللي من الشركة.
export interface PaperSheet {
  id: number;
  equipment_id: number;
  month: string;
  image: string;
  note: string | null;
}

// أقساط صاحب الكوميشن
export interface HassanInstallmentPayment {
  id: number;
  installment_id: number;
  number: number;
  due_date: string;
  paid_date: string;
  amount: number;
  treasury_expense_id: number | null;
}

export interface HassanInstallment {
  id: number;
  title: string;
  amount: number;
  count: number | null;
  start_date: string;
  note: string | null;
  payments: HassanInstallmentPayment[];
  paidCount: number;
  paidTotal: number;
  remainingCount: number | null;
  remainingAmount: number | null;
  done: boolean;
  nextNumber: number | null;
  nextDue: string | null;
  days: number | null;
}

// حركة فلوس في الخزنة (من أي جدول) — بتتعدّل وتتمسح من صفحة الخزنة.
export interface MonthMovement {
  date: string;
  direction: "in" | "out";
  label: string;
  amount: number;
  account: string;
  src?: string;
  src_id?: number;
}

/** الرئيسية: أرقام فترة (شهر أو من أول السنة) */
export interface DashboardPeriod {
  equipmentCount: number;
  working: number;
  /** اللي المعدات اشتغلت بيه توتال قبل الكوميشن */
  gross: number;
  commission: number;
  companyIncome: number;
  expenses: { total: number; items: { label: string; amount: number }[] };
  net: { total: number; items: { label: string; amount: number }[] };
  dues: { key: string; label: string; amount: number; items: { label: string; amount: number }[] }[];
}
export interface DashboardPeriods {
  month: string;
  monthly: DashboardPeriod;
  yearly: DashboardPeriod;
}
