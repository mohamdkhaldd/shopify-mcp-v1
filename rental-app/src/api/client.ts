import { fitPrintToOnePage } from "../utils/printFit";
import type { ChatRow } from "../../core/services/team";
import { whatsappUrl } from "../../core/whatsapp";
import type { ReadRequest, ReadResult } from "../../core/ai/sarkiRead";
import type { AssistantRequest, AssistantReply } from "../../core/license/manager";
import type { AssistantAction, AssistantContext } from "../../core/ai/assistant";
import type { ClientsView, ContractOptions, DashboardView, InvestorsView, ManagementView, SarkiView, SettingsView, SuppliersView, TaxView, TreasuryFilters, TreasuryView } from "../../core/services/views";
import type { ActivityView } from "../../core/services/activity";
import type { NewContractInput } from "../../core/services/master";
import type { DayPatch } from "../../core/services/sarki";
import type { Deletable } from "../../core/services/deletion";
import type { DriverInput, driversView } from "../../core/services/drivers";

export type DriversView = ReturnType<typeof driversView>;

// Thin typed wrapper over the single "core:call" IPC channel (see electron/ipc.ts).

declare global {
  interface Window {
    api?: {
      /** set by tablet/backend.ts: "tablet" inside the Android app, "web" in a browser; absent on the laptop */
      platform?: "tablet" | "web";
      invoke: (channel: string, payload?: unknown) => Promise<any>;
      on: (channel: string, cb: (data: unknown) => void) => () => void;
    };
  }
}

/** الفلوس دخلت/خرجت من أنهي حساب، ولسه مع حد ولا لأ، وتحويل (بعمولة) ولا دفع. */
export interface Money {
  account?: string;
  heldBy?: string | null;
  transferFee?: boolean;
}

export interface TreasuryAccount {
  key: string;
  name: string;
  feeBp: number;
  feeMinPt: number;
  feeMaxPt: number | null;
}

export class ApiError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** Fired after every save: { actionId, label } — the undo bar listens to it. */
export const CHANGED_EVENT = "rental:changed";
/** Fired after an undo so the open page reloads. */
export const REFRESH_EVENT = "rental:refresh";

async function call<T>(fn: string, args: unknown = {}): Promise<T> {
  if (!window.api) throw new ApiError("البرنامج لازم يشتغل من نسخة الويندوز");
  const r = await window.api.invoke("core:call", { fn, args });
  if (!r?.ok) throw new ApiError(r?.message ?? "حصلت مشكلة", r?.code);
  if (r.actionId) window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { actionId: r.actionId, label: r.label, undoable: r.undoable } }));
  return r.value as T;
}

export interface DeletePreview {
  items: string[];
  count: number;
  blocked: string | null;
}

