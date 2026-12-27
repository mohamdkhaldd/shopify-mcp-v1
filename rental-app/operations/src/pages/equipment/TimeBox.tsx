import { useEffect, useState } from "react";

// خانة «من / إلى» الصغيرة: بتكتب الساعة رقم بس (8 أو 5 أو 8:30) بدل خانة
// الوقت الكبيرة. القيمة المتخزنة زي ما هي "HH:MM" بنظام ٢٤ ساعة.

const pad = (n: number) => String(n).padStart(2, "0");

/** "8" → "08:00"، "8:30" أو "8.30" أو "8.5" → "08:30". غلط = null، فاضي = "". */
export function parseHour(text: string): string | null {
  const t = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,،]/g, ".");
  if (!t) return "";
  const m = /^(\d{1,2})(?:([:.])(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const hour = Number(m[1]);
  let minute = 0;
  if (m[3]) minute = m[2] === "." && m[3].length === 1 ? Number(m[3]) * 6 : Number(m[3]);
  if (hour > 24 || minute > 59) return null;
  return `${pad(hour % 24)}:${pad(minute)}`;
}

/** «من 8 إلى 5» معناها ٥ العصر: لو البداية الصبح و«إلى» مش بعدها، بتبقى بالليل (+١٢). */
export function fixEnd(start: string, end: string): string {
  if (!start || !end || start > "12:00" || end > start || end >= "12:00") return end;
  return `${pad(Number(end.slice(0, 2)) + 12)}${end.slice(2)}`;
}

const short = (hhmm: string) => {
  const [h, m] = hhmm.split(":");
  return m === "00" ? String(Number(h)) : `${Number(h)}:${m}`;
};

/** اللي بيظهر في الخانة: 17:00 بعد بداية 8 بتظهر "5". */
export function showHour(value: string, start?: string): string {
  if (!value) return "";
  if (start && value >= "13:00") {
    const half = `${pad(Number(value.slice(0, 2)) - 12)}${value.slice(2)}`;
    if (fixEnd(start, half) === value) return short(half);
  }
  return short(value);
}

interface TimeBoxProps {
  value: string;
  /** بداية اليوم — بتتبعت لخانة «إلى» بس */
  start?: string;
  onCommit: (value: string) => void;
  disabled?: boolean;
  title?: string;
  label: string;
}

export default function TimeBox({ value, start, onCommit, disabled, title, label }: TimeBoxProps) {
  const shown = showHour(value, start);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);

  function commit() {
    if (text === shown) return;
    const parsed = parseHour(text);
    if (parsed == null) setText(shown);
    else onCommit(parsed);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      disabled={disabled}
      title={title ?? (value ? `${label}: ${value}` : `${label} (اكتب رقم الساعة)`)}
      className="w-11 text-center rounded-md border border-slate-200 px-0.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:bg-slate-100 disabled:text-slate-500"
    />
  );
}
