// طباعة ورقة A4 واحدة (اللابتوب والتابلت): الطباعة نفسها مبتصغّرش لوحدها،
// فبنقيس الصفحة بخلاصة الـ print CSS في إطار مخفي بعرض A4 وبنصغّر الصفحة كلها
// بنسبة zoom واحدة لحد ما العرض والطول (أو أطول قسم data-print-page) يتساعوا.
// بيرجّع دالة بتشيل التصغير بعد الطباعة.
const A4_PRINTABLE_PX = { width: 715, height: 1040 };
const BASE_PRINT_FONT_PX = 10;
export function fitPrintToOnePage() {
  document.getElementById("print-fit-style")?.remove();
  const allCss: string[] = [];
  const printCss: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule && rule.media.mediaText.includes("print")) {
        for (const inner of Array.from(rule.cssRules)) if (!(inner instanceof CSSPageRule)) printCss.push(inner.cssText);
      } else allCss.push(rule.cssText);
    }
  }
  const frame = document.createElement("iframe");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${A4_PRINTABLE_PX.width}px;height:10px;border:0;visibility:hidden;`;
  document.body.appendChild(frame);
  const clone = document.documentElement.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("script, link[rel='stylesheet'], style").forEach((el) => el.remove());
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html>${clone.outerHTML}`);
  doc.close();
  const style = doc.createElement("style");
  doc.head.appendChild(style);
  // بنصغّر الصفحة كلها بنسبة واحدة (zoom) بدل الخط بس: الجدول العريض والهيدر
  // والخانات بالبكسل كلهم بيصغروا مع بعض، فمفيش حاجة بتتقص ولا بتتداخل.
  // الصفحة بتتفرد على عرض 733÷النسبة، فبنقيس الطول والعرض على العرض ده.
  const measure = (zoom: number) => {
    frame.style.width = `${A4_PRINTABLE_PX.width / zoom}px`;
    style.textContent = `${allCss.join("\n")}\n${printCss.join("\n")}\nhtml { font-size: ${BASE_PRINT_FONT_PX}px !important; }`;
    const parts = Array.from(doc.querySelectorAll<HTMLElement>("[data-print-page]"));
    const whole = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight);
    // كل قسم معلّم data-print-page ورقة لوحده؛ غير كده الصفحة كلها ورقة واحدة
    const h = parts.length ? Math.max(...parts.map((el) => el.getBoundingClientRect().height)) : whole;
    const w = Math.max(doc.body.scrollWidth, doc.documentElement.scrollWidth);
    return { h, w, limitW: A4_PRINTABLE_PX.width / zoom };
  };
  const fits = (zoom: number) => {
    const { h, w, limitW } = measure(zoom);
    return h * zoom <= A4_PRINTABLE_PX.height * 0.94 && w <= limitW + 2;
  };
  let zoom = 1;
  if (!fits(1)) {
    let lo = 0.25;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    zoom = lo;
  }
  frame.remove();
  const printFont = document.createElement("style");
  printFont.id = "print-fit-style";
  printFont.textContent = `@media print { html { zoom: ${zoom.toFixed(3)}; } }`;
  document.head.appendChild(printFont);
  // بنسيبها شوية بعد الطباعة (الأندرويد بيطبع بعد ما الأمر يرجع) وبعدين تتشال
  return () => void setTimeout(() => printFont.remove(), 60000);
}

