import { useCallback, useEffect, useState } from "react";
import type { PartySheet } from "../../api/client";
import PartySheetView from "../../components/PartySheetView";
import { Select } from "../../components/Field";
import { api, appApi, Deletable, DriversView, SuppliersView } from "../../api/client";
import { Button, ErrorBox, Loading, PageHeader, Panel, Pill } from "../../components/ui";
import { Labeled, TextInput } from "../../components/Field";
import { PrintButtons, PrintHeader, PrintSignoff } from "../../components/Print";
import ConfirmDelete from "../../components/ConfirmDelete";
import { Fact, MoneyTable, PartySheetTab, TrashButton } from "../../components/party";
import Modal from "../../components/Modal";
import MoneyEntry from "../../components/MoneyEntry";
import MonthCoverage, { ForMonthSelect } from "../../components/MonthCoverage";
import Icon from "../../components/Icon";
import { dateLabel, monthLabel, pounds } from "../../utils/format";

type Selected = NonNullable<SuppliersView["selected"]>;
export type Tab = "full" | "statement" | "equipment" | "sheet" | "deductions" | "payments";

/** كشف الحساب: one "up to today" sentence + one row per month. Nothing about clients or margins. */
function Statement({ s }: { s: Selected }) {
  const t = s.totals;
  return (
    <div>
      <div className="px-4 py-3.5 text-[15px] leading-loose">
        لحد النهارده: من السركي ليه <b>{pounds(t.fromSarkiPt)}</b> — دفعنا عنه <b className="text-tax">{pounds(t.deductionsPt)}</b> — اتصرف له <b className="text-in">{pounds(t.paidPt)}</b> —{" "}
        <b>
          يبقى الباقي له <span className={t.remainingPt > 0 ? "text-out" : "text-in"}>{pounds(t.remainingPt)}</span>
        </b>
      </div>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>الشهر</th>
              <th className="n">من السركي</th>
              <th className="n">دفعنا عنه</th>
              <th className="n">اتصرف له عن الشهر ده</th>
              <th className="n">باقي الشهر</th>
              <th className="n">الباقي لحد آخر الشهر</th>
            </tr>
          </thead>
          <tbody>
            {s.rows.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center text-muted py-6">
                  لسه مفيش حساب.
                </td>
              </tr>
            )}
            {s.rows.map((r) => (
              <tr key={r.month}>
                <td>{monthLabel(r.month)}</td>
                <td className="n">{pounds(r.fromSarkiPt)}</td>
                <td className="n">{pounds(r.deductionsPt)}</td>
                <td className="n">{pounds(r.paidPt)}</td>
                <td className="n">{pounds(r.monthBalancePt)}</td>
                <td className={`n font-bold ${r.runningBalancePt > 0 ? "text-out" : ""}`}>{pounds(r.runningBalancePt)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>الإجمالي</td>
              <td className="n">{pounds(t.fromSarkiPt)}</td>
              <td className="n">{pounds(t.deductionsPt)}</td>
              <td className="n">{pounds(t.paidPt)}</td>
              <td />
              <td className="n">{pounds(t.remainingPt)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {s.byEquipment.length > 1 && (
        <>
          <div className="px-4 pt-4 pb-2 font-display font-bold text-[15px]">حسب المعدة</div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>المعدة</th>
                  <th className="n">من السركي</th>
                  <th className="n">دفعنا عنه</th>
                  <th className="n">اتصرف له</th>
                  <th className="n">الباقي</th>
                </tr>
              </thead>
              <tbody>
                {s.byEquipment.map((e) => (
                  <tr key={e.equipmentId ?? "none"}>
                    <td className={e.equipmentId == null ? "text-muted" : "font-bold"}>{e.name}</td>
                    <td className="n">{pounds(e.fromSarkiPt)}</td>
                    <td className="n">{pounds(e.deductionsPt)}</td>
                    <td className="n">{pounds(e.paidPt)}</td>
                    <td className="n font-bold">{pounds(e.remainingPt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** رسالة واتساب لصاحب المعدة: الحساب لحد النهارده وآخر دفعة وشغل الشهر. */
export function supplierSummaryText(s: Selected, month?: string, sheets: PartySheet[] = []) {
  const t = s.totals;
  const last = [...s.payments].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const lines = [
    `أهلاً ${s.supplier.name}،`,
    `حسابك لحد النهارده (${dateLabel(new Date().toLocaleDateString("en-CA"))}):`,
    `• من السركي: ${pounds(t.fromSarkiPt)}`,
    `• دفعنا عنك: ${pounds(t.deductionsPt)}`,
    `• اتصرف لك: ${pounds(t.paidPt)}`,
    `• الباقي لك: ${pounds(t.remainingPt)}`,
  ];
  if (last) lines.push(`آخر دفعة: ${pounds(last.amountPt)} يوم ${dateLabel(last.date)}`);
  if (month && sheets.length) {
    lines.push(`شغل ${monthLabel(month)}:`);
    for (const sh of sheets) {
      const worked = sh.days.filter((d) => d.entered && !d.isDayOff);
      lines.push(`• ${sh.equipmentName}: ${worked.length} يوم — ${pounds(worked.reduce((a, d) => a + d.totalPt, 0))}`);
    }
  }
  lines.push("والملف بالتفاصيل كلها (التصفية والسركي) مبعوت PDF.");
  return lines.join("\n");
}

/** الملف الكامل: التصفية + الدفعات + الخصومات + سركي كل معدة في الشهر — PDF واحد يتبعت لصاحب المعدة. */
function FullFile({ s, initialMonth }: { s: Selected; initialMonth?: string }) {
  const months = [...new Set(s.contracts.flatMap((c) => c.months))].sort();
  const [month, setMonth] = useState<string | undefined>(initialMonth && months.includes(initialMonth) ? initialMonth : months[months.length - 1]);
  const [sheets, setSheets] = useState<PartySheet[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!month) return setSheets([]);
    Promise.all(s.contracts.filter((c) => c.months.includes(month)).map((c) => api.partySheet(c.id, month, "supplier"))).then(setSheets, (e) => setError(e.message));
  }, [month, s]);
  const payments = [...s.payments].sort((a, b) => (a.date < b.date ? 1 : -1));
  const deductions = [...s.deductions].sort((a, b) => (a.date < b.date ? 1 : -1));
  return (
    <div>
      <div className="no-print flex flex-wrap items-end gap-2.5 px-4 py-3 border-b border-line bg-surface-2">
        {months.length > 0 && (
          <Labeled label="السركي بتاع شهر">
            <Select value={month} onChange={(e) => setMonth(e.target.value)}>
              {[...months].reverse().map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          </Labeled>
        )}
        <PrintButtons pdfName={`ملف ${s.supplier.name}${month ? ` ${monthLabel(month)}` : ""}`} />
        <Button onClick={() => appApi.whatsapp(s.supplier.phone, supplierSummaryText(s, month, sheets))}>واتساب{s.supplier.phone ? "" : " (اختار الرقم)"}</Button>
        <span className="text-xs text-muted self-center">كل حاجة تخص صاحب المعدة في ملف واحد — من غير أي حاجة عن الشركة أو ربحنا. اعمل PDF وابعته على الواتساب.</span>
      </div>
      {error && <ErrorBox message={error} />}
      <div data-print-page>
      <Statement s={s} />
      <div className="px-4 pt-4 pb-2 font-display font-bold text-[15px]">الفلوس اللي اتصرفت له</div>
      <SimpleMoney rows={payments} empty="لسه متصرفلوش فلوس." />
      <div className="px-4 pt-4 pb-2 font-display font-bold text-[15px]">حاجات دفعناها عنه (بتتخصم من حسابه)</div>
      <SimpleMoney rows={deductions} empty="مفيش خصومات." />
      <PrintSignoff others={["توقيع صاحب المعدة"]} />
      </div>
      {sheets.map((sh, i) => (
        <div key={i} style={{ breakBefore: "page" }}>
          <PartySheetView sheet={sh} partyLabel="صاحب المعدة" signLabel="توقيع صاحب المعدة" />
        </div>
      ))}
    </div>
  );
}

function SimpleMoney({ rows, empty }: { rows: { id: number; date: string; amountPt: number; note: string | null }[]; empty: string }) {
  if (!rows.length) return <div className="px-4 pb-3 text-muted text-sm">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>البيان</th>
            <th className="n">المبلغ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{dateLabel(r.date)}</td>
              <td>{r.note ?? ""}</td>
              <td className="n">{pounds(r.amountPt)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>الإجمالي</td>
            <td className="n">{pounds(rows.reduce((a, r) => a + r.amountPt, 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** السواقين اللي على معدات صاحب المعدة ده — ولو حد فيهم لسه ليه مرتب، يتخصم منه قبل ما ندفعله الباقي. */
function DriversNote({ supplierId }: { supplierId: number }) {
  const [list, setList] = useState<DriversView["drivers"]>([]);
  useEffect(() => {
    api.drivers().then((v) => setList(v.drivers.filter((d) => d.supplierId === supplierId)), () => {});
  }, [supplierId]);
  if (!list.length) return null;
  const owed = list.filter((d) => d.remainingPt > 0);
  return (
    <div className="px-4 py-3 border-t border-line text-sm leading-relaxed">
      <b>السواقين على معداته:</b> {list.map((d) => `${d.name}${d.equipmentName ? ` (${d.equipmentName})` : ""}`).join("، ")} — أي فلوس بنديها لسواق منهم بتتخصم من الحساب ده لوحدها.
      {owed.length > 0 && (
        <div className="no-print mt-1 text-out font-semibold">
          لسه لينا ندفع: {owed.map((d) => `${d.name} ${pounds(d.remainingPt)}`).join("، ")} — دي هتتخصم من صاحب المعدة أول ما تدفعها للسواق، فخد بالك قبل ما تدفعله الباقي كله.
        </div>
      )}
    </div>
  );
}

/** ملاحظة الدفعة + "عن شهر كذا" لو اتحدد */
const withMonth = <T extends { note: string | null; forMonth: string | null }>(rows: T[]) =>
  rows.map((r) => ({ ...r, note: r.forMonth ? `${r.note ? `${r.note} — ` : ""}عن ${monthLabel(r.forMonth)}` : r.note }));

function SupplierPayment({ s, contractChoices, onSaved }: { s: Selected; contractChoices: { id: number; label: string }[]; onSaved: () => void }) {
  const [forMonth, setForMonth] = useState("");
  return (
    <MoneyEntry
      direction="out"
      title="دفعة لصاحب المعدة — اختار عن أنهي شهر، أو سيبها تلقائي تسدد أقدم شهر"
      contracts={contractChoices}
      notePlaceholder="كاش / تحويل / شيك رقم ..."
      saveLabel="حفظ الدفعة"
      extra={<ForMonthSelect months={s.byMonth.months} value={forMonth} onChange={setForMonth} />}
      onSave={async (x) => {
        await api.supplierPayment({
          supplierId: s.supplier.id,
          contractId: x.contractId,
          date: x.date,
          amountPt: x.amountPt,
          note: x.note || undefined,
          forMonth: forMonth || null,
          confirmNegative: x.confirmNegative,
          ...x.money,
        });
        setForMonth("");
        onSaved();
      }}
    />
  );
}

function EquipmentForm({ supplierId, initial, onClose, onSaved }: { supplierId: number; initial?: Selected["equipment"][number]; onClose: () => void; onSaved: () => void }) {
  // اسم المعدة بس — الموقع واليومية بيتغيروا كل شوية، فمكانهم العقد والسركي.
  const [name, setName] = useState(initial?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    try {
      if (initial) await api.updateEquipment({ id: initial.id, name });
      else await api.createEquipment({ supplierId, name });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal
      title={initial ? "تعديل المعدة" : "معدة جديدة"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>إلغاء</Button>
          <Button primary onClick={save}>
            حفظ
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap gap-3 items-end">
        <Labeled label="اسم المعدة">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} className="w-56" autoFocus />
        </Labeled>
      </div>
      <p className="mt-2 text-xs text-muted">الموقع واليومية بيتكتبوا في العقد والسركي (بيتغيروا كل شوية).</p>
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
    </Modal>
  );
}

function SupplierForm({ initial, onClose, onSaved }: { initial?: { id: number; name: string; phone: string | null }; onClose: () => void; onSaved: (id: number) => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    try {
      if (initial) {
        await api.updateSupplier(initial.id, name, phone.trim() || null);
        onSaved(initial.id);
      } else onSaved(await api.createSupplier(name, phone.trim() || undefined));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal
      title={initial ? "تعديل صاحب المعدة" : "صاحب معدة جديد"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>إلغاء</Button>
          <Button primary onClick={save}>
            حفظ
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap gap-3 items-end">
        <Labeled label="الاسم">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} className="w-60" autoFocus />
        </Labeled>
        <Labeled label="التليفون">
          <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} className="w-40" />
        </Labeled>
      </div>
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
    </Modal>
  );
}

export default function Suppliers({ initialId, initialTab, initialMonth }: { initialId?: number; initialTab?: Tab; initialMonth?: string } = {}) {
  const [supplierId, setSupplierId] = useState<number | undefined>(initialId);
  const [v, setV] = useState<SuppliersView | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab ?? "statement");
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<null | "newSupplier" | "editSupplier" | "newEquipment" | { equipment: Selected["equipment"][number] }>(null);
  const [deleting, setDeleting] = useState<{ entity: Deletable; id: number } | null>(null);

  const load = useCallback(() => {
    api.suppliers(supplierId).then(setV, (e) => setError(e.message));
  }, [supplierId]);
  useEffect(load, [load]);

  if (!v) return error ? <ErrorBox message={error} /> : <Loading />;
  const s = v.selected;
  const contractChoices = (s?.contracts ?? []).map((c) => ({ id: c.id, label: `${c.code} — ${c.equipment}` }));

  function exportStatement() {
    if (!s) return;
    appApi.exportExcel(`تصفية ${s.supplier.name}`, [
      {
        title: "كشف الحساب",
        columns: [
          { header: "الشهر", key: "month", width: 16 },
          { header: "من السركي", key: "fromSarkiPt", money: true },
          { header: "دفعنا عنه", key: "deductionsPt", money: true },
          { header: "اتصرف له", key: "paidPt", money: true },
          { header: "باقي الشهر", key: "monthBalancePt", money: true },
          { header: "الباقي لحد آخر الشهر", key: "runningBalancePt", money: true, width: 22 },
        ],
        rows: s.rows.map((r) => ({ ...r, month: monthLabel(r.month) })),
        totals: { month: "الإجمالي", fromSarkiPt: s.totals.fromSarkiPt, deductionsPt: s.totals.deductionsPt, paidPt: s.totals.paidPt, runningBalancePt: s.totals.remainingPt },
      },
      {
        title: "الدفعات",
        columns: [
          { header: "التاريخ", key: "date" },
          { header: "ملاحظة", key: "note", width: 30 },
          { header: "المبلغ", key: "amountPt", money: true },
        ],
        rows: s.payments.map((p) => ({ date: p.date, note: p.note ?? "", amountPt: p.amountPt })),
      },
      {
        title: "الخصومات",
        columns: [
          { header: "التاريخ", key: "date" },
          { header: "البيان", key: "note", width: 30 },
          { header: "المبلغ", key: "amountPt", money: true },
        ],
        rows: s.deductions.map((d) => ({ date: d.date, note: d.note ?? "", amountPt: d.amountPt })),
      },
    ]);
  }

  const tabs: [Tab, string][] = [
    ["statement", "التصفية"],
    ["full", "الملف الكامل"],
    ["sheet", "السركي"],
    ["payments", "اديله فلوس"],
    ["deductions", "الخصومات"],
    ["equipment", "معداته"],
  ];

  return (
    <div className="grid gap-5">
      <div className={s && tab === "sheet" ? "no-print" : ""}>
        <PageHeader title="أصحاب المعدات" subtitle="اللي بنأجر منهم المعدات — من غير ضريبة">
          <Button onClick={() => setForm("newSupplier")}>+ صاحب معدة</Button>
        </PageHeader>
      </div>
      {error && <ErrorBox message={error} />}

      {!s ? (
        <Panel>
          <div className="px-4 py-14 text-center grid gap-3 justify-items-center">
            <div className="text-muted">لسه مفيش أصحاب معدات. ضيف أول واحد، أو اعمل عقد جديد من صفحة السركي وهو هيتضاف لوحده.</div>
            <Button primary onClick={() => setForm("newSupplier")}>
              + صاحب معدة
            </Button>
          </div>
        </Panel>
      ) : supplierId === undefined ? (
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
          {v.list.map((x) => (
            <button key={x.id} onClick={() => (setSupplierId(x.id), setTab("statement"))} className="text-start grid gap-1 rounded-card border border-line bg-surface px-4 py-3.5 hover:border-amber shadow-card">
              <b className="text-[16px]">{x.name}</b>
              <small className="text-muted">
                {x.equipmentCount === 1 ? "معدة واحدة" : `${x.equipmentCount} معدات`}
                {x.phone ? ` · ${x.phone}` : ""}
              </small>
              <span className={`font-extrabold num text-lg ${x.remainingPt > 0 ? "text-out" : "text-in"}`}>باقي له {pounds(x.remainingPt)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="no-print">
            <button className="font-bold text-amber-deep hover:underline" onClick={() => setSupplierId(undefined)}>
              ‹ كل أصحاب المعدات
            </button>
          </div>

          <Panel
            noPrintHead={tab === "sheet"}
            title={s.supplier.name}
            actions={
              <>
                <PrintButtons pdfName={`تصفية ${s.supplier.name}`} />
                <Button onClick={exportStatement}>Excel</Button>
                <Button onClick={() => setForm("editSupplier")}>تعديل</Button>
                <Button danger title="حذف صاحب المعدة" onClick={() => setDeleting({ entity: "suppliers", id: s.supplier.id })}>
                  <Icon name="trash" className="w-4 h-4" />
                </Button>
              </>
            }
          >
            {tab !== "sheet" && <PrintHeader title={`تصفية صاحب المعدة — ${s.supplier.name}`} subtitle={dateLabel(new Date().toLocaleDateString("en-CA"))} />}
            <div className={`grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] border-b border-line ${tab === "sheet" ? "no-print" : ""}`}>
              <Fact label="إجمالي المستحق له">{pounds(s.totals.fromSarkiPt)}</Fact>
              <Fact label="خصومات (دفعناها عنه)" tone="text-tax">
                {pounds(s.totals.deductionsPt)}
              </Fact>
              <Fact label="اتدفع له" tone="text-in">
                {pounds(s.totals.paidPt)}
              </Fact>
              <Fact label="الباقي له" tone={s.totals.remainingPt > 0 ? "text-out" : "text-in"}>
                {pounds(s.totals.remainingPt)}
              </Fact>
            </div>
            <div className="no-print flex gap-1 border-b border-line px-3 overflow-x-auto">
              {tabs.map(([id, label]) => (
                <button key={id} onClick={() => setTab(id)} className={`px-3 py-2.5 font-bold border-b-[3px] whitespace-nowrap ${tab === id ? "border-amber text-fg" : "border-transparent text-muted"}`}>
                  {label}
                </button>
              ))}
            </div>

            {tab === "full" && <FullFile key={s.supplier.id} s={s} initialMonth={initialMonth} />}

            {tab === "statement" && (
              <>
                <Statement s={s} />
                <DriversNote supplierId={s.supplier.id} />
                <MonthCoverage months={s.byMonth.months} advancePt={s.byMonth.advancePt} dueLabel="له من السركي" paidLabel="خد منها" />
                <PrintSignoff others={["توقيع صاحب المعدة"]} />
                <div className="no-print text-xs text-muted px-4 py-2.5 border-t border-line">ده اللي بيتطبع لصاحب المعدة — مفيهوش أي حاجة عن الشركة أو ربحنا.</div>
              </>
            )}

            {tab === "equipment" && (
              <>
                <div className="no-print px-4 py-3 border-b border-line">
                  <Button onClick={() => setForm("newEquipment")}>+ معدة</Button>
                </div>
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>المعدة</th>
                        <th>الحالة</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {s.equipment.length === 0 && (
                        <tr>
                          <td colSpan={3} className="text-center text-muted py-6">
                            مفيش معدات متسجلة.
                          </td>
                        </tr>
                      )}
                      {s.equipment.map((e) => (
                        <tr key={e.id}>
                          <td>
                            <b>{e.name}</b>
                          </td>
                          <td>{e.working ? <Pill tone="in">شغالة</Pill> : <Pill>فاضية</Pill>}</td>
                          <td className="text-end whitespace-nowrap">
                            <button className="no-print text-xs font-bold text-amber-deep hover:underline me-3" onClick={() => setForm({ equipment: e })}>
                              تعديل
                            </button>
                            <TrashButton title="حذف المعدة" onClick={() => setDeleting({ entity: "equipment", id: e.id })} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {tab === "sheet" && <PartySheetTab key={s.supplier.id} contracts={s.contracts} side="supplier" partyName={s.supplier.name} />}

            {tab === "deductions" && (
              <>
                <MoneyEntry
                  direction="out"
                  key={`d-${s.supplier.id}`}
                  title="حاجة دفعناها عنه (بتتخصم من حسابه)"
                  contracts={contractChoices}
                  noteRequired
                  notePlaceholder="سولار / قطع غيار / ..."
                  saveLabel="حفظ الخصم"
                  onSave={async (x) => {
                    await api.supplierDeduction({ supplierId: s.supplier.id, contractId: x.contractId, date: x.date, amountPt: x.amountPt, note: x.note, confirmNegative: x.confirmNegative, ...x.money });
                    load();
                  }}
                />
                <MoneyTable rows={s.deductions} noteHeader="البيان" contracts={s.contracts} onDelete={(id) => setDeleting({ entity: "supplier_deductions", id })} />
              </>
            )}

            {tab === "payments" && (
              <>
                <SupplierPayment key={`p-${s.supplier.id}`} s={s} contractChoices={contractChoices} onSaved={load} />
                <MonthCoverage months={s.byMonth.months} advancePt={s.byMonth.advancePt} dueLabel="له من السركي" paidLabel="خد منها" />
                <MoneyTable rows={withMonth(s.payments)} noteHeader="ملاحظة" contracts={s.contracts} onDelete={(id) => setDeleting({ entity: "supplier_payments", id })} />
              </>
            )}
          </Panel>
        </div>
      )}

      {(form === "newSupplier" || (form === "editSupplier" && s)) && (
        <SupplierForm
          initial={form === "editSupplier" ? s!.supplier : undefined}
          onClose={() => setForm(null)}
          onSaved={(id) => {
            setSupplierId(id);
            load();
          }}
        />
      )}
      {s && (form === "newEquipment" || (form && typeof form === "object")) && (
        <EquipmentForm supplierId={s.supplier.id} initial={typeof form === "object" && form ? form.equipment : undefined} onClose={() => setForm(null)} onSaved={load} />
      )}
      {deleting && (
        <ConfirmDelete
          entity={deleting.entity}
          id={deleting.id}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            if (deleting.entity === "suppliers") setSupplierId(undefined);
            load();
          }}
        />
      )}
    </div>
  );
}
