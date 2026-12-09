import { FormEvent, useState } from "react";
import Modal from "./Modal";
import Icon from "./Icon";
import { treasuryRenameApi } from "../api/client";
import { hassanLabel } from "../utils/paymentMethods";
import { person } from "../person";

const cls = "rounded-lg border border-slate-200 px-2 py-2 text-sm bg-white w-full";
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

// «+ إضافة خزنة»: كارت جديد باسمك (بنك كذا، محفظة…) بيظهر في الخزنة وفي كل أماكن الدفع
export function AddTreasuryButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await treasuryRenameApi.create(name);
      setOpen(false);
      setName("");
      window.dispatchEvent(new Event("account-labels-changed"));
    } catch (x) {
      setError(clean(x));
    }
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className={`no-print rounded-xl px-3 py-2 text-sm font-semibold bg-white shadow-card text-slate-600 hover:text-primary-dark ${className}`}>
        + إضافة خزنة
      </button>
      {open && (
        <Modal title="خزنة جديدة" onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="grid gap-3 text-sm">
            <label className="grid gap-1 font-semibold text-slate-600">
              اسم الخزنة
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="زي: بنك مصر، محفظة أحمد" className={cls} />
            </label>
            <p className="text-xs text-slate-400">بتبدأ برصيد صفر — تقدر تكتب رصيد البداية من كارتها في صفحة الخزنة.</p>
            {error && <div className="text-rose-600 font-semibold">{error}</div>}
            <button type="submit" disabled={!name.trim()} className="bg-primary text-white rounded-lg py-2.5 font-bold disabled:opacity-50">
              أضف
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

// اسم خزنة صاحب الكوميشن بإيدك (بدل «خزنة <الاسم>»)
export function RenameHassanTreasury() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <>
      <button
        onClick={() => {
          setName(hassanLabel());
          setOpen(true);
        }}
        className="no-print text-slate-400 hover:text-primary align-middle"
        title="غيّر اسم الخزنة"
        aria-label="غيّر اسم الخزنة"
      >
        <Icon name="edit" className="w-3.5 h-3.5" />
      </button>
      {open && (
        <Modal title={`اسم خزنة ${person()}`} onClose={() => setOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await treasuryRenameApi.renameHassan(name);
              setOpen(false);
              window.dispatchEvent(new Event("account-labels-changed"));
            }}
            className="grid gap-3 text-sm"
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="زي: بنك كذا" className={cls} />
            <button type="submit" className="bg-primary text-white rounded-lg py-2.5 font-bold">
              حفظ
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
