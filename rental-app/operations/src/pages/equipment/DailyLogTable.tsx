import { useEffect, useMemo, useState } from "react";
import { dailyLogsApi, equipmentApi } from "../../api/client";
import { DailyLog, DailyLogRole, WageType } from "../../api/types";
import { daysInMonth, weekdayLabel } from "../../utils/months";
import { formatEGP } from "../../utils/format";
import { useUndo } from "../../context/UndoContext";
import { person } from "../../person";
import { netWork } from "../../utils/workNet";
import { workHours } from "../../utils/workHours";
import Icon from "../../components/Icon";
import TimeBox, { fixEnd } from "./TimeBox";

interface Person {
  id: number;
  name: string;
  rate?: number;
  wage_type?: WageType;
}

interface DailyLogTableProps {
  equipmentId: number;
  month: string;
  role: DailyLogRole;
  shiftLabel: string;
  mode: "hours" | "fixed";
  people: Person[];
  mismatchedDates?: Set<string>;
  onChanged?: () => void;
}

// الساعات مشتركة بين السركي والمقاول لنفس المعدة واليوم والشيفت — لو يوم
// اتمسح من شيت، بيتمسح من التاني بردو (السيرفر بيعمل ده تلقائيًا)، فلازم
// نحفظ نسخة من الاتنين قبل المسح عشان Ctrl+Z يرجّعهم مع بعض بدل ما يرجّع
// نص الصورة.
const OTHER_HOURS_ROLE: Partial<Record<DailyLogRole, DailyLogRole>> = {
  driver: "contractor",
  contractor: "driver",
};

// شيت المقاول هو مصدر الأيام/الساعات/البيان/الموقع وعلامة "مشتغلش" (تدخل
// فيه، وشيت السركي بيتزامن معاه تلقائيًا زي مرايا) — السيرفر نفسه بيمنع
// السركي إنه يغيّر أي حاجة من دول، فالاتجاه واحد بس: مقاول ← سركي.
const MASTER_ROLE: DailyLogRole = "contractor";

interface RowDraft {
  id: number | null;
  person_name: string;
  actual_hours: string;
  base_hours: string;
  overtime_hours: string;
  day_rate: string;
  is_paid_leave: boolean;
  is_day_off: boolean;
  fixed_value: string;
  hassan_commission: string;
  note: string;
  site_name: string;
  overtime_rate: string;
  start_time: string;
  end_time: string;
  lunch: boolean;
  day_value: number;
  saving: boolean;
}

function emptyRow(): RowDraft {
  return {
    id: null,
    person_name: "",
    actual_hours: "",
    base_hours: "8",
    overtime_hours: "",
    day_rate: "",
    is_paid_leave: false,
    is_day_off: false,
    fixed_value: "",
    hassan_commission: "",
    note: "",
    site_name: "",
    overtime_rate: "",
    start_time: "",
    end_time: "",
    lunch: false,
    day_value: 0,
    saving: false,
  };
}

// عدد ساعات الأوفر تايم بيتحسب دايمًا من الفرق بين الساعات الفعلية والأساسية
// — الخانة دي مجرد طريقة تانية أسهل لملء "الساعات الفعلية" (أساسي + إضافي)
// بدل ما تجمعهم في دماغك، مش قيمة منفصلة متخزنة لوحدها.
function overtimeFromHours(actualHours: string, baseHours: string): string {
  const actual = Number(actualHours) || 0;
  const base = Number(baseHours) || 0;
  const overtime = actual - base;
  return overtime > 0 ? String(overtime) : "";
}

// خانة فاضية معناها "الساعات متكتبتش" (يوم عادي كامل) — مش صفر ساعة عمل،
// عشان محسوب القيمة يفضل يعتبرها يوم كامل لحد ما تتكتب فعلاً، مش يصفّرها.
function hoursOrNull(value: string): number | null {
  return value.trim() === "" ? null : Number(value) || 0;
}

// سعر ساعة الأوفر تايم بيتحفظ بس لو فيه أوفر تايم فعلاً في اليوم ده — لو
// فاضي، السيرفر بيحسبه اليومية ÷ الساعات الأساسية زي الأول.
function overtimeRateOrNull(row: { overtime_rate: string; overtime_hours: string; is_day_off: boolean }): number | null {
  if (row.is_day_off || !(Number(row.overtime_hours) > 0) || row.overtime_rate.trim() === "") return null;
  return Number(row.overtime_rate) || 0;
}

// بيقرا لستة أيام مكتوبة زي "3, 7, 15" أو مدى زي "14-31" أو خليط بينهم زي
// "1-5, 7-10" — كل جزء بعد الفاصلة إما رقم لوحده أو "من-لحد" فبيتحوّل
// لمجموعة أرقام أيام.
function parseDayNumbers(spec: string): Set<number> {
  const result = new Set<number>();
  const tokens = spec.split(/[,،]+/).map((s) => s.trim()).filter(Boolean);
  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const from = Number(rangeMatch[1]);
      const to = Number(rangeMatch[2]);
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      for (let n = lo; n <= hi; n++) result.add(n);
      continue;
    }
    for (const part of token.split(/\s+/).filter(Boolean)) {
      const n = Number(part);
      if (!Number.isNaN(n)) result.add(n);
    }
  }
  return result;
}

