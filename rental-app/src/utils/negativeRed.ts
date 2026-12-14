// أي رقم بالسالب (دفعنا لشريك زيادة، سواق خد فلوس زيادة...) غلطة لازم تنوّر
// أحمر. بنعلّم أي عنصر نصه كله رقم سالب بكلاس neg-red (والخانات اللي قيمتها
// سالبة)، وبنراقب الصفحة عشان الأرقام اللي بتتغير.
const NEG = /^[\s‎‏‪-‮⁦-⁩]*[-−–]\s?[\d٠-٩][\d٠-٩.,٫٬\s]*[^\d\s-]{0,8}\s*$/;
const CLS = "neg-red";

function mark(el: Element, negative: boolean) {
  if (negative) el.classList.add(CLS);
  else if (el.classList.contains(CLS)) el.classList.remove(CLS);
}

function scan(root: ParentNode) {
  for (const el of Array.from(root.querySelectorAll("td, th, span, b, strong, div, p, li, dd, output"))) {
    if (el.childElementCount > 0) {
      if (el.classList.contains(CLS)) el.classList.remove(CLS);
      continue;
    }
    const t = el.textContent ?? "";
    mark(el, t.length < 40 && NEG.test(t));
  }
  for (const el of Array.from(root.querySelectorAll("input"))) {
    const i = el as HTMLInputElement;
    if (i.type === "checkbox" || i.type === "radio") continue;
    mark(i, NEG.test(i.value));
  }
}

export function installNegativeRed() {
  if (typeof document === "undefined" || (window as unknown as { __negRed?: boolean }).__negRed) return;
  (window as unknown as { __negRed?: boolean }).__negRed = true;
  let pending = false;
  const run = () => {
    pending = false;
    scan(document.body);
  };
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(run);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("input", schedule, true);
  schedule();
}
