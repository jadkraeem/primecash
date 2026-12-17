// =========================================================
// اقتراح مقادير صنف: مكتبة مقادير قياسية للمشروبات والأصناف الشائعة (دقيقة، وتعمل دون إنترنت)،
// ثم «المساعد الذكي» لأي صنف ليس في المكتبة (يعرف مواد النشاط ووحداتها، ويرد بصيغة محددة).
// كل ما هنا اقتراح فقط: صاحب النشاط يختار ويعدّل، ولا يُحفظ شيء إلا بـ«حفظ المقادير».
// =========================================================
import { sb } from './supabase';
import { ASSISTANT_URL } from './config';

export type Unit = 'g' | 'ml' | 'pc';
export interface Suggestion { name: string; qty: number; unit: Unit; note?: string }
export interface LibraryHit { title: string; lines: Suggestion[]; note: string }

/** تطبيع عربي للمطابقة: بلا تشكيل، الهمزات ألف، التاء المربوطة هاء، الياء المقصورة ياء */
export const normAr = (s: string) => s.toLowerCase()
  .replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

// مكونات المكتبة: الاسم المقترح للمادة + أسماء بديلة تطابق مواد النشاط الموجودة
const ING: Record<string, { name: string; unit: Unit; alts: string[] }> = {
  coffee: { name: 'بن إسبريسو', unit: 'g', alts: ['بن اسبريسو', 'اسبريسو', 'حبوب قهوه', 'بن', 'قهوه'] },
  turkish: { name: 'بن تركي', unit: 'g', alts: ['قهوه تركيه', 'بن تركي', 'بن', 'قهوه'] },
  arabic: { name: 'بن عربي', unit: 'g', alts: ['قهوه عربيه', 'بن عربي', 'بن'] },
  cardamom: { name: 'هيل', unit: 'g', alts: ['هال', 'هيل'] },
  instant: { name: 'نسكافيه', unit: 'g', alts: ['نسكافيه', 'قهوه سريعه', 'نيسكافيه'] },
  milk: { name: 'حليب', unit: 'ml', alts: ['حليب', 'حليب كامل', 'حليب طازج'] },
  sugar: { name: 'سكر', unit: 'g', alts: ['سكر'] },
  tea: { name: 'شاي', unit: 'g', alts: ['شاي', 'شاي اسود', 'اوراق شاي'] },
  greenTea: { name: 'شاي أخضر', unit: 'g', alts: ['شاي اخضر'] },
  choc: { name: 'بودرة شوكولا', unit: 'g', alts: ['بودره شوكولا', 'بودره كاكاو', 'كاكاو', 'شوكولا بودره', 'هوت شوكليت'] },
  chocSauce: { name: 'صوص شوكولا', unit: 'ml', alts: ['صوص شوكولا', 'صوص شوكولاته', 'شوكولا سائله'] },
  caramel: { name: 'صوص كراميل', unit: 'ml', alts: ['صوص كراميل', 'كراميل'] },
  vanilla: { name: 'سيرب فانيلا', unit: 'ml', alts: ['سيرب فانيلا', 'سيروب فانيلا', 'فانيلا'] },
  syrup: { name: 'سيرب', unit: 'ml', alts: ['سيرب', 'سيروب', 'شراب سكري'] },
  ice: { name: 'ثلج', unit: 'g', alts: ['ثلج', 'مكعبات ثلج'] },
  cream: { name: 'كريمة مخفوقة', unit: 'g', alts: ['كريمه مخفوقه', 'كريمه', 'كريم شانتي', 'شانتي'] },
  iceCream: { name: 'بوظة', unit: 'g', alts: ['بوظه', 'ايس كريم', 'آيس كريم'] },
  sahlab: { name: 'بودرة سحلب', unit: 'g', alts: ['سحلب', 'بودره سحلب'] },
  cinnamon: { name: 'قرفة', unit: 'g', alts: ['قرفه'] },
  nuts: { name: 'مكسرات مطحونة', unit: 'g', alts: ['مكسرات', 'فستق', 'جوز'] },
  lemon: { name: 'عصير ليمون', unit: 'ml', alts: ['عصير ليمون', 'ليمون حامض', 'ليمون'] },
  mint: { name: 'نعنع', unit: 'g', alts: ['نعنع', 'نعناع'] },
  orange: { name: 'برتقال', unit: 'g', alts: ['برتقال', 'ليمون حلو'] },
  banana: { name: 'موز', unit: 'g', alts: ['موز'] },
  strawberry: { name: 'فريز', unit: 'g', alts: ['فريز', 'فراوله'] },
  soda: { name: 'صودا', unit: 'ml', alts: ['صودا', 'مياه غازيه', 'سفن اب', 'سبرايت'] },
  shisha: { name: 'معسّل', unit: 'g', alts: ['معسل', 'تبغ'] },
  coal: { name: 'فحم', unit: 'pc', alts: ['فحم', 'فحم اركيله'] },
};
const L = (k: keyof typeof ING, qty: number, note?: string): Suggestion => ({ name: ING[k].name, qty, unit: ING[k].unit, note });

