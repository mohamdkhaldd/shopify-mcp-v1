import { useEffect, useState } from "react";
import { DriverAttendance, payrollApi } from "../../api/client";
import { monthLabel } from "../../utils/months";

const STATUS = {
  worked: { label: "اشتغل", short: "ش", cls: "bg-primary text-white" },
  leave: { label: "إجازة مدفوعة", short: "م", cls: "bg-sky-500 text-white" },
  off: { label: "المعدة مشتغلتش", short: "ع", cls: "bg-amber-500 text-white" },
  absent: { label: "غايب / مش متسجل", short: "غ", cls: "bg-rose-500 text-white" },
} as const;

const counts = (t: DriverAttendance["totals"]) => ({ worked: t.worked, leave: t.leave, off: t.off, absent: t.absent });

/**
 * حضور وغياب السواقين — بيتملي لوحده من السركي. من غير employeeId: جدول واحد
 * فيه كل السواقين؛ ومعاه: شيت سواق واحد جوه شيت مرتبه.
 */
export default function DriverAttendanceSheet({ month, employeeId }: { month: string; employeeId?: number }) {
  const [rows, setRows] = useState<DriverAttendance[]>([]);
  useEffect(() => {
    payrollApi.attendance(month).then(setRows);
  }, [month]);
  const list = employeeId == null ? rows : rows.filter((r) => r.id === employeeId);
  if (!list.length) return null;

  const legend = (t?: DriverAttendance["totals"]) => (
    <div className="flex flex-wrap gap-3 text-xs mb-3">
      {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={`inline-flex w-5 h-5 rounded items-center justify-center font-bold ${STATUS[k].cls}`}>{STATUS[k].short}</span>
          {STATUS[k].label}
          {t && <b>: {counts(t)[k]}</b>}
        </span>
      ))}
    </div>
  );

  if (employeeId != null) {
    const r = list[0];
    return (
      <div className="mt-5 pt-4 border-t border-slate-100">
        <div className="text-xs font-bold text-slate-500 mb-2">
          الحضور والغياب (من السركي) — {monthLabel(month)} · {r.totals.hours} ساعة{r.totals.overtime ? ` منهم ${r.totals.overtime} أوفر` : ""}
        </div>
        {legend(r.totals)}
        <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5">
          {r.days.map((d) => {
            const s = d.status ? STATUS[d.status] : null;
            return (
              <div
                key={d.date}
                title={[s?.label ?? "لسه", d.equipment, d.hours ? `${d.hours} ساعة` : ""].filter(Boolean).join(" — ")}
                className={`rounded-lg py-1.5 text-xs font-bold border text-center ${s ? `${s.cls} border-transparent` : "bg-white border-slate-200 text-slate-400"}`}
              >
                {Number(d.date.slice(-2))}
                {s && <span className="block text-[10px] font-semibold opacity-90">{s.short}</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-800 mb-1">حضور وغياب السواقين — {monthLabel(month)}</h2>
      <p className="text-xs text-slate-400 mb-3">بيتملي لوحده من السركي.</p>
      {legend()}
      <div className="overflow-x-auto">
        <table className="serki-table text-xs">
          <thead>
            <tr>
              <th className="py-1 text-start whitespace-nowrap">السواق</th>
              {list[0].days.map((d) => (
                <th key={d.date} className="py-1">{Number(d.date.slice(-2))}</th>
              ))}
              <th className="py-1">شغل</th>
              <th className="py-1">إجازة</th>
              <th className="py-1">غياب</th>
              <th className="py-1">ساعات</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                  <td className="py-1 font-semibold whitespace-nowrap">{r.name}</td>
                  {r.days.map((d) => (
                    <td key={d.date} title={d.status ? `${STATUS[d.status].label} ${d.equipment}` : ""} className={`py-1 text-center font-bold ${d.status ? STATUS[d.status].cls : ""}`}>
                      {d.status ? STATUS[d.status].short : ""}
                    </td>
                  ))}
                  <td className="py-1 text-center font-bold">{r.totals.worked}</td>
                  <td className="py-1 text-center">{r.totals.leave}</td>
                  <td className="py-1 text-center">{r.totals.absent}</td>
                  <td className="py-1 text-center">{r.totals.hours}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
