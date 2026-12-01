import { useRef, useState } from "react";
import Modal from "./Modal";
import { orderApi } from "../api/client";

type Item = { id: number; name: string };

// زرار «رتّب»: بيفتح القايمة، تمسك أي اسم من الـ ☰ وتشده لفوق أو لتحت
// (بالصباع على التابلت/الموبايل أو بالماوس)، وتدوس «احفظ الترتيب».
export default function ReorderButton({ table, items, label, onSaved }: { table: "employees" | "contractors" | "partners" | "equipment"; items: Item[]; label: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  if (items.length < 2) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="no-print flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold bg-white text-slate-700 hover:bg-slate-50 shadow-card">
        <span aria-hidden>☰</span> رتّب {label}
      </button>
      {open && (
        <Dialog
          table={table}
          items={items}
          label={label}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onSaved();
          }}
        />
      )}
    </>
  );
}

function Dialog({ table, items, label, onClose, onSaved }: { table: string; items: Item[]; label: string; onClose: () => void; onSaved: () => void }) {
  const [list, setList] = useState(items);
  const [drag, setDrag] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLUListElement>(null);

  // بنشوف الصباع/الماوس فوق أنهي سطر ونحرّك السطر المسحوب لمكانه
  const moveTo = (clientY: number) => {
    if (drag == null || !box.current) return;
    const rows = [...box.current.children] as HTMLElement[];
    let target = rows.findIndex((r) => {
      const b = r.getBoundingClientRect();
      return clientY < b.top + b.height / 2;
    });
    if (target < 0) target = rows.length;
    const from = list.findIndex((x) => x.id === drag);
    if (from < 0) return;
    if (target > from) target -= 1;
    if (target === from) return;
    const next = [...list];
    const [it] = next.splice(from, 1);
    next.splice(target, 0, it);
    setList(next);
  };
  const step = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };

  async function save() {
    setBusy(true);
    try {
      await orderApi.save(table, list.map((x) => x.id));
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`رتّب ${label}`} onClose={onClose}>
      <p className="text-xs text-slate-500 mb-3">امسك السطر من ☰ واسحبه لمكانه — أو استخدم الأسهم. أول واحد هيظهر الأول في كل مكان.</p>
      <ul
        ref={box}
        className="space-y-1.5 select-none touch-none"
        onPointerMove={(e) => drag != null && moveTo(e.clientY)}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        {list.map((x, i) => (
          <li
            key={x.id}
            className={[
              "flex items-center gap-3 rounded-xl border px-3 py-2.5 bg-white transition-shadow",
              drag === x.id ? "border-primary shadow-lg ring-2 ring-primary/30" : "border-slate-200",
            ].join(" ")}
          >
            <span
              onPointerDown={(e) => {
                (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                setDrag(x.id);
              }}
              className="cursor-grab active:cursor-grabbing text-slate-400 text-xl leading-none px-1 py-1"
              aria-label="اسحب"
            >
              ☰
            </span>
            <span className="w-6 text-xs text-slate-400">{i + 1}</span>
            <span className="flex-1 font-semibold text-slate-800">{x.name}</span>
            <button onClick={() => step(i, -1)} disabled={i === 0} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="لفوق">
              ▲
            </button>
            <button onClick={() => step(i, 1)} disabled={i === list.length - 1} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="لتحت">
              ▼
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        <button onClick={save} disabled={busy} className="bg-primary text-white rounded-lg px-5 py-2 text-sm font-bold disabled:opacity-50">
          {busy ? "بنحفظ…" : "احفظ الترتيب"}
        </button>
        <button onClick={onClose} className="bg-slate-100 text-slate-600 rounded-lg px-4 py-2 text-sm font-bold">
          إلغاء
        </button>
      </div>
    </Modal>
  );
}
