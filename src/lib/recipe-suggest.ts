// =========================================================
// اقتراح مقادير صنف: مكتبة مقادير قياسية للمشروبات والأطعمة الشائعة (وجبات، سندويشات، مقبلات، معجنات، حلويات) (دقيقة، وتعمل دون إنترنت)،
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
  // ---- أطعمة ----
  chicken: { name: 'صدر دجاج', unit: 'g', alts: ['صدر دجاج', 'فيليه دجاج', 'دجاج', 'جاج'] },
  shawChicken: { name: 'دجاج شاورما', unit: 'g', alts: ['دجاج شاورما', 'شاورما دجاج', 'دجاج متبل', 'دجاج'] },
  shawMeat: { name: 'لحم شاورما', unit: 'g', alts: ['لحم شاورما', 'شاورما لحم', 'لحم'] },
  mince: { name: 'لحم مفروم', unit: 'g', alts: ['لحم مفروم', 'لحمه مفرومه', 'كفته', 'لحم'] },
  wholeChicken: { name: 'فروج', unit: 'pc', alts: ['فروج', 'فروج كامل', 'دجاج كامل'] },
  sausage: { name: 'نقانق', unit: 'pc', alts: ['نقانق', 'سجق', 'هوت دوغ'] },
  patty: { name: 'قرص برغر', unit: 'pc', alts: ['قرص برغر', 'لحم برغر', 'برغر'] },
  falafel: { name: 'عجينة فلافل', unit: 'g', alts: ['عجينه فلافل', 'فلافل'] },
  breading: { name: 'خلطة تغليف', unit: 'g', alts: ['خلطه تغليف', 'خلطه كريسبي', 'خلطه بروستد', 'بقسماط', 'فتات خبز'] },
  egg: { name: 'بيض', unit: 'pc', alts: ['بيض', 'بيضه'] },
  bread: { name: 'خبز عربي', unit: 'pc', alts: ['خبز عربي', 'خبز', 'رغيف'] },
  samoon: { name: 'خبز صمون', unit: 'pc', alts: ['خبز صمون', 'صمون', 'خبز فرنسي', 'باغيت'] },
  bun: { name: 'خبز برغر', unit: 'pc', alts: ['خبز برغر', 'خبز همبرغر'] },
  tortilla: { name: 'خبز تورتيلا', unit: 'pc', alts: ['تورتيلا', 'خبز تورتيلا', 'خبز صاج', 'صاج'] },
  fries: { name: 'بطاطا', unit: 'g', alts: ['بطاطا', 'بطاطا مجمده', 'بطاطا مقليه', 'بطاطس'] },
  fryOil: { name: 'زيت قلي', unit: 'ml', alts: ['زيت قلي', 'زيت نباتي', 'زيت'] },
  oil: { name: 'زيت زيتون', unit: 'ml', alts: ['زيت زيتون', 'زيت'] },
  ghee: { name: 'سمنة', unit: 'g', alts: ['سمنه', 'سمن', 'زبده'] },
  garlic: { name: 'صوص ثوم', unit: 'g', alts: ['صوص ثوم', 'ثوميه', 'ثوم'] },
  mayo: { name: 'مايونيز', unit: 'g', alts: ['مايونيز', 'مايونيز'] },
  ketchup: { name: 'كاتشب', unit: 'g', alts: ['كاتشب', 'كاتشاب'] },
  pickles: { name: 'مخلل', unit: 'g', alts: ['مخلل', 'مخلل خيار', 'كبيس'] },
  coleslaw: { name: 'كول سلو', unit: 'g', alts: ['كول سلو', 'كولسلو', 'سلطه ملفوف'] },
  lettuce: { name: 'خس', unit: 'g', alts: ['خس'] },
  tomato: { name: 'بندورة', unit: 'g', alts: ['بندوره', 'طماطم'] },
  onion: { name: 'بصل', unit: 'g', alts: ['بصل'] },
  cucumber: { name: 'خيار', unit: 'g', alts: ['خيار'] },
  parsley: { name: 'بقدونس', unit: 'g', alts: ['بقدونس'] },
  pepper: { name: 'فليفلة', unit: 'g', alts: ['فليفله', 'فلفل حلو', 'فلفل'] },
  mushroom: { name: 'فطر', unit: 'g', alts: ['فطر', 'مشروم'] },
  olives: { name: 'زيتون', unit: 'g', alts: ['زيتون'] },
  spinach: { name: 'سبانخ', unit: 'g', alts: ['سبانخ'] },
  eggplant: { name: 'باذنجان', unit: 'g', alts: ['باذنجان'] },
  mozz: { name: 'جبن موزاريلا', unit: 'g', alts: ['جبن موزاريلا', 'جبنه موزاريلا', 'موزاريلا', 'جبن'] },
  cheeseSlice: { name: 'شريحة جبن', unit: 'pc', alts: ['شريحه جبن', 'جبن شرائح', 'تشيدر'] },
  halloumi: { name: 'جبنة حلوم', unit: 'g', alts: ['جبنه حلوم', 'جبن حلوم', 'حلوم'] },
  akkawi: { name: 'جبنة عكاوي', unit: 'g', alts: ['جبنه عكاوي', 'جبن عكاوي', 'عكاوي', 'جبنه بيضاء'] },
  parmesan: { name: 'جبن بارميزان', unit: 'g', alts: ['بارميزان', 'جبن بارميزان'] },
  labneh: { name: 'لبنة', unit: 'g', alts: ['لبنه'] },
  yogurt: { name: 'لبن رائب', unit: 'g', alts: ['لبن رائب', 'لبن', 'زبادي'] },
  dough: { name: 'عجين', unit: 'g', alts: ['عجين', 'عجينه'] },
  zaatar: { name: 'زعتر', unit: 'g', alts: ['زعتر'] },
  pizzaSauce: { name: 'صلصة بندورة', unit: 'g', alts: ['صلصه بندوره', 'صلصه طماطم', 'صلصه بيتزا'] },
  chickpeas: { name: 'حمص مسلوق', unit: 'g', alts: ['حمص مسلوق', 'حمص حب', 'حمص'] },
  tahini: { name: 'طحينة', unit: 'g', alts: ['طحينه'] },
  fava: { name: 'فول', unit: 'g', alts: ['فول', 'فول مدمس'] },
  bulgur: { name: 'برغل', unit: 'g', alts: ['برغل'] },
  rice: { name: 'رز', unit: 'g', alts: ['رز', 'ارز'] },
  spice: { name: 'بهارات', unit: 'g', alts: ['بهارات', 'بهار'] },
  pasta: { name: 'معكرونة', unit: 'g', alts: ['معكرونه', 'باستا', 'سباغيتي', 'بيني'] },
  cookCream: { name: 'كريمة طبخ', unit: 'ml', alts: ['كريمه طبخ', 'كريمه'] },
  nutella: { name: 'نوتيلا', unit: 'g', alts: ['نوتيلا', 'شوكولا دهن'] },
  crepeMix: { name: 'خليط كريب', unit: 'g', alts: ['خليط كريب', 'مزيج كريب'] },
  waffleMix: { name: 'خليط وافل', unit: 'g', alts: ['خليط وافل', 'مزيج وافل'] },
  pancakeMix: { name: 'خليط بان كيك', unit: 'g', alts: ['خليط بان كيك', 'مزيج بان كيك'] },
  kunafa: { name: 'عجينة كنافة', unit: 'g', alts: ['عجينه كنافه', 'شعريه كنافه', 'كنافه'] },
  qatr: { name: 'قطر', unit: 'ml', alts: ['قطر', 'شيره', 'شراب سكر'] },
  pistachio: { name: 'فستق حلبي', unit: 'g', alts: ['فستق حلبي', 'فستق'] },
  honey: { name: 'عسل', unit: 'g', alts: ['عسل'] },
  ashta: { name: 'قشطة', unit: 'g', alts: ['قشطه'] },
  fruits: { name: 'فواكه مشكلة', unit: 'g', alts: ['فواكه مشكله', 'فواكه', 'فاكهه'] },
  avocado: { name: 'أفوكادو', unit: 'g', alts: ['افوكادو'] },
  mango: { name: 'مانغا', unit: 'g', alts: ['مانغا', 'مانجو'] },
  carrot: { name: 'جزر', unit: 'g', alts: ['جزر'] },
  pomegranate: { name: 'رمان', unit: 'g', alts: ['رمان'] },
};
const L = (k: keyof typeof ING, qty: number, note?: string): Suggestion => ({ name: ING[k].name, qty, unit: ING[k].unit, note });

