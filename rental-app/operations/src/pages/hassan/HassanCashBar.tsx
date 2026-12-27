import { useEffect, useRef, useState } from "react";
import { hassanAccountApi } from "../../api/client";
import { formatEGP } from "../../utils/format";
import { hassanLabel } from "../../utils/paymentMethods";
import { AddTreasuryButton, RenameHassanTreasury } from "../../components/TreasuryAdmin";

// فوق صفحة صاحب الكوميشن: في خزنته كام، وله عند الشركة كام. بعد أي حركة
// بيتحدّث ويتلوّن لحظة عشان تاخد بالك.
export default function HassanCashBar() {
  const [s, setS] = useState<{ cash: number; owed: number } | null>(null);
  const [flash, setFlash] = useState(false);
  const timer = useRef<number>();
  useEffect(() => {
    const load = () => hassanAccountApi.cash().then(setS, () => setS(null));
    load();
    const onChange = () => {
      load().then(() => {
        setFlash(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setFlash(false), 4000);
      });
    };
    window.addEventListener("hassan-money-changed", onChange);
    return () => {
      window.removeEventListener("hassan-money-changed", onChange);
      window.clearTimeout(timer.current);
    };
  }, []);
  if (!s) return null;
  return (
    <div
      className={[
        "no-print sticky top-14 z-20 rounded-card shadow-card px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-1 transition-colors",
        flash ? "bg-emerald-50 ring-2 ring-emerald-300" : "bg-white",
      ].join(" ")}
    >
      {flash && <span className="text-xs font-bold text-emerald-700">اتسجل ✓</span>}
      <div className="text-sm text-slate-600">
        في {hassanLabel()} <RenameHassanTreasury /> <b className={`text-base ${s.cash < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatEGP(s.cash)}</b>
      </div>
      <div className="text-sm text-slate-600">
        وله عند الشركة <b className="text-base text-primary-dark">{formatEGP(s.owed)}</b>
      </div>
      <AddTreasuryButton className="!py-1 !px-2.5 text-xs ms-auto" />
      {s.cash < 0 && <div className="text-[11px] text-rose-600 w-full">صرف من خزنته أكتر من اللي اتحوّله — حوّله من صفحة الكوميشن.</div>}
    </div>
  );
}