// الأصناف: كلمات المطابقة (بعد التطبيع) والمقادير لكوب وسط
const LIB: Array<{ keys: string[]; title: string; lines: Suggestion[] }> = [
  { keys: ['كراميل ماكياتو', 'كراميل مكياتو'], title: 'كراميل ماكياتو', lines: [L('coffee', 18), L('milk', 200), L('vanilla', 15), L('caramel', 15)] },
  { keys: ['ايس لاتيه', 'لاتيه مثلج', 'ايسد لاتيه', 'لاتيه بارد'], title: 'آيس لاتيه', lines: [L('coffee', 18), L('milk', 200), L('ice', 150)] },
  { keys: ['ايس امريكانو', 'امريكانو مثلج', 'امريكانو بارد'], title: 'آيس أمريكانو', lines: [L('coffee', 18), L('ice', 150)] },
  { keys: ['ايس موكا', 'موكا مثلج', 'موكا بارد'], title: 'آيس موكا', lines: [L('coffee', 18), L('milk', 180), L('chocSauce', 30), L('ice', 150)] },
  { keys: ['فرابيه', 'فرابتشينو', 'فرابي'], title: 'فرابيه', lines: [L('coffee', 18), L('milk', 150), L('ice', 150), L('syrup', 20), L('cream', 20, 'للتزيين')] },
  { keys: ['ميلك شيك', 'ميلكشيك', 'ملك شيك'], title: 'ميلك شيك', lines: [L('iceCream', 150), L('milk', 150), L('syrup', 20, 'بنكهة الصنف')] },
  { keys: ['موهيتو'], title: 'موهيتو (دون كحول)', lines: [L('lemon', 30), L('mint', 6), L('syrup', 20), L('soda', 200), L('ice', 150)] },
  { keys: ['ليمون ونعنع', 'ليمون بالنعنع', 'ليموناضه', 'ليمونادا', 'ليمون نعنع'], title: 'ليمون ونعنع', lines: [L('lemon', 60), L('mint', 5), L('sugar', 25), L('ice', 150)] },
  { keys: ['عصير برتقال', 'برتقال طبيعي', 'برتقال فريش'], title: 'عصير برتقال طبيعي', lines: [L('orange', 600, 'لكوب 300 مل تقريباً')] },
  { keys: ['موز بحليب', 'موز وحليب', 'حليب موز'], title: 'موز بالحليب', lines: [L('banana', 150), L('milk', 200), L('sugar', 15)] },
  { keys: ['فريز بحليب', 'فراوله بحليب', 'حليب فريز'], title: 'فريز بالحليب', lines: [L('strawberry', 150), L('milk', 200), L('sugar', 15)] },
  { keys: ['هوت شوكليت', 'هوت شوكلت', 'شوكولا ساخنه', 'كاكاو ساخن'], title: 'هوت شوكليت', lines: [L('choc', 30), L('milk', 220)] },
  { keys: ['سحلب'], title: 'سحلب', lines: [L('sahlab', 30), L('milk', 220), L('cinnamon', 1), L('nuts', 5, 'للتزيين')] },
  { keys: ['موكا', 'موكاتشينو'], title: 'موكا', lines: [L('coffee', 18), L('milk', 180), L('chocSauce', 30)] },
  { keys: ['فلات وايت'], title: 'فلات وايت', lines: [L('coffee', 18), L('milk', 120)] },
  { keys: ['كورتادو'], title: 'كورتادو', lines: [L('coffee', 18), L('milk', 60)] },
  { keys: ['كابتشينو', 'كابوتشينو', 'كابيتشينو'], title: 'كابتشينو', lines: [L('coffee', 18), L('milk', 150)] },
  { keys: ['لاتيه', 'كافيه لاتيه', 'لاته'], title: 'لاتيه', lines: [L('coffee', 18), L('milk', 220)] },
  { keys: ['ماكياتو', 'مكياتو'], title: 'إسبريسو ماكياتو', lines: [L('coffee', 18), L('milk', 30)] },
  { keys: ['امريكانو', 'امريكان'], title: 'أمريكانو', lines: [L('coffee', 18)] },
  { keys: ['اسبريسو دبل', 'دبل اسبريسو', 'دوبيو'], title: 'إسبريسو دبل', lines: [L('coffee', 18)] },
  { keys: ['اسبريسو', 'اكسبريسو'], title: 'إسبريسو', lines: [L('coffee', 9, 'شوت واحد')] },
  { keys: ['قهوه تركيه', 'قهوه تركي'], title: 'قهوة تركية', lines: [L('turkish', 7, 'فنجان واحد'), L('sugar', 5, 'إن كانت مُحلّاة')] },
  { keys: ['قهوه عربيه', 'قهوه عربي', 'قهوه سعوديه'], title: 'قهوة عربية', lines: [L('arabic', 8), L('cardamom', 1)] },
  { keys: ['نسكافيه', 'نيسكافيه', 'نسكافه'], title: 'نسكافيه بالحليب', lines: [L('instant', 3), L('milk', 200), L('sugar', 10)] },
  { keys: ['شاي اخضر'], title: 'شاي أخضر', lines: [L('greenTea', 2), L('sugar', 8)] },
  { keys: ['شاي'], title: 'شاي', lines: [L('tea', 3), L('sugar', 10)] },
  { keys: ['اركيله', 'نرجيله', 'شيشه'], title: 'أركيلة', lines: [L('shisha', 20), L('coal', 3)] },
];

