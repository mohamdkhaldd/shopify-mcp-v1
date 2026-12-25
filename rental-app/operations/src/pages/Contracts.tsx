import { FormEvent, useEffect, useState } from "react";
import Icon from "../components/Icon";
import Modal from "../components/Modal";
import { ask } from "../components/Dialogs";
import { Contract, contractsApi } from "../api/client";
import { compressImageFile } from "../utils/image";
import { daysUntil, dueText } from "./Obligations";

const cls = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm bg-white w-full";
const KINDS = ["عقد شراكة", "عقد معدة", "ترخيص", "تأمين"];
const errorText = (x: unknown) => (x as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

// العقود: صور عقود الشراكات والمعدات والتراخيص. لو ليها نهاية بيبان ناقص كام
// يوم، ولو من غير تاريخ فهي محفوظة في السيستم بس.
export default function Contracts() {
  const [list, setList] = useState<Contract[]>([]);
  const [edit, setEdit] = useState<Partial<Contract> | null>(null);
  const [view, setView] = useState<Contract | null>(null);
  const refresh = () => contractsApi.list().then(setList);
  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">العقود</h1>
          <p className="text-sm text-slate-500 mt-1">صور عقود الشراكات والمعدات والتراخيص. اللي ليه تاريخ نهاية بيبان ناقص له كام يوم.</p>
        </div>
        <button onClick={() => setEdit({})} className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-bold hover:bg-primary-dark">
          + مستند
        </button>
      </div>

      {list.length === 0 ? (
        <div className="bg-white rounded-card shadow-card p-8 text-center text-slate-400">لسه مفيش مستندات.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((c) => {
            const d = c.end_date ? daysUntil(c.end_date) : null;
            const tone = d == null ? "bg-slate-100 text-slate-600" : d < 0 ? "bg-rose-50 text-rose-700" : d <= 30 ? "bg-amber-50 text-amber-700" : "bg-primary-light text-primary-dark";
            return (
              <div key={c.id} className="bg-white rounded-card shadow-card overflow-hidden flex flex-col">
                <button onClick={() => setView(c)} className="h-40 bg-slate-100 flex items-center justify-center text-slate-300">
                  {c.cover ? <img src={c.cover} alt="" className="w-full h-full object-cover" /> : <Icon name="doc" className="w-10 h-10" />}
                </button>
                <div className="p-4 space-y-1 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <b className="text-slate-800">{c.title}</b>
                    <span className={`text-xs font-bold rounded-lg px-2 py-1 whitespace-nowrap ${tone}`}>
                      {d == null ? "محفوظ" : d < 0 ? `خلص من ${-d} يوم` : `يخلص ${dueText(d)}`}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {[c.kind, c.end_date && `لحد ${c.end_date}`, `${c.pages} صورة`].filter(Boolean).join(" · ")}
                  </div>
                  {c.note && <div className="text-xs text-slate-500">{c.note}</div>}
                </div>
                <div className="flex gap-3 px-4 pb-3">
                  <button onClick={() => setEdit(c)} className="text-xs font-bold text-slate-500 hover:text-primary-dark">
                    <Icon name="edit" className="w-3.5 h-3.5" /> تعديل / إضافة صور
                  </button>
                  <button
                    onClick={async () => {
                      if (!(await ask(`تمسح «${c.title}» بكل صوره؟`))) return;
                      await contractsApi.remove(c.id);
                      refresh();
                    }}
                    className="text-xs font-bold text-rose-500"
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" /> مسح
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {edit && <EditDialog doc={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      {view && <PagesDialog doc={view} onClose={() => { setView(null); refresh(); }} />}
    </div>
  );
}

function EditDialog({ doc, onClose, onSaved }: { doc: Partial<Contract>; onClose: () => void; onSaved: () => void }) {
  const [c, setC] = useState<Partial<Contract>>(doc);
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await contractsApi.save({ id: c.id, title: c.title ?? "", kind: c.kind ?? null, end_date: c.end_date || null, note: c.note ?? null, images });
      onSaved();
    } catch (x) {
      setError(errorText(x));
    }
  }
  return (
    <Modal title={c.id ? "تعديل المستند" : "مستند جديد"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-slate-600 sm:col-span-2">
          اسم المستند
          <input value={c.title ?? ""} onChange={(e) => setC({ ...c, title: e.target.value })} placeholder="زي: عقد شراكة اللودر" className={cls} autoFocus />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-600">
          النوع (اختياري)
          <input list="contract-kinds" value={c.kind ?? ""} onChange={(e) => setC({ ...c, kind: e.target.value })} className={cls} />
          <datalist id="contract-kinds">
            {KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-600">
          بيخلص يوم (لو ليه نهاية)
          <input type="date" value={c.end_date ?? ""} onChange={(e) => setC({ ...c, end_date: e.target.value })} className={cls} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-600 sm:col-span-2">
          صور المستند (ممكن أكتر من صورة)
          <input
            type="file"
            accept="image/*"
            multiple
            className="text-sm"
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              setBusy(true);
              try {
                setImages(await Promise.all(files.map((f) => compressImageFile(f))));
              } catch (x) {
                setError(errorText(x));
              }
              setBusy(false);
            }}
          />
          <div className="flex flex-wrap gap-2">
            {images.map((src, i) => (
              <img key={i} src={src} alt="" className="h-20 rounded-lg object-cover" />
            ))}
          </div>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-600 sm:col-span-2">
          ملاحظة
          <input value={c.note ?? ""} onChange={(e) => setC({ ...c, note: e.target.value })} className={cls} />
        </label>
        {error && <div className="sm:col-span-2 text-sm text-rose-600 font-semibold">{error}</div>}
        <button type="submit" disabled={busy || !c.title?.trim()} className="sm:col-span-2 bg-primary text-white rounded-lg py-2.5 text-sm font-bold disabled:opacity-50">
          {busy ? "بيجهز الصور…" : "حفظ"}
        </button>
      </form>
    </Modal>
  );
}

function PagesDialog({ doc, onClose }: { doc: Contract; onClose: () => void }) {
  const [pages, setPages] = useState<{ id: number; image: string }[] | null>(null);
  const load = () => contractsApi.pages(doc.id).then(setPages);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);
  return (
    <Modal title={doc.title} onClose={onClose}>
      <div className="space-y-4">
        {pages && !pages.length && <div className="text-sm text-slate-400">مفيش صور — ضيفها من «تعديل».</div>}
        {pages?.map((p) => (
          <div key={p.id}>
            <img src={p.image} alt="" className="w-full rounded-lg border border-slate-200" />
            <div className="no-print flex gap-4 mt-1">
              <a href={p.image} download={`${doc.title}-${p.id}.jpg`} className="text-xs font-bold text-primary">
                حمّل الصورة
              </a>
              <button
                onClick={async () => {
                  if (!(await ask("تمسح الصورة دي؟"))) return;
                  await contractsApi.removePage(p.id);
                  load();
                }}
                className="text-xs font-bold text-rose-500"
              >
                امسح الصورة
              </button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
