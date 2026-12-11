// =========================================================
// بحث متسامح بالعربية: يتجاهل الهمزات والتاء المربوطة والتشكيل والمسافات، ويسمح بخطأ حرف أو حرفين،
// ويعدّ الحروف المتشابهة لفظاً واحدة (س/ص/ث، ت/ط، ز/ذ/ظ، د/ض، ك/ق، ه/ح).
// =========================================================
export const norm = (s: string) => String(s || '').toLowerCase()
  .replace(/[ً-ْٰـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ء/g, '').replace(/ک/g, 'ك').replace(/[غگ]/g, 'ج')
  .replace(/[صث]/g, 'س').replace(/ط/g, 'ت').replace(/[ذظ]/g, 'ز').replace(/ض/g, 'د').replace(/ق/g, 'ك').replace(/ح/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/(\p{L})\1+/gu, '$1')
  .trim();

/** أقل عدد تعديلات ليصير a بداية من b */
function prefixDistance(a: string, b: string) {
  const n = b.length;
  let prev2: number[] | null = null;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    prev2 = prev; prev = cur;
  }
  return Math.min(...prev);
}
function tokenScore(t: string, words: string[], joined: string): number | null {
  if (words.some((w) => w.startsWith(t))) return 0;
  if (joined.includes(t)) return 1;
  const bare = t.startsWith('ال') && t.length > 3 ? t.slice(2) : null;
  if (bare && joined.includes(bare)) return 1;
  if (t.length < 3) return null;
  if (t.length === 3) {
    const missing = (w: string) => w.length >= 4 && [0, 1, 2, 3].some((i) => w.slice(0, i) + w.slice(i + 1, 4) === t);
    return words.some(missing) ? 2 : null;
  }
  const allowed = t.length >= 6 ? 2 : 1;
  const best = Math.min(...words.map((w) => prefixDistance(t, w)), prefixDistance(t, joined));
  return best <= allowed ? 1 + best : null;
}
export function search<T>(items: T[], query: string, textsOf: (it: T) => Array<string | null | undefined>): T[] {
  const q = norm(query);
  if (!q) return items;
  const tokens = q.split(' ');
  const scored: Array<{ it: T; i: number; total: number }> = [];
  items.forEach((it, i) => {
    const words = norm(textsOf(it).filter(Boolean).join(' ')).split(' ');
    const joined = words.join('');
    let total = 0;
    for (const t of tokens) {
      const s = tokenScore(t, words, joined);
      if (s === null) return;
      total += s;
    }
    scored.push({ it, i, total });
  });
  const best = Math.min(...scored.map((x) => x.total));
  return scored.filter((x) => x.total <= (best === 0 ? 1 : best + 1)).sort((a, b) => a.total - b.total || a.i - b.i).map((x) => x.it);
}
const AR = new Intl.Collator('ar');
/** ما يبدأ بالمكتوب أولاً، ثم ما فيه كلمة تبدأ به، ثم الباقي؛ وكل مجموعة أبجدياً */
export function searchSorted<T>(items: T[], query: string, textsOf: (it: T) => Array<string | null | undefined>, sortKey: (it: T) => string): T[] {
  const q = norm(query);
  if (!q) return items;
  const rank = (it: T) => {
    const texts = textsOf(it).filter(Boolean).map((t) => norm(t!));
    if (texts.some((t) => t.startsWith(q))) return 0;
    return texts.some((t) => ` ${t}`.includes(` ${q}`)) ? 1 : 2;
  };
  return search(items, query, textsOf).map((it) => ({ it, r: rank(it) }))
    .sort((a, b) => a.r - b.r || AR.compare(sortKey(a.it), sortKey(b.it))).map((x) => x.it);
}
