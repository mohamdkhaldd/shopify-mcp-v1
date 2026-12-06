import { useEffect, useState } from "react";
import { ask } from "../components/Dialogs";
import { appApi, confirmSetting, feeAmount, feeRulesApi, syncApi, systemApi } from "../api/client";
import { AppUpdateStatus, SyncStatus } from "../api/types";
import Icon from "../components/Icon";
import DriversTab from "./settings/DriversTab";
import EquipmentTab from "./settings/EquipmentTab";
import ContractorsTab from "./settings/ContractorsTab";
import PartnersTab from "./settings/PartnersTab";
import ExpenseCategoriesTab from "./settings/ExpenseCategoriesTab";
import { ApkUpdateButton } from "../components/DeviceBars";
import { useBrand } from "../brand";
import { shell } from "../shell";
import { person, personIsSet, savePerson, usePerson } from "../person";

type TabId = "partners" | "drivers" | "equipment" | "contractors" | "expenseCategories";

const tabs: { id: TabId; label: string; icon: string }[] = [
  { id: "partners", label: "الشركاء", icon: "partners" },
  { id: "drivers", label: "السائقين", icon: "salaries" },
  { id: "equipment", label: "المعدات", icon: "equipment" },
  { id: "contractors", label: "المقاولين", icon: "contractors" },
  { id: "expenseCategories", label: "أنواع المصروفات", icon: "treasury" },
];

// الترخيص (MK-Tech): الشركة اللي البرنامج متفعّل باسمها، والتبديل لبرنامج
// التأجير لو الكود بيفتحه كمان (البرنامج بيقفل ويفتح تاني على التأجير).
function LicensePanel() {
  const brand = useBrand();
  if (!brand.customer) return null;
  return (
    <div className="bg-white rounded-card shadow-card p-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-bold text-slate-700 mb-1">الترخيص</h2>
        <p className="text-sm text-slate-600">
          البرنامج متفعّل باسم: <span className="font-bold">{brand.customer}</span>
        </p>
        <p className="text-xs text-slate-400 mt-1">الاسم واللوجو اللي بيظهروا في البرنامج والطباعة جايين مع كود التفعيل.</p>
      </div>
      {brand.products.includes("rental") && (
        <button
          onClick={() => window.api?.invoke("shell:open", { product: "rental" })}
          className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark"
        >
          افتح برنامج التأجير
        </button>
      )}
    </div>
  );
}

// اسم الشخص اللي بياخد الكوميشن — بيظهر في القائمة وفي صفحته وفي كل مكان
// الكوميشن بيتذكر فيه، وبيتزامن على كل أجهزة الشركة.
function PersonPanel() {
  const current = usePerson();
  const [value, setValue] = useState(personIsSet() ? current : "");
  const [saved, setSaved] = useState(false);
  const dirty = value.trim() !== (personIsSet() ? current : "");
  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-700 mb-1">صاحب الكوميشن</h2>
      <p className="text-xs text-slate-400 mb-3">اسم الشخص اللي بياخد كوميشن على تأجير المعدات — صفحته في القائمة بتتسمّى باسمه.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
          placeholder="مثلًا: أحمد"
          className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm w-48"
        />
        <button
          disabled={!value.trim() || !dirty}
          onClick={() => savePerson(value).then(() => setSaved(true))}
          className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
        >
          احفظ
        </button>
        {saved && <span className="text-sm text-primary-dark font-semibold">اتحفظ</span>}
      </div>
    </div>
  );
}

