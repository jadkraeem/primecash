// =========================================================
// ترتيب الأصناف حسب التشابه: داخل كل قسم تتجاور الأصناف التي تشترك في مكوناتها
// (من وصفات «المقادير والكلفة»)، وما ليس له وصفة يُقارن بكلمات اسمه (كابتشينو مع كابتشينو…).
// الترتيب الحالي يبقى أساساً: نبدأ بأول صنف، ثم نأخذ الأقرب إليه، وإن لم يشبهه شيء نكمل بالترتيب الحالي.
// =========================================================

const STOP = new Set(['مع', 'و', 'بال', 'من', 'على', 'صغير', 'وسط', 'كبير', 'حجم', 'small', 'medium', 'large', 'with', 'and']);

/** تطبيع عربي بسيط: الهمزات والتاء المربوطة والألف المقصورة والتشكيل */
export function normAr(s: string) {
  return s.toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ـ/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
const words = (name: string) => normAr(name).split(' ').map((w) => w.replace(/^ال(?=..)/, '')).filter((w) => w.length > 1 && !STOP.has(w));

/** خصائص الصنف: مكوناته وكلمات اسمه بوزن واحد (الاسم يجمع العائلة، والمكونات تقرّب بين المتشابه) */
function features(name: string, mats: number[] | undefined) {
  const f = new Map<string, number>();
  for (const m of mats || []) f.set(`m${m}`, 2);
  for (const w of words(name)) f.set(`w${w}`, 2);
  return f;
}
function similarity(a: Map<string, number>, b: Map<string, number>) {
  let inter = 0, union = 0;
  for (const [k, v] of a) { const u = b.get(k); if (u) inter += Math.min(v, u); union += Math.max(v, u ?? 0); }
  for (const [k, v] of b) if (!a.has(k)) union += v;
  return union ? inter / union : 0;
}

/** يعيد أرقام أصناف قسم واحد بالترتيب الجديد. list بالترتيب الحالي */
export function similarOrder<T extends { id: number; name: string }>(list: T[], recipes: Map<number, number[]>): number[] {
  const left = list.map((it, i) => ({ id: it.id, i, f: features(it.name, recipes.get(it.id)) }));
  const out: number[] = [];
  let cur = left.shift();
  while (cur) {
    out.push(cur.id);
    let best = -1, score = 0;
    left.forEach((x, k) => { const s = similarity(cur!.f, x.f); if (s > score + 1e-9) { score = s; best = k; } });
    // لا شيء يشبهه: نكمل بالترتيب الحالي
    cur = left.splice(best >= 0 && score >= 0.15 ? best : 0, 1)[0];
  }
  return out;
}
