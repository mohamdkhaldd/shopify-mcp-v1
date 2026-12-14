import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BrowserWindow, WebContents } from "electron";

// Ported from the old app (accounting-app/electron/main.js): Electron has no
// print preview, so we render a real PDF of the page with the print styles and
// open it in an in-app window that has its own print button.

function countPdfPages(buffer: Buffer) {
  return (buffer.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

/** عدد الصفحات المطلوبة: كل قسم معلّم data-print-page (سركي، تصفية...) صفحة A4 لوحده، وأي حاجة تانية ورقة واحدة. */
async function wantedPages(wc: WebContents) {
  try {
    const n = Number(await wc.executeJavaScript(`document.querySelectorAll("[data-print-page]").length`));
    return Math.max(1, n || 1);
  } catch {
    return 1;
  }
}

/** كل طباعة بتتصغّر لحد ما تبقى ورقة A4 واحدة (أو ورقة لكل قسم معلّم data-print-page). */
async function renderPdf(wc: WebContents, singlePage: boolean) {
  // الهوامش الافتراضية بتاعة Chromium (حوالي ١ سم)
  const options = { printBackground: true, pageSize: "A4" as const };
  let scale = 1;
  let pdf = await wc.printToPDF({ ...options, scale });
  if (!singlePage) return pdf;
  const target = await wantedPages(wc);
  for (let attempt = 0; attempt < 12; attempt++) {
    const pages = countPdfPages(pdf);
    if (pages <= target || scale <= 0.2) break;
    scale = Math.max(0.2, Math.min(scale * 0.95, scale * Math.sqrt(target / pages) - 0.02));
    pdf = await wc.printToPDF({ ...options, scale: Number(scale.toFixed(2)) });
  }
  return pdf;
}

let previewWindow: BrowserWindow | null = null;

export async function printPreview(source: BrowserWindow, iconPath: string, singlePage: boolean) {
  const pdf = await renderPdf(source.webContents, singlePage);
  const file = path.join(os.tmpdir(), `albunyan-rental-print-${Date.now()}.pdf`);
  fs.writeFileSync(file, pdf);
  if (previewWindow && !previewWindow.isDestroyed()) previewWindow.close();
  previewWindow = new BrowserWindow({
    width: 900,
    height: 1000,
    title: "معاينة الطباعة",
    icon: iconPath,
    webPreferences: { plugins: true, contextIsolation: true, nodeIntegration: false },
  });
  previewWindow.setMenuBarVisibility(false);
  previewWindow.on("closed", () => (previewWindow = null));
  await previewWindow.loadURL(`file://${file}`);
}

/** "PDF" button: same rendering, saved where the user chooses. `pages` = the
 *  page lays itself out as whole A4 sheets (التشغيل's partner file): print it
 *  as-is, no extra margins and no scaling, so no sheet spills onto the next. */
export async function savePdf(source: BrowserWindow, file: string, pages = false) {
  const pdf = pages
    ? await source.webContents.printToPDF({ printBackground: true, pageSize: "A4", preferCSSPageSize: true })
    : await renderPdf(source.webContents, true);
  fs.writeFileSync(file, pdf);
  return file;
}