/** الأصناف الجاهزة (تُباع كما هي): قطعة واحدة من المادة نفسها */
const READY = ['مياه', 'ماء', 'كولا', 'بيبسي', 'كوكا', 'سفن اب', 'ميرندا', 'ريد بول', 'باور', 'عصير علبه', 'شيبس', 'بسكويت', 'شوكولا', 'كرواسون', 'كيك', 'دونات', 'مافن', 'كوكيز'];

/** حجم الكوب من الاسم: يغيّر كمية الحليب والثلج والمكونات السائلة، والبن يبقى (أو يتضاعف مع «دبل») */
function sized(name: string, lines: Suggestion[]) {
  const n = normAr(name);
  const f = /كبير|لارج|large|xl/.test(n) ? 1.4 : /صغير|سمول|small/.test(n) ? 0.75 : 1;
  const dbl = /دبل|double/.test(n);
  return lines.map((l) => {
    const isBean = /بن|نسكافيه/.test(l.name);
    const q = isBean ? (dbl && l.qty < 18 ? l.qty * 2 : l.qty) : l.qty * f;
    // تقريب مريح: لأقرب 5 للكميات الكبيرة، ولأقرب نصف للصغيرة
    return { ...l, qty: q >= 20 ? Math.round(q / 5) * 5 : Math.round(q * 2) / 2 };
  });
}

/** اقتراح من المكتبة، أو null إن لم يكن الصنف فيها */
export function libraryFor(itemName: string): LibraryHit | null {
  const n = ` ${normAr(itemName)} `;
  const hit = LIB.find((e) => e.keys.some((k) => n.includes(` ${normAr(k)} `) || n.includes(` ${normAr(k)}`)));
  if (hit) return { title: hit.title, lines: sized(itemName, hit.lines), note: 'مقادير قياسية لكوب وسط. عدّلها حسب حجم أكوابك وطريقتك.' };
  if (READY.some((k) => n.includes(` ${normAr(k)}`))) {
    return { title: 'صنف جاهز', lines: [{ name: itemName.trim(), qty: 1, unit: 'pc', note: 'يُخصم من المخزون قطعة بقطعة' }], note: 'صنف يُباع كما هو: مادته هي نفسه، قطعة واحدة.' };
  }
  return null;
}

/** أقرب مادة موجودة لاسم مكوّن: تطابق تام، ثم الأسماء البديلة، ثم الاحتواء، وبالوحدة نفسها */
export function matchMaterial<M extends { id: number; name: string; unit: Unit }>(s: Suggestion, mats: M[]): M | null {
  const same = mats.filter((m) => m.unit === s.unit);
  const n = normAr(s.name);
  const ing = Object.values(ING).find((i) => normAr(i.name) === n);
  const names = [n, ...(ing?.alts.map(normAr) || [])];
  for (const cand of names) {
    const exact = same.find((m) => normAr(m.name) === cand);
    if (exact) return exact;
  }
  // كلمة كاملة من اسم المادة: «بن» تطابق «بن برازيلي»
  for (const cand of names) {
    const word = same.find((m) => normAr(m.name).split(' ').includes(cand) || (cand.includes(' ') && normAr(m.name).startsWith(`${cand} `)));
    if (word) return word;
  }
  for (const cand of names) {
    if (cand.length < 3) continue;
    const part = same.find((m) => { const mn = normAr(m.name); return mn.includes(cand) || (mn.length >= 3 && cand.includes(mn)); });
    if (part) return part;
  }
  return null;
}

/** اقتراح المساعد الذكي (يحتاج «المساعد الذكي» في الباقة، ويُحسب من الحد اليومي) */
export async function askAssistant(cafe: string, item: { name: string; description?: string | null; category?: string }): Promise<{ lines: Suggestion[]; note: string }> {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(ASSISTANT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session?.access_token || ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafe, mode: 'recipe', item: { name: item.name, description: item.description || '', category: item.category || '' } }),
  }).catch(() => null);
  const out = await res?.json().catch(() => null);
  if (!res?.ok || !Array.isArray(out?.lines)) throw new Error(out?.error || 'تعذّر الوصول إلى المساعد. تأكد من الإنترنت وحاول مرة أخرى.');
  return { lines: out.lines as Suggestion[], note: String(out.note || '') };
}