type Entry = { keys: string[]; title: string; lines: Suggestion[]; food?: boolean };

// الأطعمة: مقادير حصة واحدة (اللحوم بوزنها النيء). الأخص أولاً: «وجبة كريسبي» قبل «كريسبي»
const FOOD: Entry[] = [
  // وجبات
  { keys: ['وجبه كريسبي', 'وجبه بروستد', 'بروستد', 'وجبه دجاج مقرمش'], title: 'وجبة كريسبي', lines: [L('chicken', 225), L('breading', 40), L('fryOil', 40, 'استهلاك تقريبي'), L('fries', 150), L('coleslaw', 50), L('garlic', 30), L('bread', 1)] },
  { keys: ['وجبه زنجر'], title: 'وجبة زنجر', lines: [L('chicken', 180), L('breading', 30), L('samoon', 1), L('lettuce', 20), L('mayo', 20), L('fries', 150), L('ketchup', 15)] },
  { keys: ['وجبه شاورما', 'شاورما عربي', 'صحن شاورما', 'شاورما صحن'], title: 'وجبة شاورما عربي', lines: [L('shawChicken', 150), L('bread', 2), L('fries', 80), L('garlic', 30), L('pickles', 30)] },
  { keys: ['وجبه برغر', 'وجبه همبرغر'], title: 'وجبة برغر', lines: [L('patty', 1), L('bun', 1), L('lettuce', 15), L('tomato', 20), L('pickles', 10), L('ketchup', 15), L('mayo', 15), L('fries', 150)] },
  { keys: ['وجبه طاووق', 'وجبه شيش'], title: 'وجبة شيش طاووق', lines: [L('chicken', 200), L('fries', 150), L('garlic', 30), L('pickles', 20), L('bread', 1)] },
  { keys: ['نص فروج', 'نصف فروج', 'نص جاجه'], title: 'نصف فروج مشوي', lines: [L('wholeChicken', 0.5), L('garlic', 40), L('fries', 100), L('pickles', 20), L('bread', 1)] },
  { keys: ['فروج مشوي', 'فروج كامل', 'فروج بروستد', 'فروج'], title: 'فروج كامل', lines: [L('wholeChicken', 1), L('garlic', 60), L('fries', 150), L('pickles', 30), L('bread', 2)] },
  { keys: ['كبسه', 'مندي'], title: 'كبسة دجاج', lines: [L('chicken', 300, 'بالعظم'), L('rice', 150), L('onion', 30), L('spice', 5), L('ghee', 15)] },
  { keys: ['مشاوي مشكله', 'مشاوي', 'مشكل مشاوي'], title: 'مشاوي مشكلة', lines: [L('mince', 150), L('chicken', 150), L('onion', 30), L('tomato', 50), L('bread', 1), L('garlic', 20)] },
  // سندويشات
  { keys: ['زنجر'], title: 'سندويشة زنجر', lines: [L('chicken', 160), L('breading', 30), L('samoon', 1), L('lettuce', 20), L('mayo', 20), L('pickles', 15)] },
  { keys: ['كريسبي', 'دجاج مقرمش', 'تشيكن ستربس', 'ستربس'], title: 'سندويشة كريسبي', lines: [L('chicken', 150), L('breading', 30), L('samoon', 1), L('garlic', 20), L('lettuce', 15), L('pickles', 15)] },
  { keys: ['شاورما لحم', 'شاورما لحمه'], title: 'سندويشة شاورما لحم', lines: [L('shawMeat', 110), L('bread', 1), L('tahini', 15, 'طرطور'), L('tomato', 20), L('onion', 15), L('pickles', 15), L('parsley', 5)] },
  { keys: ['شاورما'], title: 'سندويشة شاورما دجاج', lines: [L('shawChicken', 120), L('bread', 1), L('garlic', 25), L('pickles', 20), L('fries', 30)] },
  { keys: ['فلافل'], title: 'سندويشة فلافل', lines: [L('falafel', 100, 'نحو 5 أقراص'), L('bread', 1), L('tahini', 20), L('tomato', 20), L('pickles', 15), L('parsley', 5), L('fryOil', 15, 'استهلاك تقريبي')] },
  { keys: ['شيش طاووق', 'طاووق', 'شيش'], title: 'سندويشة شيش طاووق', lines: [L('chicken', 150), L('bread', 1), L('garlic', 25), L('pickles', 15), L('fries', 30)] },
  { keys: ['كباب', 'كفته'], title: 'سندويشة كباب', lines: [L('mince', 150), L('bread', 1), L('onion', 20), L('tomato', 30), L('parsley', 5)] },
  { keys: ['عرايس', 'عرائس'], title: 'عرايس', lines: [L('mince', 100), L('bread', 1), L('onion', 15), L('spice', 2)] },
  { keys: ['هوت دوغ', 'هوت دوج', 'نقانق'], title: 'هوت دوغ', lines: [L('sausage', 2), L('samoon', 1), L('ketchup', 15), L('mayo', 15), L('pickles', 10)] },
  { keys: ['تشيز برغر', 'تشيزبرغر'], title: 'تشيز برغر', lines: [L('patty', 1), L('bun', 1), L('cheeseSlice', 1), L('lettuce', 15), L('tomato', 20), L('pickles', 10), L('ketchup', 15), L('mayo', 15)] },
  { keys: ['برغر', 'همبرغر', 'بيرغر', 'برجر'], title: 'برغر', lines: [L('patty', 1), L('bun', 1), L('lettuce', 15), L('tomato', 20), L('onion', 10), L('pickles', 10), L('ketchup', 15), L('mayo', 15)] },
  { keys: ['فاهيتا'], title: 'فاهيتا دجاج', lines: [L('chicken', 150), L('pepper', 40), L('onion', 20), L('mozz', 30), L('tortilla', 1), L('mayo', 20)] },
  { keys: ['حلوم'], title: 'سندويشة حلوم', lines: [L('halloumi', 80), L('samoon', 1), L('tomato', 30), L('cucumber', 20), L('oil', 5)] },
  { keys: ['لبنه'], title: 'سندويشة لبنة', lines: [L('labneh', 60), L('bread', 1), L('cucumber', 20), L('oil', 5)] },
  { keys: ['بطاطا', 'بطاطس', 'فرايز'], title: 'بطاطا مقلية', lines: [L('fries', 150), L('fryOil', 20, 'استهلاك تقريبي'), L('ketchup', 15)] },
  // مقبلات وسلطات
  { keys: ['فته'], title: 'فتة حمص', lines: [L('chickpeas', 150), L('yogurt', 150), L('tahini', 20), L('bread', 0.5, 'محمص'), L('ghee', 10), L('pistachio', 5, 'للتزيين')] },
  { keys: ['حمص'], title: 'حمص بطحينة', lines: [L('chickpeas', 150), L('tahini', 30), L('lemon', 15), L('oil', 10)] },
  { keys: ['متبل', 'بابا غنوج', 'بابا غنوش'], title: 'متبل', lines: [L('eggplant', 200), L('tahini', 30), L('lemon', 10), L('oil', 10)] },
  { keys: ['فول'], title: 'فول مدمس', lines: [L('fava', 150), L('lemon', 10), L('oil', 15), L('tomato', 20)] },
  { keys: ['تبوله'], title: 'تبولة', lines: [L('parsley', 60), L('bulgur', 20), L('tomato', 50), L('onion', 10), L('lemon', 20), L('oil', 15)] },
  { keys: ['فتوش'], title: 'فتوش', lines: [L('lettuce', 50), L('tomato', 50), L('cucumber', 40), L('onion', 10), L('bread', 0.5, 'محمص'), L('lemon', 15), L('oil', 15)] },
  { keys: ['سيزر'], title: 'سلطة سيزر', lines: [L('lettuce', 150), L('chicken', 100), L('parmesan', 20), L('mayo', 30, 'صوص سيزر'), L('bread', 0.25, 'خبز محمص')] },
  // معجنات وبيتزا
  { keys: ['منقوشه زعتر', 'مناقيش زعتر', 'زعتر'], title: 'منقوشة زعتر', lines: [L('dough', 120), L('zaatar', 25), L('oil', 20)] },
  { keys: ['منقوشه جبنه', 'مناقيش جبنه', 'منقوشه جبن', 'فطيره جبنه'], title: 'منقوشة جبنة', lines: [L('dough', 120), L('akkawi', 60), L('mozz', 40)] },
  { keys: ['لحم بعجين', 'لحمه بعجين', 'صفيحه', 'صفيحة'], title: 'لحم بعجين', lines: [L('dough', 120), L('mince', 70), L('tomato', 30), L('onion', 20), L('spice', 2)] },
  { keys: ['فطيره سبانخ', 'فطاير سبانخ', 'سبانخ'], title: 'فطيرة سبانخ', lines: [L('dough', 80), L('spinach', 60), L('onion', 15), L('lemon', 5), L('oil', 10)] },
  { keys: ['بيتزا دجاج', 'بيتزا تشيكن'], title: 'بيتزا دجاج', lines: [L('dough', 220), L('pizzaSauce', 80), L('mozz', 150), L('chicken', 80), L('pepper', 30)] },
  { keys: ['بيتزا خضار', 'بيتزا فيجي'], title: 'بيتزا خضار', lines: [L('dough', 220), L('pizzaSauce', 80), L('mozz', 150), L('pepper', 30), L('mushroom', 30), L('olives', 15)] },
  { keys: ['بيتزا'], title: 'بيتزا مارغريتا', lines: [L('dough', 220), L('pizzaSauce', 80), L('mozz', 150)] },
  { keys: ['الفريدو', 'الفريدو'], title: 'باستا ألفريدو', lines: [L('pasta', 120), L('cookCream', 120), L('chicken', 100), L('mushroom', 40), L('parmesan', 15)] },
  { keys: ['معكرونه', 'باستا', 'سباغيتي', 'سباكيتي', 'بيني'], title: 'باستا بالصلصة', lines: [L('pasta', 120), L('pizzaSauce', 100), L('parmesan', 10), L('oil', 10)] },
  // حلويات
  { keys: ['كنافه', 'كنافة'], title: 'كنافة نابلسية', lines: [L('kunafa', 100), L('akkawi', 80), L('ghee', 30), L('qatr', 60), L('pistachio', 5)] },
  { keys: ['وافل', 'وافلز'], title: 'وافل', lines: [L('waffleMix', 100), L('nutella', 30), L('fruits', 30, 'للتزيين')] },
  { keys: ['كريب'], title: 'كريب', lines: [L('crepeMix', 150), L('nutella', 35)] },
  { keys: ['بان كيك', 'بانكيك', 'بانكيك'], title: 'بان كيك', lines: [L('pancakeMix', 180, 'نحو 3 أقراص'), L('honey', 20)] },
  { keys: ['سلطه فواكه', 'فروت سلاد'], title: 'سلطة فواكه', lines: [L('fruits', 250), L('ashta', 30), L('honey', 15)] },
  { keys: ['رز بحليب', 'رز حليب', 'ارز بالحليب'], title: 'رز بحليب', lines: [L('rice', 30), L('milk', 200), L('sugar', 25)] },
  { keys: ['بوظه', 'ايس كريم', 'آيس كريم', 'جيلاتو'], title: 'بوظة (3 كرات)', lines: [L('iceCream', 180)] },
];