// باسورد الشركة (اختياري، متخزّن على السيرفر): بيتطلب على كل أجهزة الشركة لما
// MK-Tech يفتح، وبعد "قفل"، ولما الكود يتكتب على جهاز جديد. تغييره محتاج نت.
function PasswordPanel() {
  const [has, setHas] = useState<boolean | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    shell.info().then((i) => setHas(i ? !!i.hasPassword : null), () => {});
  }, []);
  if (has === null) return null;

  async function save(remove: boolean) {
    if (!remove && next !== again) return setMsg({ ok: false, text: "الباسورد الجديد مش زي التأكيد" });
    const r = await shell.setPassword(current, remove ? "" : next);
    if (!r.ok) return setMsg({ ok: false, text: r.message ?? "حصلت مشكلة" });
    setHas(!remove);
    setCurrent("");
    setNext("");
    setAgain("");
    setMsg({ ok: true, text: remove ? "الباسورد اتشال" : "الباسورد اتحفظ لكل أجهزة الشركة" });
  }

  const input = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm w-36";
  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-700 mb-1">باسورد الشركة {has ? "— شغال" : ""}</h2>
      <p className="text-xs text-slate-400 mb-3">
        باسورد واحد لكل أجهزة الشركة: بيتطلب لما البرنامج يفتح، وبعد ما تدوس "قفل"، ولما حد يدخل الكود على جهاز جديد. تغييره محتاج نت — ولو اتنسى، MK-Tech تمسحه.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {has && (
          <div>
            <label className="block text-xs text-slate-400 mb-1">الباسورد الحالي</label>
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} className={input} />
          </div>
        )}
        <div>
          <label className="block text-xs text-slate-400 mb-1">{has ? "الباسورد الجديد" : "الباسورد"}</label>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className={input} />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">اكتبه تاني</label>
          <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
        </div>
        <button
          disabled={!next}
          onClick={() => save(false)}
          className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
        >
          {has ? "غيّر الباسورد" : "حط باسورد"}
        </button>
        {has && (
          <button
            disabled={!current}
            onClick={() => save(true)}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-rose-600 border border-rose-200 hover:bg-rose-50 disabled:opacity-50"
          >
            شيل الباسورد
          </button>
        )}
      </div>
      {msg && <div className={`text-sm font-semibold mt-2 ${msg.ok ? "text-primary-dark" : "text-rose-600"}`}>{msg.text}</div>}
    </div>
  );
}

