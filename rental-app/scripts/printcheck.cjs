// يطبع من التطبيق الحقيقي (داتا الديمو) سركي وكشف حساب وملف صاحب معدة ويتأكد إن كل واحد A4 بعدد الصفحات المتوقع.
// Needs: npm run build, playwright, xvfb-run -a node scripts/printcheck.cjs
const { _electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const appDir = path.join(__dirname, '..');
const out = process.env.OUT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'printcheck-'));
const pdfInfo = (f) => { const b = fs.readFileSync(f).toString('latin1'); return { pages: (b.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length, box: (b.match(/\/MediaBox\s*\[[^\]]*\]/) || [''])[0] }; };
(async () => {
  const app = await _electron.launch({ executablePath: path.join(appDir, 'node_modules/electron/dist/electron'), args: [appDir, '--no-sandbox'],
    env: { ...process.env, RENTAL_DEMO: '1', RENTAL_TODAY: '2026-10-31', RENTAL_USER_DATA: out + '/ud' } });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1440, height: 1000 });
  await win.waitForSelector('text=رصيد الخزنة', { timeout: 30000 });
  async function printNow(label) {
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith('albunyan-rental-print-')) fs.rmSync(path.join(os.tmpdir(), f));
    await win.locator('button:has-text("طباعة")').first().click(); await win.waitForTimeout(4000);
    const f = fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith('albunyan-rental-print-'))[0];
    const info = pdfInfo(path.join(os.tmpdir(), f)); fs.copyFileSync(path.join(os.tmpdir(), f), `${out}/${label}.pdf`);
    console.log(label, JSON.stringify(info)); if (info.pages !== (label === 'supplier-fullfile' ? 2 : 1)) { console.error('FAIL: wrong page count for ' + label); process.exitCode = 1; } return info;
  }
  // الشركات → أول عميل → السركي
  await win.click('nav >> text=الشركات ومقاولين الباطن');
  await win.waitForTimeout(500);
  await win.locator('button:has(b)').filter({ hasText: 'باقي عليه' }).first().click();
  await win.waitForTimeout(500);
  await win.click('main button:has-text("السركي")');
  await win.waitForTimeout(1200);
  await printNow('client-sarki');
  await win.click('main button:has-text("المستخلص")'); await win.waitForTimeout(800);
  await printNow('client-statement');
  await win.click('nav >> text=أصحاب المعدات'); await win.waitForTimeout(500);
  await win.locator('button:has(b)').first().click(); await win.waitForTimeout(500);
  await win.click('main button:has-text("السركي")'); await win.waitForTimeout(1200);
  await printNow('supplier-sarki');
  await win.click('button:has-text("الملف الكامل")').catch(() => {}); await win.waitForTimeout(1500);
  await printNow('supplier-fullfile');
  await app.close();
})().catch((e) => { console.error(e); process.exit(1); });
