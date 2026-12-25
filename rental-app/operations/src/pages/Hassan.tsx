import { useState } from "react";
import FundsTab from "./hassan/FundsTab";
import InstallmentsTab from "./hassan/InstallmentsTab";
import HassanGate from "./hassan/HassanGate";
import GoldTab from "./hassan/GoldTab";
import HassanCashBar from "./hassan/HassanCashBar";
import MonthPicker from "../components/equipment/MonthPicker";
import PrintButton from "../components/PrintButton";
import { PrintHeader, PrintSignoff } from "../components/PrintSignoff";
import Icon from "../components/Icon";
import { currentMonthKey, monthLabel } from "../utils/months";
import { person } from "../person";
import CommissionTab from "./hassan/CommissionTab";
import AccountTab from "./hassan/AccountTab";
import { DebtsTable, InstallmentsTable, RentalsTable } from "./hassan/PersonalTables";
import ExpensesTab from "./hassan/ExpensesTab";
import LedgerTab from "./hassan/LedgerTab";
import WorkersTab from "./hassan/WorkersTab";
import Car from "./Car";

export default function Hassan() {
  const [month, setMonth] = useState(currentMonthKey());
  const [tab, setTab] = useState<"commission" | "expenses" | "spending" | "personal" | "workers" | "cars">("commission");
  const [spend, setSpend] = useState<"personal" | "charity" | "waste">("personal");
  const [personal, setPersonal] = useState<"ledger" | "installments" | "rentals" | "debts">("ledger");
  const printTitle =
    tab === "expenses"
      ? `مصاريف التشغيل — ${person()}`
      : tab === "spending"
        ? `${spend === "personal" ? "المصروف" : spend === "charity" ? "الصدقات" : "الهالك"} — ${person()}`
        : tab === "personal"
          ? `${personal === "ledger" ? "الحساب الشخصي" : personal === "installments" ? "الأقساط" : personal === "rentals" ? "الإيجارات" : "الديون"} — ${person()}`
          : tab === "cars"
            ? "السيارات"
          : tab === "workers"
            ? `مرتبات عمال ${person()}`
            : `كوميشن ${person()}`;

  return (
    <HassanGate>
      {(lock) => (
    <div className="space-y-6">
      <PrintHeader title={printTitle} subtitle={`${monthLabel(month)} ${month.slice(0, 4)}`} />

      <div className="no-print flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{person()}</h1>
          <p className="text-sm text-slate-500 mt-1">كوميشن {person()} على تأجير المعدات، منفصل عن حسابه الشخصي.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <PrintButton />
          <MonthPicker month={month} onChange={setMonth} />
        </div>
      </div>

      <HassanCashBar />

      <div className="no-print flex flex-wrap gap-2">
        {(
          [
            ["commission", "الكوميشن", "reports"],
            ["expenses", "مصاريف التشغيل", "flow"],
            ["spending", "المصروف والصدقات", "partners"],
            ["personal", "الحساب الشخصي", "hassan"],
            ["workers", "مرتبات العمال", "salaries"],
            ["cars", "السيارات", "car"],
          ] as const
        ).map(([k, label, icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={[
              "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              tab === k ? "bg-primary text-white shadow-sm" : "bg-white text-slate-600 hover:bg-primary-light hover:text-primary-dark shadow-card",
            ].join(" ")}
          >
            <Icon name={icon} className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "commission" && (
        <div className="space-y-6">
          <AccountTab month={month} />
          <details className="bg-white rounded-card shadow-card p-4">
            <summary className="cursor-pointer font-bold text-slate-700">تفاصيل حساب الكوميشن والجزاءات</summary>
            <div className="mt-4">
              <CommissionTab month={month} />
            </div>
          </details>
          <details className="bg-white rounded-card shadow-card p-4">
            <summary className="cursor-pointer font-bold text-slate-700">خزن المكنيكي والسكن</summary>
            <div className="mt-4">
              <FundsTab month={month} />
            </div>
          </details>
        </div>
      )}
      {tab === "expenses" && <ExpensesTab month={month} />}
      {tab === "spending" && (
        <div className="space-y-4">
          <SubTabs value={spend} onChange={setSpend} items={[["personal", "المصروف"], ["charity", "الصدقات"], ["waste", "الهالك"]]} />
          {spend === "charity" && <InstallmentsTable month={month} kind="charity" />}
          <ExpensesTab month={month} kind={spend} />
        </div>
      )}
      {tab === "personal" && (
        <div className="space-y-4">
          <SubTabs value={personal} onChange={setPersonal} items={[["ledger", "الحساب"], ["installments", "الأقساط"], ["rentals", "الإيجارات"], ["debts", "الديون"]]} />
          {personal === "ledger" && <LedgerTab month={month} />}
          {personal === "installments" && (
            <>
              <InstallmentsTable month={month} />
              <InstallmentsTab onLock={lock} />
            </>
          )}
          {personal === "rentals" && <RentalsTable month={month} />}
          {personal === "debts" && (
            <>
              <DebtsTable />
              <GoldTab />
            </>
          )}
        </div>
      )}
      {tab === "workers" && <WorkersTab month={month} />}
      {tab === "cars" && <Car embedded />}

      <PrintSignoff />
    </div>
      )}
    </HassanGate>
  );
}

function SubTabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="no-print inline-flex rounded-full bg-white shadow-card p-1 gap-1">
      {items.map(([k, label]) => (
        <button key={k} onClick={() => onChange(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${value === k ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