export const api = {
  dashboard: (month?: string) => call<DashboardView>("dashboard", { month }),
  sarki: (contractId?: number, month?: string) => call<SarkiView>("sarki", { contractId, month }),
  contractOptions: () => call<ContractOptions>("contractOptions"),
  newContract: (input: NewContractInput) => call<number>("newContract", input),
  upsertDay: (contractId: number, date: string, side: "client" | "supplier", patch: DayPatch) => call("upsertDay", { contractId, date, side, patch }),
  fillRange: (contractId: number, from: string, to: string, v: { dayRatePt?: number | null; siteName?: string | null; baseHoursMilli?: number }) =>
    call("fillRange", { contractId, from, to, ...v }),
  clearRange: (contractId: number, from: string, to: string, reason: string) => call("clearRange", { contractId, from, to, reason }),
  applyOvertime: (contractId: number, month: string, days: string, hoursMilli: number, ratePt: number | null) =>
    call("applyOvertime", { contractId, month, days, hoursMilli, ratePt }),
  suppliers: (supplierId?: number) => call<SuppliersView>("suppliers", { supplierId }),
  createSupplier: (name: string, phone?: string) => call<number>("createSupplier", { name, phone }),
  updateSupplier: (id: number, name: string, phone?: string | null) => call("updateSupplier", { id, name, phone }),
  createEquipment: (v: { name: string; supplierId: number; siteName?: string; supplierRatePt?: number }) => call<number>("createEquipment", v),
  updateEquipment: (v: { id: number; name: string; siteName?: string | null; supplierRatePt?: number | null }) => call("updateEquipment", v),
  endContract: (id: number, endDate: string) => call("endContract", { id, endDate }),
  reopenContract: (id: number) => call("reopenContract", { id }),
  renameContract: (id: number, name: string) => call("renameContract", { id, name }),
  updateContract: (id: number, patch: import("../../core/services/master").ContractPatch) => call("updateContract", { id, ...patch }),
  partySheet: (contractId: number, month: string, side: "client" | "supplier") => call<PartySheet>("partySheet", { contractId, month, side }),
  supplierPayment: (v: { supplierId: number; contractId?: number | null; date: string; amountPt: number; note?: string; forMonth?: string | null; confirmNegative?: boolean } & Money) => call<number>("supplierPayment", v),
  supplierDeduction: (v: { supplierId: number; contractId?: number | null; date: string; amountPt: number; note: string; paidFromTreasury?: boolean; confirmNegative?: boolean } & Money) =>
    call<number>("supplierDeduction", v),
  assistantContext: () => call<AssistantContext>("assistantContext"),
  assistantPreview: (actions: AssistantAction[]) => call<{ ok: true; lines: string[] } | { ok: false; message: string }>("assistantPreview", { actions }),
  assistantFacts: () => call<unknown>("assistantFacts"),
  assistantRead: (fn: string, args?: unknown) => call<unknown>("assistantRead", { fn, args }),
  me: () => call<string | null>("me"),
  setMe: (name: string) => call<string | null>("setMe", { name }),
  teamNames: () => call<string[]>("teamNames"),
  teamLog: (from?: string, to?: string) => call<{ id: number; at: string; who: string | null; label: string; actionId: string | null }[]>("teamLog", { from, to }),
  chatList: (conv: string, limit?: number) => call<ChatRow[]>("chatList", { conv, limit }),
  reminders: () => call<{ text: string; ask: string }[]>("reminders"),
  chatTitle: (conv: string, title: string) => call<void>("chatTitle", { conv, title }),
  chatDelete: (conv: string) => call<void>("chatDelete", { conv }),
  lessonAdd: (text: string) => call<unknown>("lessonAdd", { text }),
  lessons: () => call<{ id: number; at: string; who: string | null; text: string }[]>("lessons"),
  lessonDelete: (id: number) => call<void>("lessonDelete", { id }),
  chatConversations: () => call<{ conv: string; started: string; last: string; count: number; title: string | null; who: string | null }[]>("chatConversations"),
  chatAdd: (role: "user" | "assistant", text: string, extra: unknown, conv: string) => call<number>("chatAdd", { role, text, extra, conv }),
  chatUpdate: (id: number, extra: unknown) => call<void>("chatUpdate", { id, extra }),
  /** password: لو القايمة فيها مسح (لازم باسورد الشركة) */
  assistantApply: async (actions: AssistantAction[], summary: string, password?: string) => {
    if (password === undefined) return call<string[]>("assistantApply", { actions, summary });
    if (!window.api) throw new ApiError("البرنامج لازم يشتغل من نسخة الويندوز");
    const r = await window.api.invoke("shell:assistantApplyDeletes", { actions, summary, password });
    if (!r?.ok) throw new ApiError(r?.message ?? "حصلت مشكلة", r?.code);
    if (r.actionId) window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { actionId: r.actionId, label: r.label, undoable: r.undoable } }));
    return r.value as string[];
  },
  drivers: (month?: string, driverId?: number) => call<DriversView>("drivers", { month, driverId }),
  createDriver: (v: DriverInput) => call<number>("createDriver", v),
  updateDriver: (v: DriverInput & { id: number }) => call("updateDriver", v),
  driverPayment: (v: { driverId: number; date: string; amountPt: number; note?: string; confirmNegative?: boolean } & Money) => call<number>("driverPayment", v),
  clients: (clientId?: number) => call<ClientsView>("clients", { clientId }),
  createClient: (v: { kind: "company" | "individual"; name: string; phone?: string; taxId?: string; vatApplies?: boolean; tax5Applies?: boolean }) => call<number>("createClient", v),
  updateClient: (v: { id: number; kind: "company" | "individual"; name: string; phone?: string | null; taxId?: string | null }) => call("updateClient", v),
  setClientTaxes: (id: number, vatApplies: boolean, tax5Applies: boolean) => call("setClientTaxes", { id, vatApplies, tax5Applies }),
  clientPayment: (v: { clientId: number; contractId?: number | null; date: string; amountPt: number; note?: string; forMonth?: string | null } & Money) => call<number>("clientPayment", v),
  management: (month?: string) => call<ManagementView>("management", { month }),
  createExpenseCategory: (name: string) => call<number>("createExpenseCategory", { name }),
  expense: (v: { kind: "contract" | "general"; contractId?: number | null; categoryId?: number | null; date: string; amountPt: number; note?: string; paidBy?: string | null; confirmNegative?: boolean } & Money) =>
    call<number>("expense", v),
  managementPayout: (v: { date: string; amountPt: number; note?: string; managerName?: string | null; confirmNegative?: boolean } & Money) => call<number>("managementPayout", v),
  setContractManagers: (v: { contractId: number; managers: { name: string; shareBp: number }[] }) => call("setContractManagers", v),
  closeMonth: (month: string) => call<void>("closeMonth", { month }),
  adjustment: (v: { targetMonth: string; contractId: number; kind: "client_base" | "supplier_cost"; amountPt: number; reason: string }) => call<number>("adjustment", v),
  investors: (month?: string) => call<InvestorsView>("investors", { month }),
  createInvestor: (name: string, phone?: string) => call<number>("createInvestor", { name, phone }),
  updateInvestor: (id: number, name: string, phone?: string | null) => call("updateInvestor", { id, name, phone }),
  capital: (v: { investorId: number; kind: "deposit" | "withdrawal"; date: string; amountPt: number; note?: string; confirmNegative?: boolean } & Money) => call<number>("capital", v),
  investorPayout: (v: { investorId: number; date: string; amountPt: number; note?: string; confirmNegative?: boolean } & Money) => call<number>("investorPayout", v),
  reinvest: (v: { investorId: number; date: string; amountPt: number }) => call<number>("reinvest", v),
  treasury: (f: TreasuryFilters) => call<TreasuryView>("treasury", f),
  accounts: () => call<TreasuryAccount[]>("accounts"),
  transfer: (v: { date: string; from: string; to: string; amountPt: number; note?: string; transferFee?: boolean }) => call<number>("transfer", v),
  markDelivered: (id: number, date: string) => call("markDelivered", { id, date }),
  hold: (v: { date: string; account?: string; amountPt: number; heldBy: string; note?: string }) => call<number>("hold", v),
  returnHold: (id: number, date: string) => call("returnHold", { id, date }),
  saveAccount: (v: { key?: string; name: string; feeBp: number; feeMinPt: number; feeMaxPt: number | null }) => call<string>("saveAccount", v),
  tax: () => call<TaxView>("tax"),
  taxPayment: (v: { tax: "vat" | "tax5"; periodMonth?: string; date: string; amountPt: number; receiptNo?: string; note?: string } & Money) => call<number>("taxPayment", v),
  activity: (f: { from?: string; to?: string } = {}) => call<ActivityView>("activity", f),
  undo: async (actionId: string) => {
    const r = await call<string>("undo", { actionId });
    window.dispatchEvent(new CustomEvent(REFRESH_EVENT));
    return r;
  },
  settings: () => call<SettingsView>("settings"),
  setRates: (v: { effectiveFrom: string; vat: number; tax5: number; management: number }) => call("setRates", v),
  /** الاستقطاع من اليومية (٣٪) بدل الـ ٥٪ على الهامش، من تاريخ */
  setWithholding: (effectiveFrom: string, bp: number) => call("setWithholding", { effectiveFrom, bp }),
  setSupplierRate: (contractId: number, from: string, to: string, v: { dayRatePt?: number | null; overtimeRatePt?: number | null }) =>
    call("setSupplierRate", { contractId, from, to, ...v }),
  deletePreview: (entity: Deletable, id: number) => call<DeletePreview>("deletePreview", { entity, id }),
  delete: (entity: Deletable, id: number) => call<string>("delete", { entity, id }),
  restore: (batch: string) => call<void>("restore", { batch }),
};