// عمولة التحويل لكل حساب (انستا باي: ٠٫١٪، أقل حاجة ٠٫٥ ج، أقصى ٢٠ ج).
// بتتخصم بس لما تختار "تحويل" وإنت بتسجل الحركة — "دفع" من غير عمولة.
const FEE_ACCOUNTS = [
  ["instapay", "انستا باي"],
  ["wallet", "اكسيس باي"],
  ["vodafone_cash", "فودفون كاش"],
] as const;
function TransferFees() {
  const [rules, setRules] = useState<Record<string, { pct: string; min: string; max: string }>>({});
  const [msg, setMsg] = useState("");
  useEffect(() => {
    feeRulesApi.get().then((r) => {
      const out: Record<string, { pct: string; min: string; max: string }> = {};
      for (const [k] of FEE_ACCOUNTS) out[k] = { pct: String(r[k]?.pct ?? ""), min: String(r[k]?.min ?? ""), max: r[k]?.max == null ? "" : String(r[k]?.max) };
      setRules(out);
    });
  }, []);
  async function save() {
    const out: Record<string, { pct: number; min: number; max: number | null }> = {};
    for (const [k] of FEE_ACCOUNTS) {
      const r = rules[k];
      if (!r || (!r.pct && !r.min)) continue;
      out[k] = { pct: Number(r.pct) || 0, min: Number(r.min) || 0, max: r.max.trim() ? Number(r.max) : null };
    }
    await feeRulesApi.set(out);
    setMsg("اتحفظ");
  }
  const input = "rounded-lg border border-slate-200 px-2 py-1.5 text-sm w-20";
  return (
    <div className="bg-white rounded-card shadow-card p-5">
      <h2 className="font-bold text-slate-700 mb-1">عمولة التحويل</h2>
      <p className="text-xs text-slate-400 mb-3">لما فلوس تطلع من الحساب ده، البرنامج يسألك «تحويل ولا دفع؟» — التحويل بتتخصم عليه العمولة دي، والدفع من غير. سيبها فاضية لو الحساب ملوش عمولة.</p>
      <div className="grid gap-2">
        {FEE_ACCOUNTS.map(([k, label]) => {
          const r = rules[k] ?? { pct: "", min: "", max: "" };
          const set = (patch: Partial<typeof r>) => setRules((x) => ({ ...x, [k]: { ...r, ...patch } }));
          const example = feeAmount({ pct: Number(r.pct), min: Number(r.min), max: r.max ? Number(r.max) : null }, 5000);
          return (
            <div key={k} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-24 font-semibold text-slate-700">{label}</span>
              <input className={input} value={r.pct} onChange={(e) => set({ pct: e.target.value })} placeholder="٪" inputMode="decimal" />
              <span className="text-slate-400">٪ — أقل حاجة</span>
              <input className={input} value={r.min} onChange={(e) => set({ min: e.target.value })} placeholder="ج" inputMode="decimal" />
              <span className="text-slate-400">— أقصى</span>
              <input className={input} value={r.max} onChange={(e) => set({ max: e.target.value })} placeholder="من غير حد" inputMode="decimal" />
              {example > 0 && <span className="text-xs text-slate-400">(تحويل ٥٠٠٠ ج = عمولة {example} ج)</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={save} className="bg-primary text-white rounded-lg px-4 py-1.5 text-sm font-semibold">
          حفظ
        </button>
        {msg && <span className="text-sm text-emerald-600 font-semibold">{msg}</span>}
      </div>
    </div>
  );
}

// تأكيد قبل أي إضافة أو مسح — بيتحفظ على الجهاز ده بس.
function ConfirmToggle() {
  const [on, setOn] = useState(confirmSetting.get());
  return (
    <div className="bg-white rounded-card shadow-card p-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-bold text-slate-700 mb-1">تأكيد قبل الإضافة والمسح</h2>
        <p className="text-xs text-slate-400">قبل ما أي حاجة تتسجل أو تتمسح، البرنامج يقولك "إنت بتسجّل كذا — موافق؟".</p>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            confirmSetting.set(e.target.checked);
            setOn(e.target.checked);
          }}
          className="w-5 h-5 accent-primary"
        />
        {on ? "شغال" : "مقفول"}
      </label>
    </div>
  );
}

export default function Settings() {
  const [active, setActive] = useState<TabId>("partners");
  const [resetting, setResetting] = useState(false);

  const [version, setVersion] = useState("");
  const [checking, setChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [deviceName, setDeviceName] = useState("");
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    appApi.getVersion().then(setVersion);
    const load = () =>
      syncApi.status().then((s) => {
        setSyncStatus(s);
        setDeviceName((prev) => prev || s.deviceName);
      });
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, []);

  async function handleCheckForUpdate() {
    setChecking(true);
    setUpdateResult(null);
    const result = await appApi.checkForUpdate();
    setUpdateResult(result);
    setChecking(false);
  }

  async function handleInstallUpdate() {
    setInstalling(true);
    await appApi.installUpdate();
  }

  async function handleSyncNow() {
    setSyncing(true);
    setSyncStatus(await syncApi.now());
    setSyncing(false);
  }

  async function handleSaveDeviceName() {
    if (!deviceName.trim()) return;
    setSyncStatus(await syncApi.setDeviceName(deviceName));
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 2000);
  }

  async function handleResetAll() {
    const step1 = await ask(
      `هتمسح كل السركي والمقاول ومصروفات المعدات والسلف والحوافز ودفعات المقاولين والشركاء وحساب ${person()} — المعدات والشركاء والسائقين والمقاولين هيفضلوا زي ما هما. متأكد؟`
    );
    if (!step1) return;
    const step2 = await ask("تأكيد أخير: مفيش رجوع بعد كده. تمسح كل السركي والمصروفات فعلاً؟");
    if (!step2) return;
    setResetting(true);
    await systemApi.resetAll();
    window.location.reload();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">الإعدادات</h1>
        <p className="text-sm text-slate-500 mt-1">
          أي حاجة تضيفها هنا تظهر تلقائيًا في كل الشاشات والتقارير المرتبطة بيها — من غير أي خطوة إضافية.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              onClick={() => setActive(tab.id)}
              className={[
                "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                isActive
                  ? "bg-primary text-white shadow-sm"
                  : "bg-white text-slate-600 hover:bg-primary-light hover:text-primary-dark shadow-card",
              ].join(" ")}
            >
              <Icon name={tab.icon} className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {active === "partners" && <PartnersTab />}

      {active === "drivers" && <DriversTab />}

      {active === "equipment" && <EquipmentTab />}

      {active === "contractors" && <ContractorsTab />}

      {active === "expenseCategories" && <ExpenseCategoriesTab />}

      <LicensePanel />

      <PersonPanel />

      <PasswordPanel />

      <ConfirmToggle />
      <TransferFees />

      <div className="bg-white rounded-card shadow-card p-5">
        <h2 className="font-bold text-slate-700 mb-1">الإصدار والتحديثات</h2>
        <p className="text-xs text-slate-400 mb-3">
          النسخة الحالية: <span className="font-semibold text-slate-600">{version || "..."}</span>
        </p>

        {updateResult?.state === "downloaded" ? (
          <div className="space-y-2">
            <p className="text-sm text-primary-dark font-semibold">
              فيه تحديث جاهز (نسخة {updateResult.version}) — دوس عشان يقفل البرنامج ويفتح تاني بالنسخة الجديدة.
            </p>
            <button
              onClick={handleInstallUpdate}
              disabled={installing}
              className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
            >
              {installing ? "جاري إعادة التشغيل..." : "ثبّت وأعد التشغيل الآن"}
            </button>
          </div>
        ) : (
          <button
            onClick={handleCheckForUpdate}
            disabled={checking}
            className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {checking ? "جاري التحقق..." : "تحقق من وجود تحديث"}
          </button>
        )}

        {updateResult?.state === "apk" && updateResult.url && (
          <div className="mt-2 space-y-1">
            <p className="text-sm text-primary-dark font-semibold">فيه نسخة جديدة للتابلت ({updateResult.version}).</p>
            <ApkUpdateButton update={updateResult} />
          </div>
        )}
        {updateResult?.state === "not-available" && (
          <p className="text-xs text-slate-400 mt-2">البرنامج عندك أحدث نسخة متاحة.</p>
        )}
        {updateResult?.state === "error" && (
          <p className="text-xs text-rose-500 mt-2">حصل خطأ وقت التحقق — تأكد من الاتصال بالإنترنت وحاول تاني.</p>
        )}
        {updateResult?.state === "dev" && (
          <p className="text-xs text-slate-400 mt-2">التحديث التلقائي شغال بس في النسخة المثبّتة فعليًا على الجهاز.</p>
        )}
      </div>

      <div className="bg-white rounded-card shadow-card p-5">
        <h2 className="font-bold text-slate-700 mb-1">المزامنة بين الأجهزة (اللاب والتابلت)</h2>
        <p className="text-xs text-slate-400 mb-3">
          أي إضافة أو تعديل أو مسح على أي جهاز بيوصل التاني في ثواني لوحده. لو النت فصل، التعديلات بتستنى وبتتبعت أول ما يرجع.
        </p>
        {!syncStatus ? (
          <div className="text-sm text-slate-400">جاري التحميل...</div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">اسم الجهاز ده (بيظهر في سجل التعديلات)</label>
                <input
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="زي: اللاب أو التابلت"
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm w-48"
                />
              </div>
              <button
                onClick={handleSaveDeviceName}
                disabled={!deviceName.trim() || deviceName.trim() === syncStatus.deviceName}
                className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {nameSaved ? "✓ اتحفظ" : "حفظ الاسم"}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-sm">
              <div className={`rounded-xl py-2.5 text-center ${syncStatus.online ? "bg-primary-light" : "bg-rose-50"}`}>
                <div className="text-xs text-slate-500">الحالة</div>
                <div className={`font-bold ${syncStatus.online ? "text-primary-dark" : "text-rose-600"}`}>
                  {syncStatus.online ? "● متصل" : syncStatus.needsLogin ? "محتاج الباسورد" : "● مش متصل"}
                </div>
              </div>
              <div className="rounded-xl py-2.5 text-center bg-slate-50">
                <div className="text-xs text-slate-500">آخر مزامنة</div>
                <div className="font-bold text-slate-700">
                  {syncStatus.lastSyncAt ? new Date(syncStatus.lastSyncAt).toLocaleTimeString("ar-EG") : "—"}
                </div>
              </div>
              <div className={`rounded-xl py-2.5 text-center ${syncStatus.pending ? "bg-amber-50" : "bg-slate-50"}`}>
                <div className="text-xs text-slate-500">تعديلات لسه متبعتتش</div>
                <div className={`font-bold ${syncStatus.pending ? "text-amber-700" : "text-slate-700"}`}>{syncStatus.pending}</div>
              </div>
              <div className="rounded-xl py-2.5 text-center bg-slate-50">
                <div className="text-xs text-slate-500">مستنية بيانات تانية</div>
                <div className="font-bold text-slate-700">{syncStatus.deferred}</div>
              </div>
            </div>
            {syncStatus.lastError && !syncStatus.online && (
              <p className="text-xs text-rose-500">آخر خطأ: {syncStatus.lastError}</p>
            )}
            <button
              onClick={handleSyncNow}
              disabled={syncing}
              className="bg-primary text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-primary-dark disabled:opacity-50"
            >
              {syncing ? "جاري المزامنة..." : "زامن دلوقتي"}
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-card shadow-card p-5 border border-rose-100">
        <h2 className="font-bold text-rose-600 mb-1">منطقة الخطر</h2>
        <p className="text-xs text-slate-400 mb-3">
          بيمسح كل السركي والمقاول ومصروفات المعدات والسلف والحوافز ودفعات المقاولين والشركاء وحساب {person()}، عشان تبدأ
          شهر جديد فاضي — من غير ما يمسح المعدات ولا الشركاء ولا نسبهم ولا السائقين ولا المقاولين، دول بيفضلوا زي
          ما هما.
        </p>
        <button
          onClick={handleResetAll}
          disabled={resetting}
          className="text-sm font-semibold text-rose-600 border border-rose-200 rounded-xl px-4 py-2 hover:bg-rose-50 disabled:opacity-50"
        >
          {resetting ? "جاري المسح..." : "مسح كل السركي والمصروفات وابدأ شهر جديد"}
        </button>
      </div>
    </div>
  );
}
