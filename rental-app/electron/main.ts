import path from "node:path";
import fs from "node:fs";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { isWhatsappUrl } from "../core/whatsapp";
import Database from "better-sqlite3";
import { dbPath, openDatabase } from "./db";
import { backupTo, dailyBackup, lastBackup, looksLikeRentalDb } from "./backup";
import { printPreview, savePdf } from "./print";
import { setupAutoUpdate } from "./updater";
import { assistantDeletesRegistry, callCore, isReadCall, makeRegistry } from "./ipc";
import { wipeCompanyData } from "../core/services/reset";
import { exportExcel, ExcelSheet } from "./excel";
import { seedDemo } from "../core/demo";
import { startDeviceSync } from "./sync";
import { deviceIdentity } from "./device";
import { AssistantRequest, createLicenseManager, EXPIRED_MESSAGE, LicenseManager, LicenseStatus, Product } from "../core/license/manager";
import { licenseServer } from "../core/license/config";
import type { ReadRequest } from "../core/ai/sarkiRead";
import { OperationsBackend, operationsDbPath, startOperations } from "./operations";
import { unsyncedChanges } from "../core/shell/unsynced";
import { createPass } from "../core/shell/lock";
import type { Db } from "../core/db";

const isDev = !app.isPackaged;
const root = path.join(__dirname, "..");
const iconPath = path.join(root, isDev ? "public" : "dist", "mk-icon.png");

// MK-Tech: one program, two products — التأجير (rental) and التشغيل
// (operations). The activation code decides which ones open. Each run opens
// one of them (switching restarts the app with --product=…), so each keeps
// its own screens, database and sync, unchanged.

// The data folder keeps the name it was first created with: the product was
// called "البنيان - التأجير", then "MK-Tech التأجير", now MK-Tech; copies
// installed under an earlier name keep their data where it is.
const legacyData = ["البنيان - التأجير", "MK-Tech التأجير"].map((n) => path.join(app.getPath("appData"), n)).find((d) => fs.existsSync(d));
if (legacyData) app.setPath("userData", legacyData);

// Screenshot / demo mode (never in a real install): RENTAL_DEMO=1 fills an empty
// database with the mockup example, RENTAL_TODAY pins "today",
// RENTAL_PRODUCT=operations opens التشغيل.
if (process.env.RENTAL_TODAY) (globalThis as { __RENTAL_TODAY__?: string }).__RENTAL_TODAY__ = process.env.RENTAL_TODAY;
if (process.env.RENTAL_USER_DATA) app.setPath("userData", process.env.RENTAL_USER_DATA);

type Page = Product | "launcher";
const TITLES: Record<Page, string> = { rental: "MK-Tech التأجير", operations: "MK-Tech إدارة المعدات", launcher: "MK-Tech" };
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const productArg = arg("product") as Product | undefined;
/** without --product / --pass: the start page (the lock screen, if the company has a password) */
const shellArgs = () => process.argv.slice(1).filter((a) => !a.startsWith("--product=") && !a.startsWith("--pass="));

let mainWindow: BrowserWindow | null = null;

/** page: the rental screens, the operations screens, or the activation / chooser page */
function createWindow(page: Page) {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    autoHideMenuBar: true,
    icon: iconPath,
    title: TITLES[page],
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, "preload.cjs") },
  });
  mainWindow = win;
  // الشاشة بتعرض صفحات البرنامج بس: مفيش نوافذ جديدة ولا انتقال لأي موقع برّه
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => {
    const dev = process.env.VITE_DEV_SERVER_URL;
    if (!url.startsWith("file://") && !(dev && url.startsWith(dev))) e.preventDefault();
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
  loadPage(win, page);
}

function loadPage(win: BrowserWindow, page: Page) {
  if (page === "operations") return win.loadFile(path.join(root, "dist", "operations", "index.html"));
  const launcher = page === "launcher";
  if (process.env.VITE_DEV_SERVER_URL) return win.loadURL(process.env.VITE_DEV_SERVER_URL + (launcher ? "?launcher=1" : ""));
  return win.loadFile(path.join(root, "dist", "index.html"), launcher ? { query: { launcher: "1" } } : undefined);
}