export type PartySheet = ReturnType<typeof import("../../core/services/sarki").getPartySheet>;

export interface ExcelColumn {
  header: string;
  key: string;
  money?: boolean;
  width?: number;
}
export interface ExcelSheet {
  title: string;
  columns: ExcelColumn[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>;
}

/** inside the Android app (phone or tablet) */
export const isTablet = () => window.api?.platform === "tablet";
/** the web version, in a browser (iPhone, any computer) */
export const isWeb = () => window.api?.platform === "web";

export type UpdateCheck =
  | { state: "dev" }
  | { state: "not-available"; version?: string }
  | { state: "downloaded"; version: string }
  | { state: "apk"; version: string; url: string }
  | { state: "error"; message?: string };

export const appApi = {
  exportExcel: (fileName: string, sheets: ExcelSheet[]) => window.api?.invoke("export:excel", { fileName, sheets }),
  version: (): Promise<string> => window.api?.invoke("app:getVersion") ?? Promise.resolve(""),
  lastBackup: (): Promise<{ file: string; at: string } | null> => window.api?.invoke("backup:last") ?? Promise.resolve(null),
  printPreview: async (singlePage = true) => {
    const done = singlePage ? fitPrintToOnePage() : () => {};
    try {
      return await window.api?.invoke("print:preview", { singlePage });
    } finally {
      done();
    }
  },
  checkForUpdate: (): Promise<UpdateCheck> => window.api?.invoke("app:checkForUpdate") ?? Promise.resolve({ state: "dev" }),
  /** laptop: restart into the downloaded version; tablet: download the APK at url and open Android's installer */
  installUpdate: (url?: string): Promise<{ ok: boolean; message?: string } | undefined> => window.api?.invoke("app:installUpdate", { url }) ?? Promise.resolve(undefined),
  onUpdateProgress: (cb: (p: { percent: number }) => void) => window.api?.on("app:updateProgress", cb as (d: unknown) => void) ?? (() => {}),
  backupNow: (): Promise<string | null> => window.api?.invoke("backup:now") ?? Promise.resolve(null),
  restoreBackup: (): Promise<{ ok: boolean; message?: string }> => window.api?.invoke("backup:restore") ?? Promise.resolve({ ok: false }),
  savePdf: async (name: string) => {
    const done = fitPrintToOnePage();
    try {
      return await window.api?.invoke("print:savePdf", { name });
    } finally {
      done();
    }
  },
  /** رسالة واتساب جاهزة (لرقم معين أو تختار انت) */
  whatsapp: (phone: string | null | undefined, text: string) => window.api?.invoke("shell:whatsapp", { url: whatsappUrl(phone, text) }),
};

export interface SyncStatus {
  deviceId: string;
  deviceName: string;
  pending: number;
  deferred: number;
  online: boolean;
  needsLogin: boolean;
  lastError: string | null;
  lastSyncAt: string | null;
  disabled?: boolean;
}

const noSync: SyncStatus = { deviceId: "", deviceName: "", pending: 0, deferred: 0, online: false, needsLogin: false, lastError: null, lastSyncAt: null, disabled: true };

export type LicenseStatus =
  | { state: "active"; licenseId: number; customer: string; name: string; logo: string | null; expiresAt: string | null; checkBy: string; products: ("rental" | "operations")[]; plan?: string | null; maxEquipment?: number | null; expired?: boolean }
  | { state: "needed"; message: string | null };

export const licenseApi = {
  status: (): Promise<LicenseStatus> => window.api?.invoke("license:status") ?? Promise.resolve({ state: "needed", message: "البرنامج لازم يشتغل من نسخة الويندوز أو التابلت" }),
  /** needPassword: the code is right, its company asks for its password on a new device */
  activate: (key: string, password?: string): Promise<{ ok: true; status: LicenseStatus } | { ok: false; message: string; needPassword?: boolean }> =>
    window.api?.invoke("license:activate", { key, password }) ?? Promise.resolve({ ok: false, message: "البرنامج لازم يشتغل من نسخة الويندوز أو التابلت" }),
  /** fired after every check with the server */
  onChanged: (cb: (s: LicenseStatus) => void) => window.api?.on("license:changed", cb as (d: unknown) => void) ?? (() => {}),
};

export type Product = "rental" | "operations";

/** The MK-Tech shell: which program this window runs, and switching to the other one (restarts the app). */
export type ShellInfo = { product: Product | null; products: Product[]; locked?: boolean; hasPassword?: boolean };
type ShellResult = { ok: true } | { ok: false; message?: string };
export const shellApi = {
  info: (): Promise<ShellInfo> => window.api?.invoke("shell:info") ?? Promise.resolve({ product: "rental", products: ["rental"] }),
  open: (product: Product) => window.api?.invoke("shell:open", { product }),
  /** "قفل": the lock screen until the company password is typed */
  lock: () => window.api?.invoke("shell:lock"),
  unlock: (password: string): Promise<ShellResult> => window.api!.invoke("shell:unlock", { password }),
  /** the company password, from this device (needs internet) */
  setPassword: (current: string, next: string): Promise<ShellResult> => window.api!.invoke("shell:setPassword", { current, next }),
  /** صورة السركي الورقي ← Claude يقراها (محتاج نت). مش بيسجل حاجة — المراجعة والحفظ بعدها. */
  /** تصفير البرنامج (بباسورد الشركة) — لو نجح البرنامج بيتقفل ويفتح فاضي */
  resetCompany: (password: string): Promise<{ ok: true } | { ok: false; message: string }> =>
    window.api ? window.api.invoke("shell:resetCompany", { password }) : Promise.resolve({ ok: false, message: "التصفير شغال في البرنامج نفسه بس" }),
  transcribe: (audio: string, mediaType: string, hint?: string): Promise<{ ok: true; text: string } | { ok: false; message: string }> =>
    window.api ? window.api.invoke("shell:transcribe", { audio, mediaType, hint }) : Promise.resolve({ ok: false, message: "الصوت شغال في البرنامج نفسه بس" }),
  speak: (text: string): Promise<{ ok: true; audio: string; mediaType: string } | { ok: false; message: string }> =>
    window.api ? window.api.invoke("shell:speak", { text }) : Promise.resolve({ ok: false, message: "الصوت شغال في البرنامج نفسه بس" }),
  askAssistant: (r: AssistantRequest): Promise<AssistantReply> =>
    window.api ? window.api.invoke("shell:askAssistant", r) : Promise.resolve({ ok: false, message: "المساعد شغال في البرنامج نفسه بس" }),
  readSarki: (r: ReadRequest): Promise<ReadResult> =>
    window.api ? window.api.invoke("shell:readSarki", r) : Promise.resolve({ ok: false, message: "قراية الصور شغالة في البرنامج نفسه بس" }),
  /** "خروج": leave the code on this device; pending = changes not in the cloud yet (force = sign out anyway) */
  signOut: (force = false): Promise<ShellResult | { ok: false; pending: number }> => window.api!.invoke("shell:signOut", { force }),
};

export const syncApi = {
  status: (): Promise<SyncStatus> => window.api?.invoke("sync:status") ?? Promise.resolve(noSync),
  now: (): Promise<SyncStatus> => window.api?.invoke("sync:now") ?? Promise.resolve(noSync),
  setDeviceName: (name: string): Promise<SyncStatus> => window.api?.invoke("sync:setDeviceName", { name }) ?? Promise.resolve(noSync),
  /** Another device's edits just landed here. */
  onRemoteChanges: (cb: (info: { count: number; devices: string[] }) => void) => window.api?.on("sync:remoteChanges", cb as (d: unknown) => void) ?? (() => {}),
};

export type { ActivityView, SettingsView, TaxView, TreasuryView, TreasuryFilters, InvestorsView, ManagementView, ClientsView, ContractOptions, DashboardView, Deletable, NewContractInput, SarkiView, SuppliersView };
/** The السركي view once a contract is open. */
export type OpenSarki = Exclude<SarkiView, { contract: null }>;
