// دهب صاحب الكوميشن (حساب شخصي — مالوش دعوة بالخزنة):
// - سلف: «استلفت» كذا جرام من فلان وسعر الجرام ساعتها كذا، ولما ترده بترد
//   كذا جرام بسعر النهارده. استلفت: المكسب = الجرامات × (سعر يوم السلفة − سعر
//   يوم الرد) — لو الدهب غلي خسرت الفرق. سلّفت: العكس.
// - تحويش: اشتريت جرامات بسعر، وبعت منها بسعر — المكسب = المباع × (سعر البيع
//   − متوسط سعر الشرا). كل عيار لوحده.
// الفلوس: لو اتكتب الحساب (method) الحركة بتدخل/تطلع من خزنة الشركة ومن رصيد
// صاحب الكوميشن اللي جواها — اشتريت = طالع، بعت = داخل، استلفت دهب وبعته =
// داخل، رديته (اشتريت دهب ترده) = طالع، وسلّفت = العكس. المبلغ = الجرامات × السعر.
function goldCashDirection(row, parentDirection) {
  if (row.direction === "buy" || row.direction === "lend") return "out";
  if (row.direction === "sell" || row.direction === "borrow") return "in";
  return parentDirection === "lend" ? "in" : "out";
}

function register(db, ipcMain) {
  const round = (n) => Math.round(n * 100) / 100;

  function summary() {
    const rows = db.prepare("SELECT * FROM hassan_gold ORDER BY date, id").all();
    const loans = rows
      .filter((r) => r.kind === "loan" && (r.direction === "borrow" || r.direction === "lend"))
      .map((l) => {
        const sign = l.direction === "borrow" ? 1 : -1;
        const repays = rows
          .filter((r) => r.ref_id === l.id)
          .map((r) => ({ ...r, gain: round(sign * r.grams * (l.price - r.price)) }));
        const returned = repays.reduce((s, r) => s + r.grams, 0);
        // خطة السداد: كل شهر جرامات (الأخير بياخد الباقي)، واتسدد ولا لسه
        let plan = null;
        if (l.plan_count > 0 && l.plan_start) {
          const each = Math.floor((l.grams / l.plan_count) * 1000) / 1000;
          let [y, m] = l.plan_start.split("-").map(Number);
          const months = [];
          for (let k = 1; k <= l.plan_count; k++) {
            const month = `${y}-${String(m).padStart(2, "0")}`;
            months.push({ month, grams: k === l.plan_count ? round(l.grams - each * (l.plan_count - 1)) : each, repay: repays.find((r) => r.plan_month === month) ?? null });
            if (++m > 12) {
              m = 1;
              y++;
            }
          }
          plan = { count: l.plan_count, start: l.plan_start, months };
        }
        return {
          plan,
          paidValue: round(repays.reduce((s, r) => s + r.grams * r.price, 0)),
          ...l,
          repays,
          returned: round(returned),
          remaining: round(l.grams - returned),
          gain: round(repays.reduce((s, r) => s + r.gain, 0)),
          value: round(l.grams * l.price),
        };
      });

    // التحويش: كل عيار لوحده بمتوسط سعر الشرا
    const karats = new Map();
    const savings = [];
    for (const r of rows.filter((x) => x.kind === "save")) {
      const k = r.karat || "21";
      const pool = karats.get(k) ?? { karat: k, grams: 0, cost: 0, gain: 0, bought: 0, sold: 0 };
      if (r.direction === "buy") {
        pool.grams += r.grams;
        pool.cost += r.grams * r.price;
        pool.bought += r.grams;
        savings.push({ ...r, gain: null, avg: null });
      } else {
        const avg = pool.grams > 0 ? pool.cost / pool.grams : 0;
        const g = round(r.grams * (r.price - avg));
        pool.cost -= Math.min(r.grams, pool.grams) * avg;
        pool.grams -= r.grams;
        pool.sold += r.grams;
        pool.gain += g;
        savings.push({ ...r, gain: g, avg: round(avg) });
      }
      karats.set(k, pool);
    }
    const holdings = [...karats.values()].map((p) => ({
      karat: p.karat,
      grams: round(p.grams),
      avg: p.grams > 0 ? round(p.cost / p.grams) : 0,
      cost: round(p.cost),
      bought: round(p.bought),
      sold: round(p.sold),
      gain: round(p.gain),
    }));
    return {
      loans,
      savings: savings.reverse(),
      holdings,
      loanGain: round(loans.reduce((s, l) => s + l.gain, 0)),
      saveGain: round(holdings.reduce((s, h) => s + h.gain, 0)),
    };
  }

  ipcMain.handle("gold:summary", () => summary());
  const CURRENCIES = ["EGP", "USD", "EUR", "SAR"];
  ipcMain.handle("gold:add", (_e, g) => {
    // الرد بيبقى بنفس عملة الدين (فاضي = دهب بالجرام)
    const refLoan = g.direction === "repay" ? summary().loans.find((l) => l.id === g.ref_id) : null;
    const currency = g.direction === "repay" ? refLoan?.currency ?? null : g.kind !== "save" && CURRENCIES.includes(g.currency) ? g.currency : null;
    const grams = Number(g.grams);
    // الجنيه المصري مالوش سعر: الفرق دايمًا صفر
    const price = currency === "EGP" ? 1 : Number(g.price);
    if (!(grams > 0)) throw new Error(currency ? "اكتب المبلغ" : "اكتب الجرامات");
    if (!(price > 0)) throw new Error(currency ? "اكتب سعر العملة" : "اكتب سعر الجرام");
    if (!g.date) throw new Error("اكتب التاريخ");
    const kind = g.kind === "save" ? "save" : "loan";
    const dirs = kind === "save" ? ["buy", "sell"] : ["borrow", "lend", "repay"];
    if (!dirs.includes(g.direction)) throw new Error("مش فاهم");
    if (g.direction === "repay") {
      const loan = summary().loans.find((l) => l.id === g.ref_id);
      if (!loan) throw new Error("السلفة مش موجودة");
      if (grams > loan.remaining + 0.0001) throw new Error(`الباقي ${loan.remaining} ${loan.currency ? loan.currency : "جرام"} بس`);
      if (g.plan_month && loan.repays.some((r) => r.plan_month === g.plan_month)) throw new Error("الشهر ده اتسدد قبل كده");
    }
    if (g.direction === "sell") {
      const h = summary().holdings.find((x) => x.karat === (g.karat || "21"));
      if (!h || grams > h.grams + 0.0001) throw new Error(`عندك ${h ? h.grams : 0} جرام بس من عيار ${g.karat || "21"}`);
    }
    const info = db
      .prepare("INSERT INTO hassan_gold (kind, direction, ref_id, party, date, grams, price, karat, note, method, plan_count, plan_start, plan_month, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(
        kind,
        g.direction,
        g.direction === "repay" ? g.ref_id : null,
        g.party?.trim() || null,
        g.date,
        grams,
        price,
        g.karat || null,
        g.note?.trim() || null,
        g.method || null,
        kind === "loan" && g.direction !== "repay" && Number(g.plan_count) > 0 ? Math.round(Number(g.plan_count)) : null,
        kind === "loan" && g.direction !== "repay" && Number(g.plan_count) > 0 ? g.plan_start || g.date.slice(0, 7) : null,
        g.direction === "repay" ? g.plan_month || null : null,
        currency
      );
    return { id: Number(info.lastInsertRowid) };
  });
  ipcMain.handle("gold:update", (_e, g) => {
    const isEGP = db.prepare("SELECT currency FROM hassan_gold WHERE id = ?").get(g.id)?.currency === "EGP";
    if (isEGP) g = { ...g, price: 1 };
    if (!(Number(g.grams) > 0) || !(Number(g.price) > 0)) throw new Error("الجرامات والسعر");
    db.prepare("UPDATE hassan_gold SET party = ?, date = ?, grams = ?, price = ?, karat = ?, note = ?, method = ? WHERE id = ?").run(
      g.party?.trim() || null,
      g.date,
      Number(g.grams),
      Number(g.price),
      g.karat || null,
      g.note?.trim() || null,
      g.method || null,
      g.id
    );
    return { ok: true };
  });
  ipcMain.handle("gold:delete", (_e, { id }) => {
    db.prepare("DELETE FROM hassan_gold WHERE id = ? OR ref_id = ?").run(id, id);
    return { ok: true };
  });
}

module.exports = register;
module.exports.goldCashDirection = goldCashDirection;