app.whenReady().then(async () => {
  // the rental database also keeps this copy's activation (app_settings)
  let { raw, db } = openDatabase();
  const demo = process.env.RENTAL_DEMO === "1";

  // ---- activation: nothing works until this copy has a valid code ----
  const identity = deviceIdentity();
  let rentalSync: ReturnType<typeof startDeviceSync> | null = null;
  let operations: OperationsBackend | null = null;
  const makeLicense = () =>
    createLicenseManager({
      db,
      ...identity,
      appVersion: app.getVersion(),
      ...licenseServer,
      onCredentials: (c, p) => (p === "rental" ? rentalSync : operations?.sync)?.ensureLogin(c).catch(() => {}),
      onDataReset: () => wipeAndRestart(),
    });
  let license: LicenseManager = makeLicense();

  // demo / screenshots only: RENTAL_DEMO_BRAND="name|legal name" shows another company's copy
  const [demoName, demoCustomer] = (process.env.RENTAL_DEMO_BRAND ?? "").split("|");
  const demoStatus: LicenseStatus = {
    state: "active",
    licenseId: 0,
    customer: demoName ? demoCustomer || demoName : "شركة البنيان للمعدات الثقيلة",
    name: demoName || "البنيان",
    logo: demoName ? null : "bundled",
    expiresAt: null,
    checkBy: "",
    products: ["rental", "operations"],
    hasPassword: false,
    plan: null,
    maxEquipment: null,
  };
  const licenseStatus = () => (demo ? demoStatus : license.status());

  // the company password (optional): with one, the app opens on the lock
  // screen and "قفل" goes back to it; opening a program from the chooser
  // hands the restart a one-time pass
  const hasPassword = () => {
    const s = licenseStatus();
    return s.state === "active" && s.hasPassword;
  };
  const makePass = () => createPass({ db });
  let pass = makePass();
  let unlocked = !hasPassword() || pass.take(arg("pass"));
  const usable = () => licenseStatus().state === "active" && unlocked;
  /** الاشتراك خلص: بيعرض بس، مفيش تعديل */
  const readOnly = () => {
    const s = licenseStatus();
    return s.state === "active" && !!s.expired;
  };
  const products = () => {
    const s = licenseStatus();
    return s.state === "active" ? s.products : [];
  };

  // which program this run opens: the one just picked on the chooser, else
  // the only one the code has; a code with both always starts on the chooser
  const pick = (): Product | null => {
    if (!unlocked) return null;
    const have = products();
    const wanted = (demo ? ((process.env.RENTAL_PRODUCT as Product | undefined) ?? "rental") : undefined) ?? productArg;
    if (wanted && have.includes(wanted)) return wanted;
    return have.length === 1 ? have[0] : null;
  };
  const product = pick();

  // after each check the screen gets the fresh state right away (name, logo,
  // a stopped code); a code that stops working sends it back to activation
  const checkLicense = () =>
    license
      .refresh()
      .then((s) => {
        mainWindow?.webContents.send("license:changed", s);
        if (s.state !== "active" && product && mainWindow) loadPage(mainWindow, "launcher");
      })
      .catch(() => {});
  if (!demo) {
    checkLicense();
    setInterval(checkLicense, 6 * 60 * 60 * 1000);
  }
  ipcMain.handle("license:status", () => licenseStatus());
  ipcMain.handle("license:activate", (_e, { key, password }: { key: string; password?: string }) => license.activate(key, password));

  // ---- switching between the two programs, locking, signing out ----
  const restart = (args: string[] = []) => {
    app.relaunch({ args: [...shellArgs(), ...args] });
    app.exit(0);
  };
  // الشركة اتصفّرت (من هنا أو من جهاز تاني أو MK رجّعت نسخة): امسح نسخة الجهاز ده
  // وافتح تاني — البرنامج بيسحب من السحابة من الأول. الترخيص بيفضل.
  function wipeAndRestart() {
    rentalSync?.stop();
    wipeCompanyData(db);
    restart();
  }
  ipcMain.handle("shell:resetCompany", async (_e, { password }: { password: string }) => {
    if (!unlocked) return { ok: false, message: "ادخل الأول" };
    const r = await license.resetCompany(password);
    if (r.ok) setTimeout(wipeAndRestart, 300);
    return r;
  });
  ipcMain.handle("shell:info", () => ({ product, products: products(), locked: !unlocked, hasPassword: hasPassword() }));
  ipcMain.handle("shell:open", (_e, { product: next }: { product: Product }) => {
    if (!unlocked || !products().includes(next)) return { ok: false };
    restart([`--product=${next}`, ...(hasPassword() ? [`--pass=${pass.issue()}`] : [])]);
    return { ok: true };
  });
  // "قفل": the lock screen, until the company password is typed
  ipcMain.handle("shell:lock", () => {
    restart();
    return { ok: true };
  });
  // باسورد الشركة من غير ما يقفل/يفتح حاجة: صفحة الكوميشن، إظهار الأرقام، ونسيت الباسورد
  ipcMain.handle("shell:checkPassword", async (_e, { password }: { password: string }) =>
    hasPassword() ? license.checkPassword(password ?? "") : { ok: false, noPassword: true, message: "مفيش باسورد للشركة — اعمله من الإعدادات" },
  );
  ipcMain.handle("shell:passwordHelp", (_e, { what }: { what?: "company" | "hassan" } = {}) => license.passwordHelp(what));
  ipcMain.handle("shell:unlock", async (_e, { password }: { password: string }) => {
    const r = await license.checkPassword(password);
    if (r.ok) unlocked = true;
    return r;
  });
  // صورة السركي الورقي ← Claude يقراها (التأجير والتشغيل الاتنين)
  ipcMain.handle("shell:readSarki", (_e, r: ReadRequest) => (unlocked ? license.readSarki(r) : { ok: false, message: "ادخل الأول" }));
  // المساعد بيمسح: لازم الشركة يكون ليها باسورد والباسورد يتكتب صح
  ipcMain.handle("shell:assistantApplyDeletes", async (_e, { actions, summary, password }: { actions: unknown[]; summary?: string; password: string }) => {
    if (!usable()) return { ok: false, code: "license", message: "البرنامج محتاج كود تفعيل" };
    if (readOnly()) return { ok: false, code: "expired", message: EXPIRED_MESSAGE };
    if (!hasPassword()) return { ok: false, message: "المسح من المساعد محتاج باسورد للشركة — اعمله من الإعدادات (باسورد الشركة) الأول" };
    const check = await license.checkPassword(password ?? "");
    if (!check.ok) return { ok: false, message: check.message };
    return callCore(db, assistantDeletesRegistry(db), "assistantApplyDeletes", { actions, summary });
  });
  // واتساب بس (رسالة جاهزة لصاحب المعدة / الشركة) — أي رابط تاني مرفوض
  ipcMain.handle("shell:whatsapp", (_e, { url }: { url: string }) => (isWhatsappUrl(url) ? shell.openExternal(url).then(() => true) : false));
  ipcMain.handle("shell:transcribe", (_e, r: { audio: string; mediaType: string; hint?: string }) => (unlocked ? license.transcribe(r) : { ok: false, message: "ادخل الأول" }));
  ipcMain.handle("shell:speak", (_e, { text }: { text: string }) => (unlocked ? license.speak(text) : { ok: false, message: "ادخل الأول" }));
  ipcMain.handle("shell:askAssistant", (_e, r: AssistantRequest) => (unlocked ? license.askAssistant(r) : { ok: false, message: "ادخل الأول" }));
  ipcMain.handle("shell:setPassword", (_e, { current, next }: { current: string; next: string }) =>
    unlocked ? license.setPassword(current, next) : { ok: false, message: "ادخل الأول" },
  );
  // "خروج": this device leaves the code (its place is free again) and starts
  // over on the activation page. Its copy of the data goes too — it's all in
  // the cloud, and the next code may be another company's — so changes that
  // haven't reached the cloud yet are reported first.
  ipcMain.handle("shell:signOut", async (_e, { force }: { force?: boolean } = {}) => {
    const opsFile = operationsDbPath();
    const pendingOps = operations
      ? operations.pending()
      : fs.existsSync(opsFile)
        ? (() => {
            const d = new Database(opsFile, { readonly: true });
            try {
              return unsyncedChanges(d as unknown as Db);
            } finally {
              d.close();
            }
          })()
        : 0;
    const pending = unsyncedChanges(db) + pendingOps;
    // from the lock screen ("نسيت الباسورد؟") only when nothing would be lost
    if (pending > 0 && !unlocked) return { ok: false, message: "فيه تعديلات على الجهاز ده لسه ماوصلتش للسحابة — ادخل بالباسورد الأول" };
    if (pending > 0 && !force) return { ok: false, pending };
    const r = await license.signOut();
    if (!r.ok) return r;
    rentalSync?.stop();
    operations?.close();
    raw.close();
    for (const file of [dbPath(), opsFile]) for (const ext of ["", "-wal", "-shm"]) fs.rmSync(file + ext, { force: true });
    restart();
    return { ok: true };
  });

  // shared by both programs
  ipcMain.handle("print:preview", (_e, opts?: { singlePage?: boolean }) => mainWindow && printPreview(mainWindow, iconPath, opts?.singlePage ?? true));
  ipcMain.handle("print:savePdf", async (_e, { name, pages }: { name: string; pages?: boolean }) => {
    if (!mainWindow) return null;
    const r = await dialog.showSaveDialog(mainWindow, { defaultPath: `${name}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    return r.canceled || !r.filePath ? null : savePdf(mainWindow, r.filePath, pages);
  });
  const notifyRemote = (info: unknown) => mainWindow?.webContents.send("sync:remoteChanges", info);

  if (product === "operations") {
    operations = await startOperations({
      licensed: usable,
      readOnly,
      credentials: () => license.credentials("operations"),
      onRemoteChanges: notifyRemote,
      withSync: !demo,
    });
    createWindow("operations");
  } else {
    // ---- التأجير (its page also shows the activation / chooser screen) ----
    if (demo && !raw.prepare("SELECT 1 FROM contracts LIMIT 1").get()) seedDemo(db);
    let registry = makeRegistry(db);
    const startRentalSync = () => startDeviceSync(db, notifyRemote, () => license.credentials("rental"));
    rentalSync = demo || product !== "rental" ? null : startRentalSync();
    const offline = { deviceId: "", deviceName: "", pending: 0, deferred: 0, online: false, needsLogin: false, lastError: null, lastSyncAt: null, disabled: true };
    ipcMain.handle("sync:status", () => rentalSync?.status() ?? offline);
    ipcMain.handle("sync:now", () => rentalSync?.syncNow() ?? offline);
    ipcMain.handle("sync:setDeviceName", (_e, { name }: { name: string }) => rentalSync?.setDeviceName(name) ?? offline);

    ipcMain.handle("core:call", (_e, { fn, args }) =>
      !usable()
        ? { ok: false, code: "license", message: "البرنامج محتاج كود تفعيل" }
        : readOnly() && !isReadCall(fn)
          ? { ok: false, code: "expired", message: EXPIRED_MESSAGE }
          : callCore(db, registry, fn, args),
    );
    ipcMain.handle("export:excel", (_e, { fileName, sheets }: { fileName: string; sheets: ExcelSheet[] }) => mainWindow && exportExcel(mainWindow, fileName, sheets));

    // ---- backups ----
    const runDaily = () => dailyBackup(raw).catch((e) => console.error("backup failed", e));
    if (product === "rental") {
      runDaily();
      setInterval(runDaily, 3 * 60 * 60 * 1000);
    }
    ipcMain.handle("backup:last", () => lastBackup());
    ipcMain.handle("backup:now", async () => {
      if (!mainWindow) return null;
      const r = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `نسخة-${(() => {
          const s = licenseStatus();
          return s.state === "active" ? s.name : "التأجير";
        })()}-${new Date().toLocaleDateString("en-CA")}.db`,
        filters: [{ name: "نسخة احتياطية", extensions: ["db"] }],
      });
      return r.canceled || !r.filePath ? null : backupTo(raw, r.filePath);
    });
    ipcMain.handle("backup:restore", async () => {
      if (!mainWindow) return { ok: false };
      const r = await dialog.showOpenDialog(mainWindow, { properties: ["openFile"], filters: [{ name: "نسخة احتياطية", extensions: ["db"] }] });
      const file = r.filePaths[0];
      if (r.canceled || !file) return { ok: false };
      if (!looksLikeRentalDb(file, (f) => new Database(f, { readonly: true }))) return { ok: false, message: "الملف ده مش نسخة من برنامج التأجير" };
      await dailyBackup(raw); // keep today's state before replacing it
      rentalSync?.stop();
      raw.close();
      for (const ext of ["", "-wal", "-shm"]) fs.rmSync(dbPath() + ext, { force: true });
      fs.copyFileSync(file, dbPath());
      ({ raw, db } = openDatabase());
      registry = makeRegistry(db);
      license = makeLicense();
      pass = makePass();
      if (rentalSync) rentalSync = startRentalSync();
      mainWindow.webContents.reload();
      return { ok: true };
    });

    createWindow(product === "rental" ? "rental" : "launcher");
  }

  setupAutoUpdate();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(product ?? "launcher");
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
