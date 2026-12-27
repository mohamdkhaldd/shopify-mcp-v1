import { Db, today } from "../db";
import { computeBooks } from "../services/books";
import { remindersList } from "../services/team";

// التذكيرات اللي المساعد بيقولها لوحده أول ما الصفحة تفتح (من غير ذكاء اصطناعي — من الأرقام بس):
// سركي مش متسجل، شركة متأخرة في الدفع، الخزنة بالسالب.
// كل تذكير معاه «ask» = الكلام اللي بيتبعت للمساعد لو دوست عليه.

export interface Reminder {
  text: string;
  ask: string;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

export function assistantReminders(db: Db, now = today()): Reminder[] {
  const out: Reminder[] = [];
  // ١) عقد شغال وآخر يوم في السركي من أكتر من ٣ أيام
  const stale = db
    .prepare(
      `SELECT c.id, e.name AS equipment, cl.name AS client, c.start_date AS start,
              (SELECT MAX(w.date) FROM work_logs w WHERE w.contract_id = c.id AND w.deleted_at IS NULL AND w.side = 'client') AS last
       FROM contracts c JOIN equipment e ON e.id = c.equipment_id JOIN clients cl ON cl.id = c.client_id
       WHERE c.deleted_at IS NULL AND c.status = 'active' AND c.unit = 'day' AND c.start_date <= ? AND (c.end_date IS NULL OR c.end_date >= ?)`,
    )
    .all(now, now) as { id: number; equipment: string; client: string; start: string; last: string | null }[];
  for (const c of stale) {
    const from = c.last ?? c.start;
    const gap = daysBetween(from, now);
    if (gap < 3) continue;
    out.push({
      text: c.last ? `سركي ${c.equipment} عند ${c.client} آخر يوم متسجل فيه ${dm(c.last)} (من ${gap} يوم)` : `سركي ${c.equipment} عند ${c.client} لسه مفيهوش ولا يوم من ${dm(c.start)}`,
      ask: `سركي ${c.equipment} عند ${c.client} — سجّل الأيام اللي فاتت (اسألني اشتغلت من امتى لامتى)`,
    });
  }
  // ٣) الخزنة بالسالب
  if (computeBooks(db, now).treasury.balancePt < 0) out.push({ text: "الخزنة بالسالب — فيه فلوس طلعت أكتر من اللي دخل", ask: "الخزنة بالسالب ليه؟ وريني آخر الحركات" });
  // ٤) اللي الشركاء طلبوا يتفكروا بيه («فكّرني يوم كذا»): من قبلها بـ ٣ أيام ولحد ما تخلص
  for (const r of remindersList(db)) {
    const left = daysBetween(now, r.due);
    if (left > 3) continue;
    const when = left < 0 ? `فات ميعاده من ${-left} يوم` : left === 0 ? "النهارده" : `فاضل ${left} ${left === 1 ? "يوم" : "أيام"}`;
    out.unshift({
      text: `${when}: ${r.text}`,
      ask: `${r.who ? `${r.who} قالّك` : "انت قلتلي"} يوم ${dm(r.at.slice(0, 10))} تفكّرني يوم ${dm(r.due)} إن: «${r.text}». قولّي كل التفاصيل والأرقام اللي ليها علاقة دلوقتي (ولو حاجة فلوس اقرا الحساب)، وإيه المطلوب أعمله — ولو اتعملت قولّي أعلّم عليها إنها خلصت (التذكير رقم ${r.id})`,
    });
  }
  return out.slice(0, 8);
}
