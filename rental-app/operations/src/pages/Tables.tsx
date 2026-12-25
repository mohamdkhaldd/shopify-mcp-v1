import { useEffect, useMemo, useState } from "react";
import MaintenanceTable from "./MaintenanceTable";
import { createPortal } from "react-dom";
import { EquipmentTableData, PartnerTableData, equipmentApi, partnersApi, tablesApi } from "../api/client";
import MonthPicker from "../components/equipment/MonthPicker";
import { RevealPassword } from "../components/Privacy";
import { PackageShell, Page } from "./equipment/PartnerPackage";
import { currentMonthKey, monthLabel } from "../utils/months";
import { person } from "../person";

// الجداول: اختار معدة أو شريك وآخر شهر والمدة (٣ / ٦ / سنة)، يطلعلك جدول
// شهر بشهر. الكوميشن مخفي — بيظهر على الشاشة بس بباسورد الشركة، والطباعة
// ديمًا من غير كوميشن (ده اللي الشركاء بيشوفوه).
const n = (v: number) => (Math.abs(v) < 0.5 ? "—" : Math.round(v).toLocaleString("en-US"));
const SPANS = [
  { v: "3", label: "٣ شهور" },
  { v: "6", label: "٦ شهور" },
  { v: "12", label: "سنة (١٢ شهر)" },
  { v: "year", label: "من أول السنة" },
];