// المشروبات: المقادير لكوب وسط
const DRINKS: Entry[] = [
  { keys: ['كراميل ماكياتو', 'كراميل مكياتو'], title: 'كراميل ماكياتو', lines: [L('coffee', 18), L('milk', 200), L('vanilla', 15), L('caramel', 15)] },
  { keys: ['ايس لاتيه', 'لاتيه مثلج', 'ايسد لاتيه', 'لاتيه بارد'], title: 'آيس لاتيه', lines: [L('coffee', 18), L('milk', 200), L('ice', 150)] },
  { keys: ['ايس امريكانو', 'امريكانو مثلج', 'امريكانو بارد'], title: 'آيس أمريكانو', lines: [L('coffee', 18), L('ice', 150)] },
  { keys: ['ايس موكا', 'موكا مثلج', 'موكا بارد'], title: 'آيس موكا', lines: [L('coffee', 18), L('milk', 180), L('chocSauce', 30), L('ice', 150)] },
  { keys: ['فرابيه', 'فرابتشينو', 'فرابي'], title: 'فرابيه', lines: [L('coffee', 18), L('milk', 150), L('ice', 150), L('syrup', 20), L('cream', 20, 'للتزيين')] },
  { keys: ['ميلك شيك', 'ميلكشيك', 'ملك شيك'], title: 'ميلك شيك', lines: [L('iceCream', 150), L('milk', 150), L('syrup', 20, 'بنكهة الصنف')] },
  { keys: ['موهيتو'], title: 'موهيتو (دون كحول)', lines: [L('lemon', 30), L('mint', 6), L('syrup', 20), L('soda', 200), L('ice', 150)] },
  { keys: ['ليمون ونعنع', 'ليمون بالنعنع', 'ليموناضه', 'ليمونادا', 'ليمون نعنع'], title: 'ليمون ونعنع', lines: [L('lemon', 60), L('mint', 5), L('sugar', 25), L('ice', 150)] },
  { keys: ['عصير برتقال', 'برتقال طبيعي', 'برتقال فريش'], title: 'عصير برتقال طبيعي', lines: [L('orange', 600, 'لكوب 300 مل تقريباً')] },
  { keys: ['كوكتيل', 'عصير كوكتيل'], title: 'كوكتيل فواكه', lines: [L('fruits', 250), L('ashta', 50), L('honey', 20), L('nuts', 5, 'للتزيين')] },
  { keys: ['افوكادو'], title: 'عصير أفوكادو', lines: [L('avocado', 150), L('milk', 200), L('honey', 20)] },
  { keys: ['عصير مانغا', 'مانغا', 'مانجو'], title: 'عصير مانغا', lines: [L('mango', 250), L('sugar', 15)] },
  { keys: ['عصير جزر', 'جزر'], title: 'عصير جزر', lines: [L('carrot', 500, 'لكوب 300 مل تقريباً')] },
  { keys: ['عصير رمان', 'رمان'], title: 'عصير رمان', lines: [L('pomegranate', 600, 'لكوب 300 مل تقريباً')] },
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
    const isBean = /^(بن |نسكافيه)/.test(l.name);
    // القطع (خبز، فروج، قرص برغر) لا تتغير مع الحجم ولا تُقرَّب
    if (l.unit === 'pc') return l;
    const q = isBean ? (dbl && l.qty < 18 ? l.qty * 2 : l.qty) : l.qty * f;
    // تقريب مريح: لأقرب 5 للكميات الكبيرة، ولأقرب نصف للصغيرة
    return { ...l, qty: q >= 20 ? Math.round(q / 5) * 5 : Math.round(q * 2) / 2 };
  });
}

