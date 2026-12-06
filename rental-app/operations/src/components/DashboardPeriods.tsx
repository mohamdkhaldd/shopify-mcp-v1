import { useEffect, useState } from "react";
import KpiCard from "./KpiCard";
import Modal from "./Modal";
import MonthPicker from "./equipment/MonthPicker";
import { dashboardApi } from "../api/client";
import { DashboardPeriod, DashboardPeriods as Periods } from "../api/types";
import { currentMonthKey, monthLabel } from "../utils/months";
import { formatEGP } from "../utils/format";
import { person } from "../person";

type Detail = { title: string; items: { label: string; amount: number }[]; total: number } | null;

// الرئيسية: أرقام الشهر الأول، وتحتها خط، وبعدين نفس الأرقام من أول السنة.
// كل مربع بتدوس عليه بيطلّع تفاصيله.
// آخر أرقام اتحسبت لكل شهر — لما ترجع للرئيسية بتظهر على طول وبتتحدّث في الخلفية.
const lastPeriods = new Map<string, Periods>();

export default function DashboardPeriods() {
  const [month, setMonth] = useState(currentMonthKey());
  const [data, setData] = useState<Periods | null>(() => lastPeriods.get(currentMonthKey()) ?? null);
  const [detail, setDetail] = useState<Detail>(null);

  useEffect(() => {
    let alive = true;
    setData(lastPeriods.get(month) ?? null);
    // نسيب الصفحة تترسم الأول، وبعدين نحسب
    const t = window.setTimeout(() => {
      dashboardApi.period(month).then((d) => {
        lastPeriods.set(month, d);
        if (alive) setData(d);
      });
    }, 30);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [month]);

  if (!data) return <div className="text-sm text-slate-400">جاري التحميل...</div>;
  const year = month.slice(0, 4);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">شهر {monthLabel(month)} {year}</h2>
          <p className="text-xs text-slate-400">أرقام الشهر — دوس على أي رقم تشوف تفاصيله</p>
        </div>
        <MonthPicker month={month} onChange={setMonth} />
      </div>
      <Period p={data.monthly} tag="m" sub={`شهر ${monthLabel(month)}`} onDetail={setDetail} series={(data as Periods & { series?: Record<string, number[]> }).series} />

      <div className="pt-4 border-t border-slate-200/80">
        <h2 className="text-base font-semibold text-slate-900">سنة {year}</h2>
        <p className="text-xs text-slate-400">من يناير لحد {monthLabel(month)}</p>
      </div>
      <Period p={data.yearly} tag="y" sub={`من أول ${year}`} onDetail={setDetail} />

      {detail && (
        <Modal title={detail.title} onClose={() => setDetail(null)}>
          {detail.items.length === 0 ? (
            <div className="text-sm text-slate-400">مفيش حاجة.</div>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {detail.items.map((x) => (
                  <tr key={x.label} className="border-b border-slate-100">
                    <td className="py-2 font-semibold text-slate-700">{x.label}</td>
                    <td className={`py-2 text-end font-bold ${x.amount < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatEGP(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="pt-3 font-extrabold">الإجمالي</td>
                  <td className="pt-3 text-end font-extrabold">{formatEGP(detail.total)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}

const DUES_ORDER = ["company", "drivers", "suppliers", "partners"];

// الترتيب: عدد المعدات، الإيرادات، المصروفات، صافي الربح، وبعدين المستحقات
// (للشركة، السواقين، الموردين، الشركاء).
function Period({ p, tag, sub, onDetail, series }: { p: DashboardPeriod; tag: string; sub: string; onDetail: (d: Detail) => void; series?: Record<string, number[]> }) {
  const open = (title: string, items: { label: string; amount: number }[], total: number) => onDetail({ title: `${title} — ${sub}`, items, total });
  const netWith = p.net.total + p.commission;
  const dues = [...p.dues].sort((a, b) => DUES_ORDER.indexOf(a.key) - DUES_ORDER.indexOf(b.key));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <KpiCard
        privacyId={`${tag}-eq`}
        spark={series?.equipment}
        label="عدد المعدات"
        value={p.equipmentCount.toLocaleString("en-US")}
        icon="equipment"
        sub={`${p.working.toLocaleString("en-US")} اشتغلت — ${sub}`}
      />
      <KpiCard
        privacyId={`${tag}-gross`}
        spark={series?.gross}
        label="الإيرادات"
        value={formatEGP(p.gross)}
        icon="trendUp"
        tone="positive"
        sub="المعدات اشتغلت بكام (الإجمالي)"
        onClick={() =>
          open(
            "الإيرادات",
            [
              { label: "الإيرادات (الإجمالي)", amount: p.gross },
              { label: `منها كوميشن ${person()}`, amount: p.commission },
              { label: "ومن غير الكوميشن", amount: p.companyIncome },
            ],
            p.gross,
          )
        }
      />
      <KpiCard
        privacyId={`${tag}-exp`}
        spark={series?.expenses}
        label="المصروفات"
        value={formatEGP(p.expenses.total)}
        icon="treasury"
        sub="مصاريف المعدات ومرتبات السواقين"
        onClick={() => open("المصروفات", p.expenses.items, p.expenses.total)}
      />
      <KpiCard
        privacyId={`${tag}-net`}
        spark={series?.net}
        label="صافي الربح"
        hero={netWith >= 0}
        value={formatEGP(netWith)}
        icon={netWith >= 0 ? "trendUp" : "trendDown"}
        tone={netWith >= 0 ? "positive" : "negative"}
        sub="الإيرادات − المصروفات (الإجمالي)"
        onClick={() =>
          open(
            "صافي الربح",
            [
              { label: "صافي الربح (الإجمالي)", amount: netWith },
              { label: `منه كوميشن ${person()}`, amount: p.commission },
              { label: "صافي الربح من غير الكوميشن", amount: p.net.total },
              ...p.net.items.map((x) => ({ label: `   ${x.label} (من غير الكوميشن)`, amount: x.amount })),
            ],
            netWith,
          )
        }
      />
      {dues.map((d) => (
        <KpiCard
          key={d.key}
          privacyId={`${tag}-${d.key}`}
          label={d.label}
          value={formatEGP(d.amount)}
          icon={d.key === "company" ? "contractors" : d.key === "partners" ? "partners" : d.key === "drivers" ? "salaries" : "suppliers"}
          sub="لسه متدفعش"
          onClick={() => open(d.label, d.items, d.amount)}
        />
      ))}
    </div>
  );
}