function monthsFor(end: string, span: string) {
  const [y, m] = end.split("-").map(Number);
  const count = span === "year" ? m : Number(span);
  return Array.from({ length: count }, (_, i) => {
    const t = y * 12 + (m - 1) - (count - 1 - i);
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
}
const monthName = (m: string) => `${monthLabel(m)} ${m.slice(0, 4)}`;

export function EquipmentTableView({ data, showCommission, compact = false }: { data: EquipmentTableData; showCommission: boolean; compact?: boolean }) {
  const th = `border border-slate-300 px-1.5 ${compact ? "py-1 text-[10px]" : "py-1.5 text-xs"} font-bold text-slate-700 bg-slate-50 text-center`;
  const td = `border border-slate-200 px-1.5 ${compact ? "py-1 text-[10px]" : "py-1.5 text-xs"} text-center tabular-nums`;
  const hid = showCommission ? "" : "hidden";
  const t = data.totals;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse min-w-[760px]">
        <thead>
          <tr>
            <th rowSpan={2} className={th}>م</th>
            <th rowSpan={2} className={th}>الشهر</th>
            <th colSpan={3} className={th}>الإيراد</th>
            <th colSpan={data.groups.length + 1} className={th}>المصروفات</th>
            <th rowSpan={2} className={`${th} bg-slate-100`}>صافي الربح</th>
            <th colSpan={2} className={`${th} no-print bg-amber-50 ${hid}`}>للشركة بس</th>
          </tr>
          <tr>
            <th className={th}>موقع</th>
            <th className={th}>سوق</th>
            <th className={`${th} bg-slate-100`}>الإجمالي</th>
            {data.groups.map((g) => (
              <th key={g.key} className={th}>{g.label}</th>
            ))}
            <th className={`${th} bg-slate-100`}>الإجمالي</th>
            <th className={`${th} no-print bg-amber-50 ${hid}`}>كوميشن {person()}</th>
            <th className={`${th} no-print bg-amber-50 ${hid}`}>الصافي بالكوميشن</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={r.month}>
              <td className={td}>{i + 1}</td>
              <td className={`${td} whitespace-nowrap font-semibold`}>{monthName(r.month)}</td>
              <td className={td}>{n(r.site)}</td>
              <td className={td}>{n(r.market)}</td>
              <td className={`${td} font-bold bg-slate-50`}>{n(r.income)}</td>
              {data.groups.map((g) => (
                <td key={g.key} className={td}>{n(r.groups[g.key])}</td>
              ))}
              <td className={`${td} font-bold bg-slate-50`}>{n(r.expenses)}</td>
              <td className={`${td} font-extrabold bg-slate-100 ${r.net < 0 ? "text-rose-600" : ""}`}>{n(r.net)}</td>
              <td className={`${td} no-print bg-amber-50/60 ${hid}`}>{n(r.commission)}</td>
              <td className={`${td} no-print bg-amber-50/60 font-bold ${hid}`}>{n(r.netWith)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-extrabold">
            <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
            <td className={`${td} bg-slate-100`}>{n(t.site)}</td>
            <td className={`${td} bg-slate-100`}>{n(t.market)}</td>
            <td className={`${td} bg-slate-200`}>{n(t.income)}</td>
            {data.groups.map((g) => (
              <td key={g.key} className={`${td} bg-slate-100`}>{n(t.groups[g.key])}</td>
            ))}
            <td className={`${td} bg-slate-200`}>{n(t.expenses)}</td>
            <td className={`${td} bg-slate-200 ${t.net < 0 ? "text-rose-600" : ""}`}>{n(t.net)}</td>
            <td className={`${td} no-print bg-amber-100 ${hid}`}>{n(t.commission)}</td>
            <td className={`${td} no-print bg-amber-100 ${hid}`}>{n(t.netWith)}</td>
          </tr>
        </tfoot>
      </table>
      {data.shares.length > 0 && (
        <div className={`mt-2 ${compact ? "text-[10px]" : "text-xs"} text-slate-600`}>
          توزيع صافي الربح ({n(t.net)}):{" "}
          {data.shares.map((s) => `${s.name} ${s.percentage}% = ${n((t.net * s.percentage) / 100)}`).join(" — ")}
        </div>
      )}
    </div>
  );
}

function PartnerTableView({ data, compact = false }: { data: PartnerTableData; compact?: boolean }) {
  const th = `border border-slate-300 px-2 ${compact ? "py-1 text-[11px]" : "py-1.5 text-xs"} font-bold text-slate-700 bg-slate-50 text-center`;
  const td = `border border-slate-200 px-2 ${compact ? "py-1 text-[11px]" : "py-1.5 text-xs"} text-center tabular-nums`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={th}>م</th>
            <th className={th}>الشهر</th>
            {data.equipment.map((e) => (
              <th key={e.id} className={th}>
                {e.name}
                <div className="font-normal text-slate-500">{e.percentage}%</div>
              </th>
            ))}
            <th className={`${th} bg-slate-100`}>الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={r.month}>
              <td className={td}>{i + 1}</td>
              <td className={`${td} whitespace-nowrap font-semibold`}>{monthName(r.month)}</td>
              {data.equipment.map((e) => (
                <td key={e.id} className={`${td} ${r.by[e.id] < 0 ? "text-rose-600" : ""}`}>{n(r.by[e.id])}</td>
              ))}
              <td className={`${td} font-extrabold bg-slate-50`}>{n(r.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-extrabold">
            <td colSpan={2} className={`${td} bg-slate-100`}>الإجمالي</td>
            {data.equipment.map((e) => (
              <td key={e.id} className={`${td} bg-slate-100`}>{n(data.totals.by[e.id])}</td>
            ))}
            <td className={`${td} bg-slate-200`}>{n(data.totals.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function Tables() {
  const [kind, setKind] = useState<"equipment" | "partner" | "maintenance">("equipment");
  const [equipment, setEquipment] = useState<{ id: number; name: string }[]>([]);
  const [partners, setPartners] = useState<{ id: number; name: string }[]>([]);
  const [eqId, setEqId] = useState<number | null>(null);
  const [pId, setPId] = useState<number | null>(null);
  const [end, setEnd] = useState(currentMonthKey());
  const [span, setSpan] = useState("6");
  const [eqData, setEqData] = useState<EquipmentTableData | null>(null);
  const [pData, setPData] = useState<PartnerTableData | null>(null);
  const [showCommission, setShowCommission] = useState(false);
  const [asking, setAsking] = useState(false);
  const [printing, setPrinting] = useState(false);
  const months = useMemo(() => monthsFor(end, span), [end, span]);

  useEffect(() => {
    equipmentApi.list().then((l) => {
      setEquipment(l);
      setEqId((x) => x ?? l[0]?.id ?? null);
    });
    partnersApi.list().then((l) => {
      setPartners(l);
      setPId((x) => x ?? l[0]?.id ?? null);
    });
  }, []);
  useEffect(() => {
    if (kind === "equipment" && eqId) tablesApi.equipment(eqId, months).then(setEqData);
    if (kind === "partner" && pId) tablesApi.partner(pId, months).then(setPData);
  }, [kind, eqId, pId, months]);

  const period = `${monthName(months[0])} — ${monthName(months[months.length - 1])}`;
  const sel = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white";

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">الجداول</h1>
          <p className="text-sm text-slate-500 mt-1">ملخص المعدة أو الشريك شهر بشهر. الطباعة بتطلع من غير كوميشن.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full bg-white shadow-card p-1">
            {(
              [
                ["equipment", "جدول معدة"],
                ["partner", "جدول شريك"],
                ["maintenance", "الصيانة الدورية"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${kind === k ? "bg-primary text-white" : "text-slate-600"}`}>
                {label}
              </button>
            ))}
          </div>
          {kind !== "maintenance" && (
          <>
          {kind === "equipment" ? (
            <select value={eqId ?? ""} onChange={(e) => setEqId(Number(e.target.value))} className={sel}>
              {equipment.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          ) : (
            <select value={pId ?? ""} onChange={(e) => setPId(Number(e.target.value))} className={sel}>
              {partners.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          )}
          <select value={span} onChange={(e) => setSpan(e.target.value)} className={sel} aria-label="المدة">
            {SPANS.map((s) => (
              <option key={s.v} value={s.v}>{s.label}</option>
            ))}
          </select>
          <span className="text-xs text-slate-500">لحد</span>
          <MonthPicker month={end} onChange={setEnd} />
          </>
          )}
        </div>
      </div>

      {kind === "maintenance" ? (
        <MaintenanceTable equipment={equipment} />
      ) : (
      <>

      <div className="no-print flex flex-wrap items-center gap-2">
        {kind === "equipment" && (
          <button
            onClick={() => (showCommission ? setShowCommission(false) : setAsking(true))}
            className="rounded-xl px-4 py-2 text-sm font-semibold bg-white text-slate-700 shadow-card hover:bg-slate-50"
          >
            {showCommission ? "اخفي الكوميشن" : "اظهر الكوميشن (باسورد)"}
          </button>
        )}
        <button onClick={() => setPrinting(true)} className="rounded-xl px-4 py-2 text-sm font-semibold bg-primary text-white hover:bg-primary-dark">
          {kind === "equipment" ? "طباعة / PDF" : "طباعة جداول الشريك / PDF"}
        </button>
        <span className="text-xs text-slate-400">{period}</span>
      </div>

      <div className="bg-white rounded-card shadow-card p-4">
        {kind === "equipment" ? (
          eqData ? (
            <>
              <div className="font-bold text-slate-800 mb-2">{eqData.equipment.name}</div>
              <EquipmentTableView data={eqData} showCommission={showCommission} />
            </>
          ) : (
            <div className="text-sm text-slate-400">{equipment.length ? "جاري الحساب…" : "مفيش معدات."}</div>
          )
        ) : pData ? (
          <>
            <div className="font-bold text-slate-800 mb-2">نصيب {pData.partner.name} من كل معدة</div>
            {pData.equipment.length ? <PartnerTableView data={pData} /> : <div className="text-sm text-slate-400">الشريك ده مالوش نسب في معدات.</div>}
          </>
        ) : (
          <div className="text-sm text-slate-400">{partners.length ? "جاري الحساب…" : "مفيش شركاء."}</div>
        )}
      </div>

      </>
      )}

      {asking &&
        createPortal(
          <RevealPassword
            onOk={() => {
              setShowCommission(true);
              setAsking(false);
            }}
            onClose={() => setAsking(false)}
          />,
          document.body,
        )}

      {printing && kind === "equipment" && eqData && (
        <PackageShell title={`جدول ${eqData.equipment.name}`} subtitle={period} fileName={`جدول ${eqData.equipment.name} - ${period}`} ready onClose={() => setPrinting(false)}>
          <Page title="ملخص شهر بشهر" heading={eqData.equipment.name} month={months[months.length - 1]}>
            <div className="text-xs text-slate-500 mb-2">{period}</div>
            <EquipmentTableView data={eqData} showCommission={false} compact />
          </Page>
        </PackageShell>
      )}
      {printing && kind === "partner" && pData && (
        <PackageShell title={`جداول ${pData.partner.name}`} subtitle={period} fileName={`جداول ${pData.partner.name} - ${period}`} ready onClose={() => setPrinting(false)}>
          {pData.equipment.map((e) => (
            <Page key={e.id} title={`${e.name} — نسبة ${e.percentage}%`} heading={`الشريك ${pData.partner.name}`} month={months[months.length - 1]}>
              <div className="text-xs text-slate-500 mb-2">{period}</div>
              <EquipmentTableView data={e.table} showCommission={false} compact />
            </Page>
          ))}
          <Page title="الملخص — نصيبه من كل معدة" heading={`الشريك ${pData.partner.name}`} month={months[months.length - 1]}>
            <div className="text-xs text-slate-500 mb-2">{period}</div>
            <PartnerTableView data={pData} compact />
          </Page>
        </PackageShell>
      )}
    </div>
  );
}