export default function DailyLogTable({
  equipmentId,
  month,
  role,
  shiftLabel,
  mode,
  people,
  mismatchedDates,
  onChanged,
}: DailyLogTableProps) {
  const dates = useMemo(() => daysInMonth(month), [month]);
  const [rows, setRows] = useState<Record<string, RowDraft>>({});
  const [loading, setLoading] = useState(true);

  const [bulkFrom, setBulkFrom] = useState("1");
  const [bulkTo, setBulkTo] = useState(String(dates.length));
  const [bulkPerson, setBulkPerson] = useState("");
  const [bulkRate, setBulkRate] = useState("");
  const [bulkBaseHours, setBulkBaseHours] = useState("8");
  const [bulkSite, setBulkSite] = useState("");
  const [bulkStart, setBulkStart] = useState("");
  const [bulkEnd, setBulkEnd] = useState("");
  const [bulkApplying, setBulkApplying] = useState(false);
  const [bulkClearing, setBulkClearing] = useState(false);
  const { pushUndo } = useUndo();

  const [otherEquipment, setOtherEquipment] = useState<{ id: number; name: string }[]>([]);
  const [copySourceId, setCopySourceId] = useState("");
  const [copying, setCopying] = useState(false);

  const [overtimeDays, setOvertimeDays] = useState("");
  const [overtimeValue, setOvertimeValue] = useState("");
  const [overtimeRateValue, setOvertimeRateValue] = useState("");
  const [applyingOvertime, setApplyingOvertime] = useState(false);

  useEffect(() => {
    if (mode !== "hours" || role !== MASTER_ROLE) return;
    equipmentApi.list().then((list) => setOtherEquipment(list.filter((eq) => eq.id !== equipmentId)));
  }, [mode, role, equipmentId]);

  const refresh = () =>
    dailyLogsApi.list(equipmentId, month, role, shiftLabel).then((logs) => {
      const byDate = new Map(logs.map((l) => [l.date, l]));
      const next: Record<string, RowDraft> = {};
      for (const date of dates) {
        const log = byDate.get(date);
        next[date] = log ? draftFromLog(log) : emptyRow();
      }
      setRows(next);
    });

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipmentId, month, role, shiftLabel]);

  useEffect(() => {
    setBulkFrom("1");
    setBulkTo(String(dates.length));
  }, [dates]);

  function draftFromLog(log: DailyLog): RowDraft {
    const actual_hours = log.actual_hours?.toString() ?? "";
    const base_hours = log.is_day_off ? "" : log.base_hours?.toString() ?? "8";
    return {
      id: log.id,
      person_name: log.person_name,
      actual_hours,
      base_hours,
      overtime_hours: overtimeFromHours(actual_hours, base_hours),
      day_rate: log.day_rate?.toString() ?? "",
      is_paid_leave: !!log.is_paid_leave,
      is_day_off: !!log.is_day_off,
      fixed_value: log.fixed_value?.toString() ?? "",
      hassan_commission: log.hassan_commission?.toString() ?? "",
      note: log.note ?? "",
      site_name: log.site_name ?? "",
      overtime_rate: log.overtime_rate?.toString() ?? "",
      start_time: log.start_time ?? "",
      end_time: log.end_time ?? "",
      lunch: !!log.lunch,
      day_value: log.day_value,
      saving: false,
    };
  }

  function isMonthlyPerson(name: string): boolean {
    return people.find((p) => p.name === name)?.wage_type === "monthly";
  }

  function updateRow(date: string, patch: Partial<RowDraft>) {
    setRows((prev) => ({ ...prev, [date]: { ...prev[date], ...patch } }));
  }

  function restoreDailyLog(log: DailyLog) {
    return dailyLogsApi.upsert({
      equipment_id: log.equipment_id,
      date: log.date,
      role: log.role,
      shift_label: log.shift_label,
      person_name: log.person_name,
      actual_hours: log.actual_hours,
      base_hours: log.base_hours,
      day_rate: log.day_rate,
      is_paid_leave: log.is_paid_leave,
      is_day_off: log.is_day_off,
      fixed_value: log.fixed_value,
      hassan_commission: log.hassan_commission,
      note: log.note,
      site_name: log.site_name,
      overtime_rate: log.overtime_rate,
      start_time: log.start_time,
      end_time: log.end_time,
      lunch: log.lunch,
    });
  }

  // خانة الأوفر تايم بديل أسهل لكتابة "الساعات الفعلية" في يوم زاد فيه —
  // بيحسب الساعات الفعلية = الأساسية + الإضافية تلقائيًا بدل ما تجمعهم بنفسك.
  function handleOvertimeChange(date: string, value: string) {
    const row = rows[date] ?? emptyRow();
    const base = Number(row.base_hours) || 0;
    const overtime = Number(value) || 0;
    updateRow(date, { overtime_hours: value, actual_hours: String(base + overtime) });
  }

  // تعديل الساعات الفعلية مباشرة (يوم اشتغل أقل من الأساسي مثلاً) بيصفّر
  // خانة الأوفر تايم عشان الاتنين ميفضلوش متناقضين.
  function handleActualHoursChange(date: string, value: string) {
    const row = rows[date] ?? emptyRow();
    updateRow(date, { actual_hours: value, overtime_hours: overtimeFromHours(value, row.base_hours) });
  }

  // «من – إلى»: الساعات والأوفر بيتحسبوا لوحدهم، وبيتحفظ اليوم على طول
  function handleTimeCommit(date: string, field: "start_time" | "end_time", value: string, exact: boolean) {
    const before = rows[date] ?? emptyRow();
    const row = { ...before, [field]: value };
    // «إلى» بتتظبط لوحدها وقت ما تتكتب (أو لو اتكتبت قبل «من») — واللي اتحدد ص/م بيفضل زي ما هو
    const guess = field === "end_time" ? !exact : !before.start_time;
    const end_time = guess ? fixEnd(row.start_time, row.end_time) : row.end_time;
    const times = { start_time: row.start_time, end_time };
    const hours = workHours(row.start_time, end_time, row.lunch);
    const patch = hours == null ? times : { ...times, actual_hours: String(hours), overtime_hours: overtimeFromHours(String(hours), row.base_hours) };
    updateRow(date, patch);
    // يوم جديد ولسه «إلى» متكتبتش: منحفظش (ومنسألش) غير لما الاتنين يتكتبوا
    if (!row.id && !end_time) return;
    saveRow(date, patch);
  }

  // زرار «ساعة الغدا»: اشتغل في الغدا = ساعة زيادة فوق اليوم
  async function toggleLunch(date: string) {
    const row = rows[date] ?? emptyRow();
    if (row.is_day_off) return;
    const lunch = !row.lunch;
    const fromTimes = workHours(row.start_time, row.end_time, lunch);
    const base = row.base_hours || "8";
    const hours = fromTimes ?? Math.max(0, (row.actual_hours.trim() === "" ? Number(base) : Number(row.actual_hours)) + (lunch ? 1 : -1));
    const patch: Partial<RowDraft> = { lunch, base_hours: base, actual_hours: String(hours), overtime_hours: overtimeFromHours(String(hours), base) };
    updateRow(date, patch);
    await saveRow(date, patch);
  }

  function handlePersonChange(date: string, name: string) {
    const match = people.find((p) => p.name === name);
    const patch: Partial<RowDraft> = { person_name: name };
    // سعر اليوم هنا معناه دخل المعدة، مش مرتب الشخص — نقترحه بس من سعر السائق
    // اليومي، لأن مرتب الموظف الشهري رقم شهري ومالوش علاقة بقيمة يوم شغل المعدة.
    if (match?.rate && match.wage_type !== "monthly" && mode === "hours" && !rows[date]?.is_day_off)
      patch.day_rate = String(match.rate);
    // علامة الإجازة المدفوعة في يوم "مشتغلش" جاية من شيت المقاول ومالهاش
    // علاقة بنوع أجر السواق — متتلمسش هنا.
    if (match?.wage_type !== "monthly" && !rows[date]?.is_day_off) patch.is_paid_leave = false;
    updateRow(date, patch);
  }

  async function saveRow(date: string, override?: Partial<RowDraft>) {
    const row = { ...(rows[date] ?? emptyRow()), ...override };
    if (!row) return;

    // بيان لوحده (يوم مشتغلش خالص، بس لازم السبب يتسجل) كافي يخلي الصف يتحفظ
    // من غير ما يحتاج اسم أو سعر — مفيد بس في شيتي السركي والمقاول. وكمان
    // الساعات الفعلية لوحدها (اتكتبت مباشرة أو عن طريق خانة الأوفر تايم)
    // كافية تحفظ الصف من غير شخص، عشان تقدر تدخل الساعات مرة واحدة وتسمع
    // في الشيت التاني قبل ما تحدد السواق/المقاول وسعره.
    const hasNote = mode === "hours" && (row.note.trim().length > 0 || row.site_name.trim().length > 0);
    const hasHours = mode === "hours" && (row.actual_hours.trim() !== "" || !!row.start_time || !!row.end_time);
    const hasContent =
      mode === "hours"
        ? Boolean(row.person_name && (row.day_rate || row.is_paid_leave)) || hasNote || hasHours || row.is_day_off
        : Boolean(row.person_name && row.fixed_value);

    if (!hasContent) {
      if (row.id) {
        // بيقرا الصف الأصلي من السيرفر قبل المسح — مش من الدرافت المحلي، لأنه
        // ممكن يكون اتمسح منه الاسم فعلاً (زي هنا بالظبط) قبل ما onBlur يشتغل.
        // الساعات مشتركة مع الشيت التاني (سركي/مقاول) — مسح اليوم هنا بيمسحه
        // هناك بردو من السيرفر تلقائيًا، فلازم نحفظ نسخة من صف الشيت التاني
        // قبل المسح عشان Ctrl+Z يرجّع الاتنين مع بعض.
        const original = (await dailyLogsApi.list(equipmentId, month, role, shiftLabel)).find((l) => l.date === date) ?? null;
        const otherRole = OTHER_HOURS_ROLE[role];
        const counterpart = otherRole
          ? (await dailyLogsApi.list(equipmentId, month, otherRole, shiftLabel)).find((l) => l.date === date) ?? null
          : null;
        await dailyLogsApi.remove(row.id);
        updateRow(date, { id: null, day_value: 0 });
        onChanged?.();
        pushUndo(`اتمسح يوم ${date.slice(-2)}`, async () => {
          if (original) await restoreDailyLog(original);
          if (counterpart) await restoreDailyLog(counterpart);
          await refresh();
          onChanged?.();
        });
      }
      return;
    }

    updateRow(date, { saving: true });
    // لو اتلغى من رسالة التأكيد، الصف بيرجع لآخر حاجة متسجلة.
    const saved = await dailyLogsApi
      .upsert({
      equipment_id: equipmentId,
      date,
      role,
      shift_label: shiftLabel,
      person_name: row.is_day_off && !row.is_paid_leave ? "" : row.person_name,
      actual_hours: mode === "hours" && !row.is_paid_leave ? hoursOrNull(row.actual_hours) : null,
      base_hours: mode === "hours" && !row.is_paid_leave ? hoursOrNull(row.base_hours) : null,
      day_rate: row.is_day_off ? null : mode === "hours" ? Number(row.day_rate) || 0 : null,
      is_paid_leave: row.is_paid_leave,
      is_day_off: row.is_day_off,
      fixed_value: mode === "fixed" ? Number(row.fixed_value) || 0 : null,
      hassan_commission: mode === "fixed" && row.hassan_commission ? Number(row.hassan_commission) : null,
      note: row.note.trim() || null,
      site_name: row.site_name.trim() || null,
      overtime_rate: overtimeRateOrNull(row),
      start_time: row.start_time || null,
      end_time: row.end_time || null,
      lunch: row.lunch,
    })
      .catch(async (err) => {
        updateRow(date, { saving: false });
        if (err?.name === "CancelledError") {
          await refresh();
          return null;
        }
        throw err;
      });
    if (!saved) return;
    updateRow(date, { id: saved.id, person_name: saved.person_name, day_value: saved.day_value, saving: false });
    if (saved.start_time && saved.end_time) {
      const actual = saved.actual_hours?.toString() ?? "";
      updateRow(date, { actual_hours: actual, overtime_hours: overtimeFromHours(actual, saved.base_hours?.toString() ?? "8") });
    }
    onChanged?.();
  }

  function toggleLeave(date: string, checked: boolean) {
    updateRow(date, { is_paid_leave: checked });
    saveRow(date, { is_paid_leave: checked });
  }

  // زرار "مشتغلش" — بيعلّم اليوم إنه معدة/سائق ما اشتغلوش من غير ما يمسح أي
  // بيانات مكتوبة (لو رجع يشتغل تاني تقدر تشيل العلامة والبيانات ترجع زي
  // ما هي). العلامة بتتزامن مع الشيت التاني (سركي/مقاول) تلقائيًا من السيرفر.
  // زرار "مشتغلش" بقى بيمسح اسم المقاول وسعر اليوم والساعات خالص لما يتعلّم،
  // وبيقفل الخانات دي لحد ما تشيل العلامة تاني (مفيش داعي تفضل بيانات ليوم
  // اتعلّم إنه مشتغلش أصلًا). بياخد نسخة من الصف الأصلي (والشيت التاني) قبل
  // المسح عشان Ctrl+Z يرجّعهم لو غلطت.
  async function toggleDayOff(date: string) {
    const row = rows[date] ?? emptyRow();
    const next = !row.is_day_off;

    if (!next) {
      updateRow(date, { is_day_off: false });
      await saveRow(date, { is_day_off: false });
      return;
    }

    const original = row.id ? (await dailyLogsApi.list(equipmentId, month, role, shiftLabel)).find((l) => l.date === date) ?? null : null;
    const otherRole = OTHER_HOURS_ROLE[role];
    const counterpart = otherRole
      ? (await dailyLogsApi.list(equipmentId, month, otherRole, shiftLabel)).find((l) => l.date === date) ?? null
      : null;

    const cleared: Partial<RowDraft> = {
      is_day_off: true,
      person_name: "",
      day_rate: "",
      actual_hours: "",
      overtime_hours: "",
      overtime_rate: "",
      base_hours: "",
      is_paid_leave: false,
      start_time: "",
      end_time: "",
      lunch: false,
    };
    updateRow(date, cleared);
    await saveRow(date, cleared);

    if (original || counterpart) {
      pushUndo(`اتعلّم يوم ${date.slice(-2)} إنه مشتغلش`, async () => {
        if (original) await restoreDailyLog(original);
        if (counterpart) await restoreDailyLog(counterpart);
        await refresh();
        onChanged?.();
      });
    }
  }

  // زرار "مدفوعة" الصغير في شيت السركي جنب أي يوم متعلّم "مشتغلش" من شيت
  // المقاول — لو اتداس، خانة السواق بتتفتح عشان تختار مين هياخد اليوم ده؛
  // لو اتشال، السواق بيتمسح والخانة بتتقفل تاني.
  async function togglePaidDayOff(date: string) {
    const row = rows[date] ?? emptyRow();
    if (!row.is_day_off) return;
    const next = !row.is_paid_leave;
    const patch: Partial<RowDraft> = next ? { is_paid_leave: true } : { is_paid_leave: false, person_name: "" };
    updateRow(date, patch);
    await saveRow(date, patch);
  }

  // زرار الزبالة: اليوم اتسجل غلط — بيتمسح خالص (مش «مشتغلش»). من شيت
  // المقاول بيتمسح من السركي بردو، وCtrl+Z بيرجّعه.
  async function deleteDay(date: string) {
    const find = async (r: DailyLogRole) => (await dailyLogsApi.list(equipmentId, month, r, shiftLabel)).find((l) => l.date === date) ?? null;
    const original = await find(role);
    if (!original) return;
    const counterpart = role === MASTER_ROLE ? await find("driver") : null;
    await dailyLogsApi.remove(original.id);
    await refresh();
    onChanged?.();
    pushUndo(`اتمسح يوم ${date.slice(-2)}`, async () => {
      await restoreDailyLog(original);
      if (counterpart) await restoreDailyLog(counterpart);
      await refresh();
      onChanged?.();
    });
  }

  function handleBulkPersonChange(name: string) {
    setBulkPerson(name);
    const match = people.find((p) => p.name === name);
    if (match?.rate && match.wage_type !== "monthly") setBulkRate(String(match.rate));
  }

  // Fills a whole date range with the same name/rate/base-hours in one go —
  // most days in a month share the same driver/contractor and rate, only the
  // actual hours change on the odd overtime day, so that's left per-day as usual.
  async function applyBulkFill() {
    const from = Number(bulkFrom);
    const to = Number(bulkTo);
    if (!bulkPerson || !bulkRate || !from || !to || from > to) return;

    setBulkApplying(true);
    const targetDates = dates.filter((date) => {
      const day = Number(date.slice(-2));
      return day >= from && day <= to;
    });

    for (const date of targetDates) {
      const existing = rows[date];
      // في شيت السركي الساعات ثابتة جاية من المقاول — التعبئة السريعة هنا
      // بتحدد بس الاسم والسعر، ومسيبتش الساعات المتزامنة زي ما هي.
      const preserveHours = role !== MASTER_ROLE;
      const end = bulkEnd;
      const bulkTimes = !preserveHours && workHours(bulkStart, end, false) != null;
      await dailyLogsApi.upsert({
        equipment_id: equipmentId,
        date,
        role,
        shift_label: shiftLabel,
        person_name: bulkPerson,
        actual_hours: preserveHours ? hoursOrNull(existing?.actual_hours ?? "") : Number(bulkBaseHours) || 0,
        base_hours: preserveHours ? hoursOrNull(existing?.base_hours ?? "") : Number(bulkBaseHours) || 0,
        day_rate: Number(bulkRate) || 0,
        is_paid_leave: existing?.is_day_off ? existing.is_paid_leave : false,
        is_day_off: existing?.is_day_off ?? false,
        fixed_value: null,
        hassan_commission: null,
        note: rows[date]?.note.trim() || null,
        site_name: (role === MASTER_ROLE && bulkSite.trim()) || existing?.site_name.trim() || null,
        overtime_rate: existing ? overtimeRateOrNull(existing) : null,
        start_time: preserveHours ? existing?.start_time || null : bulkTimes ? bulkStart : null,
        end_time: preserveHours ? existing?.end_time || null : bulkTimes ? end : null,
        lunch: preserveHours ? !!existing?.lunch : false,
      });
    }

    await refresh();
    setBulkApplying(false);
    onChanged?.();
  }

  // بيفرّغ مجموعة أيام دفعة واحدة (يعني الشخص دا مشتغلش الأيام دي) — بديل
  // سريع لمسح كل يوم لوحده يدويًا. بيسيب نسخة من الأيام اللي اتمسحت في نظام
  // التراجع العام عشان لو غلط في المدى يرجّعها بسهولة.
  async function applyBulkClear() {
    const from = Number(bulkFrom);
    const to = Number(bulkTo);
    if (!from || !to || from > to) return;

    const targetDates = dates.filter((date) => {
      const day = Number(date.slice(-2));
      return day >= from && day <= to && rows[date]?.id;
    });
    if (targetDates.length === 0) return;

    // الأيام دي هتتمسح من الشيت التاني (سركي/مقاول) بردو تلقائيًا، فلازم
    // نحفظ نسخة من صفوفه هو كمان قبل المسح عشان Ctrl+Z يرجّع الاتنين.
    const otherRole = OTHER_HOURS_ROLE[role];
    const otherLogs = otherRole ? await dailyLogsApi.list(equipmentId, month, otherRole, shiftLabel) : [];
    const otherByDate = new Map(otherLogs.map((l) => [l.date, l]));
    const counterpartSnapshot = targetDates
      .map((date) => otherByDate.get(date))
      .filter((l): l is DailyLog => !!l);

    const snapshot = targetDates.map((date) => ({ date, row: rows[date] }));
    setBulkClearing(true);
    for (const date of targetDates) {
      const id = rows[date].id;
      if (id) await dailyLogsApi.remove(id);
    }
    await refresh();
    setBulkClearing(false);
    onChanged?.();

    pushUndo(`اتمسحت الأيام من ${from} لـ ${to} (${snapshot.length} يوم)`, async () => {
      for (const { date, row } of snapshot) {
        await dailyLogsApi.upsert({
          equipment_id: equipmentId,
          date,
          role,
          shift_label: shiftLabel,
          person_name: row.is_day_off && !row.is_paid_leave ? "" : row.person_name,
          actual_hours: mode === "hours" && !row.is_paid_leave ? hoursOrNull(row.actual_hours) : null,
          base_hours: mode === "hours" && !row.is_paid_leave ? hoursOrNull(row.base_hours) : null,
          day_rate: row.is_day_off ? null : mode === "hours" ? Number(row.day_rate) || 0 : null,
          is_paid_leave: row.is_paid_leave,
          is_day_off: row.is_day_off,
          fixed_value: mode === "fixed" ? Number(row.fixed_value) || 0 : null,
          hassan_commission: mode === "fixed" && row.hassan_commission ? Number(row.hassan_commission) : null,
          note: row.note.trim() || null,
          site_name: row.site_name.trim() || null,
          overtime_rate: overtimeRateOrNull(row),
          start_time: row.start_time || null,
          end_time: row.end_time || null,
          lunch: row.lunch,
        });
      }
      for (const log of counterpartSnapshot) await restoreDailyLog(log);
      await refresh();
      onChanged?.();
    });
  }

  // بينسخ الساعات/الأساسية/الأوفر تايم/علامة "مشتغلش" من معدة تانية لنفس
  // الشهر (من الشيفت الأساسي بتاعها) — مفيد لما تضيف معدة جديدة بنفس مواعيد
  // وردية معدة موجودة، فتنسخها بدل ما تكتب كل يوم من الأول. الاسم وسعر اليوم
  // (سركي ومقاول) مش بيتغيروا، لازم تحددهم بنفسك بعد النسخ. بتاخد نسخة من
  // بيانات المعدة الهدف قبل النسخ عشان Ctrl+Z يرجّعها لو غلطت.
  async function applyCopyFromEquipment() {
    if (!copySourceId) return;
    const sourceId = Number(copySourceId);
    const sourceName = otherEquipment.find((eq) => eq.id === sourceId)?.name ?? "";

    const beforeDriver = await dailyLogsApi.list(equipmentId, month, "driver", shiftLabel);
    const beforeContractor = await dailyLogsApi.list(equipmentId, month, "contractor", shiftLabel);
    const beforeDates = new Set([...beforeDriver, ...beforeContractor].map((l) => `${l.role}:${l.date}`));

    setCopying(true);
    await dailyLogsApi.copyFromEquipment(equipmentId, sourceId, month, "", shiftLabel);
    await refresh();
    setCopying(false);
    onChanged?.();

    pushUndo(`اتنسخت بيانات ${sourceName} في شهر ${month}`, async () => {
      for (const log of [...beforeDriver, ...beforeContractor]) await restoreDailyLog(log);
      const afterDriver = await dailyLogsApi.list(equipmentId, month, "driver", shiftLabel);
      const afterContractor = await dailyLogsApi.list(equipmentId, month, "contractor", shiftLabel);
      for (const log of [...afterDriver, ...afterContractor]) {
        if (!beforeDates.has(`${log.role}:${log.date}`)) await dailyLogsApi.remove(log.id);
      }
      await refresh();
      onChanged?.();
    });
  }

  // بيطبّق نفس عدد ساعات الأوفر تايم على مجموعة أيام مختارة بالاسم مش بالمدى
  // (زي يوم 3 و7 و15 مع بعض)، لأيام فيها بيانات محفوظة فعلاً بس — الأيام
  // الفاضية بتتجاهل. بياخد نسخة من الأيام المتأثرة قبل التعديل عشان Ctrl+Z
  // يرجّعها.
  async function applyBulkOvertime() {
    const overtime = Number(overtimeValue);
    if (!overtimeValue || Number.isNaN(overtime)) return;
    const dayNumbers = parseDayNumbers(overtimeDays);
    const targetDates = dates.filter(
      (date) => dayNumbers.has(Number(date.slice(-2))) && rows[date]?.id && !rows[date]?.is_day_off
    );
    if (targetDates.length === 0) return;

    const otherRole = OTHER_HOURS_ROLE[role];
    const otherLogs = otherRole ? await dailyLogsApi.list(equipmentId, month, otherRole, shiftLabel) : [];
    const otherByDate = new Map(otherLogs.map((l) => [l.date, l]));
    const snapshot = targetDates.map((date) => ({
      date,
      row: rows[date],
      counterpart: otherByDate.get(date) ?? null,
    }));

    setApplyingOvertime(true);
    for (const date of targetDates) {
      const row = rows[date];
      const base = Number(row.base_hours) || 0;
      const patch: Partial<RowDraft> = { actual_hours: String(base + overtime), overtime_hours: String(overtime), start_time: "", end_time: "" };
      if (overtimeRateValue.trim()) patch.overtime_rate = overtimeRateValue.trim();
      updateRow(date, patch);
      await saveRow(date, patch);
    }
    setApplyingOvertime(false);
    onChanged?.();

    pushUndo(`اتطبّق أوفر تايم ${overtime} ساعة على ${targetDates.length} يوم`, async () => {
      for (const { date, row, counterpart } of snapshot) {
        await dailyLogsApi.upsert({
          equipment_id: equipmentId,
          date,
          role,
          shift_label: shiftLabel,
          person_name: row.is_day_off && !row.is_paid_leave ? "" : row.person_name,
          actual_hours: !row.is_paid_leave ? hoursOrNull(row.actual_hours) : null,
          base_hours: !row.is_paid_leave ? hoursOrNull(row.base_hours) : null,
          day_rate: row.is_day_off ? null : Number(row.day_rate) || 0,
          is_paid_leave: row.is_paid_leave,
          is_day_off: row.is_day_off,
          fixed_value: null,
          hassan_commission: null,
          note: row.note.trim() || null,
          site_name: row.site_name.trim() || null,
          overtime_rate: overtimeRateOrNull(row),
          start_time: row.start_time || null,
          end_time: row.end_time || null,
          lunch: row.lunch,
        });
        if (counterpart) await restoreDailyLog(counterpart);
      }
      await refresh();
      onChanged?.();
    });
  }

  const monthTotal = Object.values(rows).reduce((sum, r) => sum + (r.id ? r.day_value : 0), 0);
  const monthOvertimeHours = Object.values(rows).reduce((sum, r) => sum + (r.id ? Number(r.overtime_hours) || 0 : 0), 0);

  // ملخص أيام الشهر: كام يوم اشتغل كامل، وكام يوم اشتغل جزء بس من ساعاته
  // الأساسية (مجمّعين بعدد الساعات اللي اشتغلوها، زي "3 أيام اشتغلوا 4
  // ساعات بس") — الأيام اللي معلّمة "مشتغلش" أو لسه فاضية متحسبش خالص.
  // بيتعرض تحت السركي والمقاول مع بعض.
  const workDaysSummary = useMemo(() => {
    let fullDays = 0;
    const partialGroups = new Map<number, string[]>();
    for (const date of dates) {
      const row = rows[date];
      if (!row?.id || row.is_day_off) continue;
      const base = Number(row.base_hours) || 0;
      const actual = row.actual_hours.trim() === "" ? base : Number(row.actual_hours) || 0;
      if (base <= 0 || actual >= base) {
        fullDays++;
      } else {
        if (!partialGroups.has(actual)) partialGroups.set(actual, []);
        partialGroups.get(actual)!.push(date.slice(-2));
      }
    }
    const net = netWork(
      dates.flatMap((date) => {
        const row = rows[date];
        if (!row?.id || row.is_day_off) return [];
        const base = Number(row.base_hours) || 0;
        return [{ base, actual: row.actual_hours.trim() === "" ? base : Number(row.actual_hours) || 0 }];
      })
    );
    let totalHours = 0;
    let overtimeHours = 0;
    let shortHours = 0;
    let lunchDays = 0;
    for (const date of dates) {
      const row = rows[date];
      if (!row?.id || row.is_day_off || row.is_paid_leave) continue;
      const base = Number(row.base_hours) || 0;
      const actual = row.actual_hours.trim() === "" ? base : Number(row.actual_hours) || 0;
      totalHours += actual;
      if (base > 0) {
        overtimeHours += Math.max(0, actual - base);
        shortHours += Math.max(0, base - actual);
      }
      if (row.lunch) lunchDays++;
    }
    const round = (v: number) => Math.round(v * 100) / 100;
    return { fullDays, partialGroups, net, totalHours: round(totalHours), overtimeHours: round(overtimeHours), shortHours: round(shortHours), lunchDays };
  }, [rows, dates]);

  const headRows = mode === "hours" ? 2 : 1;

  if (loading) {
    return <div className="bg-white rounded-card shadow-card p-5 text-sm text-slate-400">جاري التحميل...</div>;
  }

  return (
    <div className="bg-white rounded-card shadow-card p-5">
      {mode === "hours" && role === MASTER_ROLE && otherEquipment.length > 0 && (
        <div className="no-print bg-slate-50 rounded-xl p-3 mb-4">
          <div className="text-xs font-bold text-slate-500 mb-2">انسخ ساعات وأوفر تايم الشهر ده من معدة تانية</div>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">انسخ من معدة</label>
              <select
                value={copySourceId}
                onChange={(e) => setCopySourceId(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white min-w-[160px]"
              >
                <option value=""></option>
                {otherEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={applyCopyFromEquipment}
              disabled={copying || !copySourceId}
              className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
            >
              {copying ? "جاري النسخ..." : "انسخ"}
            </button>
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            بينسخ الساعات والأساسية والأوفر تايم وأيام "مشتغلش" بس لنفس الشهر (من الشيفت الأساسي بتاع المعدة المصدر) — بيستبدل أي بيانات ساعات موجودة هنا. الاسم وسعر اليوم (هنا وفي شيت السركي) بيفضلوا زي ما هم، لازم تحددهم بنفسك بعد النسخ. تقدر ترجع الأصل بـ Ctrl+Z لو غلطت.
          </div>
        </div>
      )}

      {mode === "hours" && (
        <div className="no-print bg-slate-50 rounded-xl p-3 mb-4">
          <div className="text-xs font-bold text-slate-500 mb-2">تعبئة سريعة لمجموعة أيام دفعة واحدة</div>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">من يوم</label>
              <select
                value={bulkFrom}
                onChange={(e) => setBulkFrom(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white"
              >
                {dates.map((d) => (
                  <option key={d} value={Number(d.slice(-2))}>
                    {d.slice(-2)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">إلى يوم</label>
              <select
                value={bulkTo}
                onChange={(e) => setBulkTo(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white"
              >
                {dates.map((d) => (
                  <option key={d} value={Number(d.slice(-2))}>
                    {d.slice(-2)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">الاسم</label>
              <select
                value={bulkPerson}
                onChange={(e) => handleBulkPersonChange(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white"
              >
                <option value=""></option>
                {people.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">سعر اليوم</label>
              <input
                type="number"
                min="0"
                step="any"
                value={bulkRate}
                onChange={(e) => setBulkRate(e.target.value)}
                className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              />
            </div>
            {role === MASTER_ROLE && (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">اسم الموقع</label>
                <input
                  type="text"
                  value={bulkSite}
                  onChange={(e) => setBulkSite(e.target.value)}
                  placeholder="اختياري"
                  className="w-32 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                />
              </div>
            )}
            {role === MASTER_ROLE && (
              <>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">من (اختياري)</label>
                  <TimeBox
                    label="من"
                    value={bulkStart}
                    onCommit={(value) => {
                      setBulkStart(value);
                      if (!bulkStart) setBulkEnd(fixEnd(value, bulkEnd));
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">إلى</label>
                  <TimeBox label="إلى" value={bulkEnd} start={bulkStart} onCommit={(value, exact) => setBulkEnd(exact ? value : fixEnd(bulkStart, value))} />
                </div>
              </>
            )}
            {role === MASTER_ROLE && (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">الساعات الأساسية</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={bulkBaseHours}
                  onChange={(e) => setBulkBaseHours(e.target.value)}
                  className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                />
              </div>
            )}
            <button
              onClick={applyBulkFill}
              disabled={bulkApplying || !bulkPerson || !bulkRate}
              className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
            >
              {bulkApplying ? "جاري التعبئة..." : "تطبيق على الأيام"}
            </button>
            <button
              onClick={applyBulkClear}
              disabled={bulkClearing}
              className="bg-white border border-rose-200 text-rose-600 rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-rose-50 disabled:opacity-50"
            >
              {bulkClearing ? "جاري المسح..." : "امسح الأيام دي"}
            </button>
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            {role === MASTER_ROLE
              ? '"تطبيق على الأيام" بيملأ الاسم وسعر اليوم والساعات الأساسية (واسم الموقع لو كتبته) لكل الأيام في المدى ده (من غير أوفر تايم). "امسح الأيام دي" بيمسح أي بيانات مسجلة في المدى ده خالص (مش إجازة) من غير ما تحتاج اسم أو سعر، وتقدر ترجعها بـ Ctrl+Z لو غلطت. الساعات والأساسية والبيان والموقع بتتسجل في شيت السركي تلقائيًا لنفس الأيام — تدخلها هنا مرة واحدة بس، وبعدين تحدد السواق وسعره من هناك.'
              : '"تطبيق على الأيام" بيملأ الاسم وسعر اليوم بس لكل الأيام في المدى ده — الساعات والموقع ثابتين جايين من شيت المقاول ومبيتغيروش من هنا. "امسح الأيام دي" بيمسح أي بيانات مسجلة في المدى ده، وتقدر ترجعها بـ Ctrl+Z لو غلطت.'}
          </div>
        </div>
      )}

      {mode === "hours" && role === MASTER_ROLE && (
        <div className="no-print bg-slate-50 rounded-xl p-3 mb-4">
          <div className="text-xs font-bold text-slate-500 mb-2">طبّق أوفر تايم على أيام معيّنة</div>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">الأيام (مثلاً: 3, 7, 15 أو 14-31)</label>
              <input
                type="text"
                value={overtimeDays}
                onChange={(e) => setOvertimeDays(e.target.value)}
                placeholder="1-5, 7-10, 15"
                className="w-48 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">عدد ساعات الأوفر تايم</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={overtimeValue}
                onChange={(e) => setOvertimeValue(e.target.value)}
                className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">سعر الساعة (اختياري)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={overtimeRateValue}
                onChange={(e) => setOvertimeRateValue(e.target.value)}
                placeholder="تلقائي"
                className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              />
            </div>
            <button
              onClick={applyBulkOvertime}
              disabled={applyingOvertime || !overtimeDays.trim() || !overtimeValue}
              className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
            >
              {applyingOvertime ? "جاري التطبيق..." : "طبّق"}
            </button>
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            بيطبّق نفس عدد ساعات الأوفر تايم على الأيام المكتوبة بس — تقدر تكتب أرقام أيام مفصولة بفاصلة (3, 7, 15)،
            أو مدى بشرطة (14-31)، أو خليط بينهم (1-5, 7-10). الأيام اللي لسه فاضية أو متعلّمة "مشتغلش" بيتجاهلوا. تقدر
            ترجع الأصل بـ Ctrl+Z لو غلطت.
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="serki-table w-full text-sm">
          <thead>
            <tr className="text-slate-600">
              <th rowSpan={headRows} className="font-semibold py-1 whitespace-nowrap w-[1%]">اليوم</th>
              <th rowSpan={headRows} className="font-semibold py-1">الاسم</th>
              <th rowSpan={headRows} className="font-semibold py-1">الموقع</th>
              {mode === "hours" ? (
                <>
                  <th colSpan={2} className="font-semibold py-0.5">شغل</th>
                  <th rowSpan={2} className="font-semibold py-1 w-[1%]">عدد الساعات</th>
                  <th colSpan={2} className="font-semibold py-0.5 whitespace-nowrap">أوفر تايم</th>
                  <th rowSpan={2} className="font-semibold py-1 w-[1%]">الساعات الأساسية</th>
                  <th rowSpan={2} className="font-semibold py-1 w-[1%]">اليومية</th>
                  <th rowSpan={2} className="font-semibold py-1">بيان</th>
                </>
              ) : (
                // القيمة والكوميشن قبل الخصم يفضلوا مخفيين وقت الطباعة — الشيت
                // ده بيتبعت للشركاء، والقيمة النهائية بس (الإجمالي) اللي المفروض تبان.
                <>
                  <th className="font-semibold py-1">
                    <span className="no-print">قيمة اليوم</span>
                  </th>
                  <th className="font-semibold py-1">
                    <span className="no-print">كوميشن {person()}</span>
                  </th>
                </>
              )}
              <th rowSpan={headRows} className="font-semibold py-1 whitespace-nowrap w-[1%]">الإجمالي</th>
              <th rowSpan={headRows} className="no-print w-[1%]" aria-label="مسح اليوم" />
            </tr>
            {mode === "hours" && (
              <tr className="text-slate-600">
                <th className="font-semibold py-0.5 w-[1%]">من</th>
                <th className="font-semibold py-0.5 w-[1%]">إلى</th>
                <th className="font-semibold py-0.5 w-[1%]">ساعات</th>
                <th className="font-semibold py-0.5 w-[1%]">السعر</th>
              </tr>
            )}
          </thead>
          <tbody>
            {dates.map((date) => {
              const row = rows[date] ?? emptyRow();
              const dayNum = date.slice(-2);
              const isFlagged = mismatchedDates?.has(date);
              return (
                <tr
                  key={date}
                  className={[
                    weekdayLabel(date) === "جمعة" ? "friday" : "",
                    row.is_day_off ? "bg-rose-50" : row.id ? "bg-white" : "bg-slate-50/40",
                  ].join(" ")}
                >
                  <td className="py-0.5 text-slate-500 whitespace-nowrap">
                    {mode === "hours" && role === MASTER_ROLE && (
                      <button
                        type="button"
                        onClick={() => toggleDayOff(date)}
                        title={row.is_day_off ? "اتعلّم إن اليوم ده مشتغلش — دوس تاني عشان تشيل العلامة" : "علّم إن اليوم ده مشتغلش"}
                        className={[
                          "no-print inline-block w-3.5 h-3.5 rounded-full border align-middle me-1.5",
                          row.is_day_off ? "bg-rose-500 border-rose-500" : "border-rose-300 hover:bg-rose-100",
                        ].join(" ")}
                      />
                    )}
                    {isFlagged && (
                      <span className="inline-block w-2 h-2 rounded-full bg-rose-500 align-middle me-1.5" title="الساعات مش متطابقة بين السركي والمقاول" />
                    )}
                    {dayNum}
                    <span className="text-xs text-slate-500"> ({weekdayLabel(date)})</span>
                    {mode === "hours" && !row.is_day_off && (role === MASTER_ROLE || row.lunch) && (
                      <button
                        type="button"
                        onClick={() => toggleLunch(date)}
                        disabled={role !== MASTER_ROLE}
                        title={row.lunch ? "اشتغل ساعة الغدا (ساعة زيادة) — دوس عشان تلغيها" : "دوس لو اشتغل ساعة الغدا — بتتحسب ساعة زيادة"}
                        className={[
                          "ms-1.5 rounded px-1 py-px text-[10px] font-bold border",
                          row.lunch ? "bg-amber-500 text-white border-amber-500" : "no-print bg-white text-slate-400 border-slate-300 hover:text-amber-700 hover:border-amber-400",
                        ].join(" ")}
                      >
                        {row.lunch ? "+ غدا" : "غدا"}
                      </button>
                    )}
                    {row.is_day_off && (
                      <span className="print-only ms-1.5">{row.is_paid_leave ? "مشتغلش (مدفوعة)" : "مشتغلش"}</span>
                    )}
                    {mode === "hours" && row.is_day_off && role === "driver" && (
                      <button
                        type="button"
                        onClick={() => togglePaidDayOff(date)}
                        title={
                          row.is_paid_leave
                            ? "إجازة مدفوعة — دوس تاني عشان تلغيها"
                            : "اليوم ده مشتغلش — دوس لو مدفوع، وبعدين اختار السواق"
                        }
                        className={[
                          "no-print ms-1.5 rounded px-1 py-px text-[10px] font-bold border",
                          row.is_paid_leave
                            ? "bg-emerald-500 text-white border-emerald-500"
                            : "bg-white text-slate-400 border-slate-300 hover:text-emerald-700 hover:border-emerald-400",
                        ].join(" ")}
                      >
                        مدفوع
                      </button>
                    )}
                    {mode === "hours" && !row.is_day_off && role === "driver" && isMonthlyPerson(row.person_name) && (
                      <button
                        type="button"
                        onClick={() => toggleLeave(date, !row.is_paid_leave)}
                        aria-pressed={row.is_paid_leave}
                        title={row.is_paid_leave ? "إجازة مدفوعة — دوس تاني عشان تلغيها" : "دوس لو اليوم ده إجازة مدفوعة (مش هيتخصم من مرتبه)"}
                        className={[
                          "no-print ms-1.5 rounded px-1 py-px text-[10px] font-bold border",
                          row.is_paid_leave
                            ? "bg-emerald-500 text-white border-emerald-500"
                            : "bg-white text-slate-400 border-slate-300 hover:text-emerald-700 hover:border-emerald-400",
                        ].join(" ")}
                      >
                        {row.is_paid_leave ? "إجازة مدفوعة" : "إجازة"}
                      </button>
                    )}
                  </td>
                  <td className="py-0.5">
                    <select
                      value={row.person_name}
                      onChange={(e) => handlePersonChange(date, e.target.value)}
                      onBlur={() => saveRow(date)}
                      disabled={row.is_day_off && !(role === "driver" && row.is_paid_leave)}
                      title={
                        row.is_day_off
                          ? role === "driver" && row.is_paid_leave
                            ? "إجازة مدفوعة — اختار السواق اللي هياخد اليوم ده"
                            : "اليوم ده متعلّم إنه مشتغلش (مش مدفوعة)"
                          : undefined
                      }
                      className={[
                        "w-full min-w-[90px] rounded-md border border-slate-200 px-1 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 bg-white disabled:bg-slate-100 disabled:text-slate-400",
                        row.is_paid_leave && !row.is_day_off ? "no-print" : "",
                      ].join(" ")}
                    >
                      <option value=""></option>
                      {people.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {row.is_paid_leave && !row.is_day_off && <span className="print-only">&nbsp;</span>}
                  </td>
                  <td className="py-0.5">
                    <input
                      type="text"
                      value={row.site_name}
                      onChange={(e) => updateRow(date, { site_name: e.target.value })}
                      onBlur={() => saveRow(date)}
                      disabled={mode === "hours" && role !== MASTER_ROLE}
                      title={mode === "hours" && role !== MASTER_ROLE ? "الموقع بيتسجل من شيت المقاول" : undefined}
                      className="w-full min-w-[70px] rounded-md border border-slate-200 px-1.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </td>
                  {mode === "hours" ? (
                    <>
                      {(["start_time", "end_time"] as const).map((field) => (
                        <td key={field} className="py-0.5 text-center">
                          <TimeBox
                            label={field === "start_time" ? "من" : "إلى"}
                            value={row[field]}
                            start={field === "end_time" ? row.start_time : undefined}
                            onCommit={(value, exact) => handleTimeCommit(date, field, value, exact)}
                            disabled={role !== MASTER_ROLE || row.is_day_off}
                            title={role !== MASTER_ROLE ? "المواعيد بتتسجل من شيت المقاول" : undefined}
                          />
                        </td>
                      ))}
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={row.actual_hours}
                          onChange={(e) => handleActualHoursChange(date, e.target.value)}
                          onBlur={() => saveRow(date)}
                          disabled={role !== MASTER_ROLE || row.is_day_off || workHours(row.start_time, row.end_time, row.lunch) != null}
                          title={role !== MASTER_ROLE ? "الساعات بتتسجل من شيت المقاول" : row.is_day_off ? "اليوم ده متعلّم إنه مشتغلش" : row.start_time ? "محسوبة من «من – إلى»" : undefined}
                          className="w-11 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="—"
                          value={row.overtime_hours}
                          onChange={(e) => handleOvertimeChange(date, e.target.value)}
                          onBlur={() => saveRow(date)}
                          disabled={row.is_paid_leave || role !== MASTER_ROLE || row.is_day_off || workHours(row.start_time, row.end_time, row.lunch) != null}
                          title={role !== MASTER_ROLE ? "الساعات بتتسجل من شيت المقاول" : row.is_day_off ? "اليوم ده متعلّم إنه مشتغلش" : undefined}
                          className="w-11 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder={Number(row.overtime_hours) > 0 ? "تلقائي" : "—"}
                          value={Number(row.overtime_hours) > 0 ? row.overtime_rate : ""}
                          onChange={(e) => updateRow(date, { overtime_rate: e.target.value })}
                          onBlur={() => saveRow(date)}
                          disabled={row.is_day_off || !(Number(row.overtime_hours) > 0)}
                          title={
                            Number(row.overtime_hours) > 0
                              ? "سعر الساعة الإضافية — لو سبتها فاضية بتتحسب اليومية ÷ الساعات الأساسية"
                              : "مفيش أوفر تايم في اليوم ده"
                          }
                          className="w-11 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={row.base_hours}
                          onChange={(e) => updateRow(date, { base_hours: e.target.value })}
                          onBlur={() => saveRow(date)}
                          disabled={role !== MASTER_ROLE || row.is_day_off}
                          title={role !== MASTER_ROLE ? "الساعات بتتسجل من شيت المقاول" : row.is_day_off ? "اليوم ده متعلّم إنه مشتغلش" : undefined}
                          className="w-11 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.day_rate}
                          onChange={(e) => updateRow(date, { day_rate: e.target.value })}
                          onBlur={() => saveRow(date)}
                          disabled={row.is_paid_leave || row.is_day_off}
                          title={row.is_day_off ? "اليوم ده متعلّم إنه مشتغلش" : undefined}
                          className="w-16 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="text"
                          placeholder={row.is_day_off ? "مشتغلش — السبب؟" : ""}
                          value={row.note}
                          onChange={(e) => updateRow(date, { note: e.target.value })}
                          onBlur={() => saveRow(date)}
                          disabled={role !== MASTER_ROLE}
                          title={role !== MASTER_ROLE ? "البيان بيتسجل من شيت المقاول" : undefined}
                          className="w-full min-w-[70px] rounded-md border border-slate-200 px-1.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-500"
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.fixed_value}
                          onChange={(e) => updateRow(date, { fixed_value: e.target.value })}
                          onBlur={() => saveRow(date)}
                          className="no-print w-28 rounded-lg border border-slate-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </td>
                      <td className="py-0.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.hassan_commission}
                          onChange={(e) => updateRow(date, { hassan_commission: e.target.value })}
                          onBlur={() => saveRow(date)}
                          className="no-print w-24 rounded-lg border border-slate-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </td>
                    </>
                  )}
                  <td className="py-0.5 font-semibold text-primary-dark whitespace-nowrap">
                    {row.id ? formatEGP(row.day_value) : ""}
                  </td>
                  <td className="no-print py-0.5 text-center">
                    {row.id && (
                      <button
                        type="button"
                        onClick={() => deleteDay(date)}
                        title="امسح اليوم ده خالص"
                        aria-label={`امسح يوم ${dayNum}`}
                        className="rounded p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {mode === "hours" && (
              <tr>
                <td colSpan={3} className="pt-3 text-sm font-bold text-slate-700">
                  إجمالي الأوفر تايم
                </td>
                <td colSpan={9} className="pt-3 text-sm font-bold text-slate-600">
                  {monthOvertimeHours} ساعة
                </td>
                <td className="no-print" />
              </tr>
            )}
            <tr>
              <td
                colSpan={mode === "hours" ? 11 : 5}
                className="pt-3 text-sm font-bold text-slate-700"
              >
                إجمالي الشهر
              </td>
              <td className="pt-3 text-sm font-bold text-primary-dark whitespace-nowrap">{formatEGP(monthTotal)}</td>
              <td className="no-print" />
            </tr>
          </tfoot>
        </table>
      </div>

      {mode === "hours" && (
        <div className="mt-4 bg-slate-50 rounded-xl p-3 text-sm">
          <div className="font-bold text-slate-600 mb-1">أيام الشغل في الشهر</div>
          <div className="text-slate-600">
            عدد الأيام اللي اشتغلت كامل: <span className="font-semibold text-primary-dark">{workDaysSummary.fullDays}</span> يوم
          </div>
          {workDaysSummary.partialGroups.size > 0 && (
            <div className="mt-1 space-y-0.5">
              {[...workDaysSummary.partialGroups.entries()]
                .sort((a, b) => b[0] - a[0])
                .map(([hours, days]) => (
                  <div key={hours} className="text-slate-500">
                    {days.length} {days.length === 1 ? "يوم اشتغل" : "أيام اشتغلوا"} {hours} {hours === 1 ? "ساعة" : "ساعات"} بس (يوم {days.join("، ")})
                  </div>
                ))}
            </div>
          )}
          <div className="mt-2 pt-2 border-t border-slate-200 text-slate-700">
            <div>
              أوفر تايم: <b>{workDaysSummary.overtimeHours}</b> ساعة
              {workDaysSummary.shortHours > 0 && (
                <>
                  {" "}· ساعات ناقصة (خصم): <b className="text-rose-600">{workDaysSummary.shortHours}</b> ساعة
                </>
              )}
              {workDaysSummary.lunchDays > 0 && (
                <>
                  {" "}· اشتغل ساعة الغدا: <b>{workDaysSummary.lunchDays}</b> يوم
                </>
              )}
            </div>
            <div className="font-bold text-primary-dark">
              إجمالي ساعات الشهر: {workDaysSummary.totalHours} ساعة = {Math.round((workDaysSummary.totalHours / 8) * 100) / 100} يوم (اليوم ٨ ساعات)
            </div>
          </div>
          {workDaysSummary.net && (workDaysSummary.net.deficit > 0 || workDaysSummary.net.overtime > 0) && (
            <div className="mt-2 pt-2 border-t border-slate-200 text-slate-600">
              <div>
                ساعات الخصم <span className="font-semibold">{workDaysSummary.net.deficit}</span> س − الأوفر تايم{" "}
                <span className="font-semibold">{workDaysSummary.net.overtime}</span> س
                {workDaysSummary.net.net < 0 ? (
                  <span className="font-bold text-red-600"> = ناقص {Math.abs(workDaysSummary.net.net)} س</span>
                ) : (
                  <span> = زيادة {workDaysSummary.net.net} س</span>
                )}
              </div>
              <div className={`font-semibold ${workDaysSummary.net.net < 0 ? "text-red-600" : "text-primary-dark"}`}>
                الصافي بعد ما الخصم يتشال من الأوفر: {workDaysSummary.net.fullDays} يوم كامل
                {workDaysSummary.net.extraHours > 0 ? ` + ${workDaysSummary.net.extraHours} ساعة` : ""}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
