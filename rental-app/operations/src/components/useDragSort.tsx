import { PointerEvent as RPointerEvent, useEffect, useRef, useState } from "react";
import { orderApi } from "../api/client";
import { toast } from "./Dialogs";

// الترتيب بالسحب على الصفحة نفسها: في كل مربع ☰ — تمسكه (بالصباع أو الماوس)
// وتشد المربع كله لمكانه، وأول ما تسيبه الترتيب بيتحفظ لوحده.
export function useDragSort<T extends { id: number }>(items: T[], table: "employees" | "contractors" | "partners" | "equipment", onSaved?: () => void) {
  const [list, setList] = useState(items);
  const [drag, setDrag] = useState<number | null>(null);
  const box = useRef<HTMLDivElement & HTMLTableSectionElement>(null);
  const start = useRef<string>("");
  useEffect(() => {
    if (drag == null) setList(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const moveTo = (x: number, y: number) => {
    if (drag == null || !box.current) return;
    const nodes = [...box.current.querySelectorAll<HTMLElement>("[data-sort-id]")];
    let best: { id: number; d: number } | null = null;
    for (const n of nodes) {
      const r = n.getBoundingClientRect();
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (!best || d < best.d) best = { id: Number(n.dataset.sortId), d };
    }
    if (!best || best.id === drag) return;
    setList((cur) => {
      const from = cur.findIndex((i) => i.id === drag);
      const to = cur.findIndex((i) => i.id === best!.id);
      if (from < 0 || to < 0) return cur;
      const next = [...cur];
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  };
  const finish = async () => {
    if (drag == null) return;
    setDrag(null);
    const ids = list.map((i) => i.id);
    if (ids.join(",") === start.current) return;
    await orderApi.save(table, ids);
    toast("اتحفظ الترتيب");
    onSaved?.();
  };

  return {
    list,
    drag,
    containerProps: {
      ref: box,
      onPointerMove: (e: RPointerEvent) => drag != null && moveTo(e.clientX, e.clientY),
      onPointerUp: finish,
      onPointerCancel: finish,
      onPointerLeave: finish,
    },
    itemProps: (id: number) => ({ "data-sort-id": id }),
    isDragging: (id: number) => drag === id,
    handleProps: (id: number) => ({
      role: "button" as const,
      "aria-label": "اسحب عشان ترتب",
      title: "امسك هنا واسحب عشان ترتب",
      style: { touchAction: "none" as const },
      className: "no-print cursor-grab active:cursor-grabbing select-none text-slate-400 hover:text-slate-700 text-xl leading-none px-1.5 py-1 rounded-lg hover:bg-slate-100",
      onPointerDown: (e: RPointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
        start.current = list.map((i) => i.id).join(",");
        setDrag(id);
      },
      onClick: (e: { stopPropagation: () => void; preventDefault: () => void }) => {
        e.stopPropagation();
        e.preventDefault();
      },
    }),
  };
}
