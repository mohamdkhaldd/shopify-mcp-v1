import { isWhatsappUrl } from "../core/whatsapp";
import { registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { buildWorkbook, ExcelSheet } from "../electron/workbook";

// Tablet versions of what Electron's main process does on the laptop:
// printing (Android print — a printer or "Save as PDF"), Excel and backups
// (shared to WhatsApp / Drive / Files), and updates (download the new APK).
// In the web version: the browser's print, files downloaded, and no updates
// to install (the page always loads the latest version).

// small plugins inside the app: tablet/android/PrinterPlugin.java, UpdaterPlugin.java
const Printer = registerPlugin<{ print(o: { name: string }): Promise<void> }>("Printer");
const Updater = registerPlugin<{
  downloadAndInstall(o: { url: string }): Promise<void>;
  addListener(e: "progress", cb: (i: { percent: number }) => void): Promise<{ remove(): void }>;
}>("Updater");

/** Its own public releases repo (installers only), tablet builds tagged tablet-vX.Y.Z. */
const RELEASES = "mohamdkhaldd/mk-tech";
declare const __APP_VERSION__: string;
const VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";

function newer(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function downloadFile(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url;
  a.setAttribute("download", name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return name;
}

async function shareFile(name: string, bytes: Uint8Array, title: string) {
  const { uri } = await Filesystem.writeFile({ path: name, data: base64(bytes), directory: Directory.Cache });
  await Share.share({ title, files: [uri] });
  return name;
}

async function print(native: boolean) {
  try {
    if (!native) throw new Error("web");
    await Printer.print({ name: document.title || "MK-Tech" });
  } catch {
    window.print();
  }
}

export function tabletAppHandlers(emit: (channel: string, data: unknown) => void, databaseFile: () => Uint8Array, native = true) {
  const deliver = (name: string, bytes: Uint8Array, title: string) => (native ? shareFile(name, bytes, title) : downloadFile(name, bytes));
  return {
    "app:getVersion": () => VERSION,
    // no silent install on Android: a newer APK comes back as a link, the
    // screen offers it, and Android asks once to install it over this one
    "app:checkForUpdate": async () => {
      if (!native) return { state: "not-available", version: VERSION };
      try {
        // GitHub بيرتب نسخ اللابتوب (v0.1.x) قبل نسخ التابلت (tablet-v…)، فبنقلّب
        // في كل الصفحات مش أول ٢٠ بس — وإلا التابلت مش بيشوف نسخه الجديدة.
        type Release = { tag_name?: string; assets?: { name: string; browser_download_url: string }[] };
        const releases: Release[] = [];
        for (let page = 1; page <= 10; page++) {
          const res = await fetch(`https://api.github.com/repos/${RELEASES}/releases?per_page=100&page=${page}`);
          if (!res.ok) throw new Error(`GitHub ${res.status}`);
          const batch = (await res.json()) as Release[];
          releases.push(...batch);
          if (batch.length < 100) break;
        }
        const latest = releases
          .filter((r) => r.tag_name?.startsWith("tablet-v"))
          .map((r) => ({ version: r.tag_name!.slice("tablet-v".length), asset: r.assets?.find((a) => a.name.endsWith(".apk")) }))
          .filter((r) => r.asset)
          .sort((x, y) => (newer(x.version, y.version) ? -1 : 1))[0];
        if (latest && newer(latest.version, VERSION)) return { state: "apk", version: latest.version, url: latest.asset!.browser_download_url };
        return { state: "not-available", version: VERSION };
      } catch (err) {
        return { state: "error", message: String((err as Error)?.message ?? err) };
      }
    },
    "app:installUpdate": async ({ url }: { url?: string }) => {
      if (!url) return { ok: false };
      const sub = await Updater.addListener("progress", (info) => emit("app:updateProgress", info));
      try {
        await Updater.downloadAndInstall({ url });
        return { ok: true };
      } catch (err) {
        // first time: Android opens "allow installing updates"; after allowing, tap again
        if (String((err as Error)?.message ?? err).includes("NEEDS_PERMISSION")) return { ok: false, message: "اسمح للبرنامج يسطّب التحديثات من الشاشة اللي اتفتحت، وبعدين دوس تاني" };
        return { ok: false, message: String((err as Error)?.message ?? err) };
      } finally {
        sub.remove();
      }
    },
    "print:preview": () => print(native),
    // Android's and the browser's print screens both have "Save as PDF"
    // ملف متعدد الصفحات (ملف الشريك في التشغيل) بيتطبع بصفحاته زي ما هي.
    // واتساب بس: على التابلت الرابط بيفتح التطبيق، وعلى الويب في تاب جديد
    "shell:whatsapp": ({ url }: { url: string }) => {
      if (!isWhatsappUrl(url)) return false;
      if (native) window.location.href = url;
      else window.open(url, "_blank", "noopener");
      return true;
    },
    "print:savePdf": () => print(native),
    "export:excel": async ({ fileName, sheets }: { fileName: string; sheets: ExcelSheet[] }) => {
      const buf = await buildWorkbook(sheets).xlsx.writeBuffer();
      return deliver(`${fileName}.xlsx`, new Uint8Array(buf as ArrayBuffer), fileName);
    },
    // the tablet's real backup is the cloud copy; this shares the file by hand
    "backup:last": () => null,
    "backup:now": () => deliver(`نسخة-التأجير-${new Date().toLocaleDateString("en-CA")}.db`, databaseFile(), "نسخة احتياطية"),
    "backup:restore": () => ({ ok: false, message: "الرجوع لنسخة قديمة بيتعمل من اللاب — التابلت بياخد كل البيانات من المزامنة" }),
  };
}