/** اقتراح من المكتبة، أو null إن لم يكن الصنف فيها */
export function libraryFor(itemName: string): LibraryHit | null {
  const n = ` ${normAr(itemName)} `;
  const LIB: Entry[] = [...FOOD, ...DRINKS];
  const hit = LIB.find((e) => e.keys.some((k) => n.includes(` ${normAr(k)} `) || n.includes(` ${normAr(k)}`)));
  if (hit) return { title: hit.title, lines: sized(itemName, hit.lines), note: FOOD.includes(hit) ? 'مقادير قياسية لحصة واحدة (اللحوم بوزنها النيء). عدّلها حسب حجم حصصك.' : 'مقادير قياسية لكوب وسط. عدّلها حسب حجم أكوابك وطريقتك.' };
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
export async function askAssistant(cafe: string, item: { id?: number; name: string; description?: string | null; category?: string }): Promise<{ lines: Suggestion[]; note: string }> {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(ASSISTANT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session?.access_token || ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafe, mode: 'recipe', item: { id: item.id, name: item.name, description: item.description || '', category: item.category || '' } }),
  }).catch(() => null);
  const out = await res?.json().catch(() => null);
  if (!res?.ok || !Array.isArray(out?.lines)) throw new Error(out?.error || 'تعذّر الوصول إلى المساعد. تأكد من الإنترنت وحاول مرة أخرى.');
  return { lines: out.lines as Suggestion[], note: String(out.note || '') };
}
