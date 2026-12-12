// =========================================================
// هوية كل نوع نشاط: ما يحتاجه المقهى يختلف عمّا يحتاجه محل الورد أو المستودع أو المدرسة،
// فلكل نوع هنا أسماؤه وأقسامه الجاهزة وحالات أصنافه وصفحة زبائنه وشكل فاتورته. لا يُكتب نص خاص بنوع في أي شاشة:
// تسأل الشاشة هذا الملف. نوع جديد = كتلة جديدة هنا (ومعها الأدوات في tools.ts والمفردات في profiles.ts).
// الأصناف والمنيو المنشور للزبائن يخص المقهى والمطعم والمتجر ومحل الورد. أما المستودع والمدرسة فقوائمهما داخلية.
// =========================================================
import type { BusinessKind } from './profiles';

export type StatusKey = 'available' | 'sold_out' | 'soon' | 'custom' | 'hidden';
export interface StatusText { label: string; hint: string }
export interface ReceiptIdentity {
  /** عنوان الورقة: فاتورة، سند… */
  doc: string;
  /** رسم خطّي بجانب اسم النشاط (24×24) */
  icon: string;
  itemCol: string;
  countLabel: string;
  totalLabel: string;
  /** عبارة النهاية الافتراضية */
  footer: string;
  /** يطبع مكان الطلب (طاولة، سفري)؟ وإلا يُكتفى باسم الزبون إن وُجد */
  place: boolean;
  sample: { kind: 'table' | 'counter' | 'takeaway'; table?: number; name?: string; lines: Array<{ name: string; price: number; qty: number; note?: string }> };
}
export interface Identity {
  /** المفرد والجمع بلا «ال». sectionFem: القسم مؤنث (فئة) فتتغير الضمائر */
  item: string; items: string; section: string; sections: string; sectionFem: boolean;
  /** «صنفاً واحداً» بالجنس الصحيح، لرسالة «أضف … على الأقل» */
  oneItem: string;
  newItem: string; addAction: string;
  priceLabel: string; availLabel: string; descLabel: string;
  ph: { name: string; price: string; desc: string };
  quick: string[];
  status: Record<StatusKey, StatusText>;
  /** ما يُختار منها في نافذة الحالة */
  allowed: StatusKey[];
  /** الصورة: أساسية عند الزبون، أو اختيارية، أو غير مستعملة */
  image: 'main' | 'optional' | 'none';
  barcode: boolean;
  /** صفحة الزبائن العامة (null = لا صفحة) */
  page: null | { name: string; title: string; line: string; en: string };
  /** مثال يُكتب في الأقسام الفارغة */
  empty: string;
  receipt: ReceiptIdentity;
}

const T = (label: string, hint = ''): StatusText => ({ label, hint });
const SOLD = 'يظهر للزبون أنه نفد';

const ICON = {
  cup: "<path d='M10 2v2'/><path d='M14 2v2'/><path d='M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1'/><path d='M6 2v2'/>",
  utensils: "<path d='M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2'/><path d='M7 2v20'/><path d='M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7'/>",
  bag: "<path d='M16 10a4 4 0 0 1-8 0'/><path d='M3.103 6.034h17.794'/><path d='M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z'/>",
  flower: "<path d='M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1'/><circle cx='12' cy='8' r='2'/><path d='M12 10v12'/><path d='M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5'/><path d='M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5'/>",
  box: "<path d='M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z'/><path d='M12 22V12'/><polyline points='3.29 7 12 12 20.71 7'/><path d='m7.5 4.27 9 5.15'/>",
  pill: "<path d='m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z'/><path d='m8.5 8.5 7 7'/>",
  book: "<path d='M12 7v14'/><path d='M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'/>",
  cap: "<path d='M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z'/><path d='M22 10v6'/><path d='M6 12.5V16a6 3 0 0 0 12 0v-3.5'/>",
};

/** مقهى ومطعم: منيو بطاولات وطلبات ومطبخ */
const DINE_STATUS: Record<StatusKey, StatusText> = {
  available: T('متوفر'), sold_out: T('نفد', SOLD), soon: T('قريباً', 'يظهر «قريباً» ولا يُطلب'),
  custom: T('حالة تكتبها', 'مثلاً: بعد الساعة 5'), hidden: T('مخفي', 'لا يظهر للزبون أبداً'),
};

export const IDENTITY: Record<BusinessKind, Identity> = {
  cafe: {
    item: 'صنف', items: 'أصناف', section: 'قسم', sections: 'أقسام', sectionFem: false, oneItem: 'صنفاً واحداً', newItem: 'صنف جديد', addAction: 'إضافة الصنف',
    priceLabel: 'السعر (ل.س)', availLabel: 'متوفر الآن', descLabel: 'وصف قصير (اختياري)',
    ph: { name: 'مثلاً: قهوة تركية', price: '12000', desc: 'مثلاً: قهوة مع هيل' },
    quick: ['مشروبات ساخنة', 'مشروبات باردة', 'حلويات', 'وجبات خفيفة'],
    status: DINE_STATUS, allowed: ['available', 'sold_out', 'soon', 'custom', 'hidden'],
    image: 'main', barcode: true,
    page: { name: 'المنيو', title: 'رابط المنيو للزبائن', line: 'امسح الرمز لعرض المنيو', en: 'CAFE & MORE' },
    empty: 'ابدأ بقسم، أو اختر أحد هذه الأقسام بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.cup, itemCol: 'الصنف', countLabel: 'عدد القطع', totalLabel: 'إجمالي الفاتورة', footer: 'شكراً لزيارتكم', place: true,
      sample: { kind: 'table', table: 5, lines: [{ name: 'قهوة تركية', price: 6000, qty: 2, note: 'بلا سكر' }, { name: 'كرواسان', price: 11000, qty: 1 }] },
    },
  },
  restaurant: {
    item: 'صنف', items: 'أصناف', section: 'قسم', sections: 'أقسام', sectionFem: false, oneItem: 'صنفاً واحداً', newItem: 'صنف جديد', addAction: 'إضافة الصنف',
    priceLabel: 'السعر (ل.س)', availLabel: 'متوفر الآن', descLabel: 'وصف قصير أو مكوّنات (اختياري)',
    ph: { name: 'مثلاً: شيش طاووق', price: '55000', desc: 'مثلاً: مع أرز وسلطة' },
    quick: ['مقبلات', 'أطباق رئيسية', 'سلطات', 'مشروبات', 'حلويات'],
    status: DINE_STATUS, allowed: ['available', 'sold_out', 'soon', 'custom', 'hidden'],
    image: 'main', barcode: true,
    page: { name: 'المنيو', title: 'رابط المنيو للزبائن', line: 'امسح الرمز لعرض المنيو', en: 'RESTAURANT' },
    empty: 'ابدأ بقسم، أو اختر أحد هذه الأقسام بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.utensils, itemCol: 'الصنف', countLabel: 'عدد الأطباق', totalLabel: 'إجمالي الفاتورة', footer: 'بالعافية، وشكراً لزيارتكم', place: true,
      sample: { kind: 'table', table: 3, lines: [{ name: 'شيش طاووق', price: 55000, qty: 2, note: 'بلا ثوم' }, { name: 'حمص', price: 15000, qty: 1 }, { name: 'لبن عيران', price: 7000, qty: 2 }] },
    },
  },
  shop: {
    item: 'منتج', items: 'منتجات', section: 'فئة', sections: 'فئات', sectionFem: true, oneItem: 'منتجاً واحداً', newItem: 'منتج جديد', addAction: 'إضافة المنتج',
    priceLabel: 'سعر البيع (ل.س)', availLabel: 'متوفر للبيع', descLabel: 'الوحدة أو المواصفات (اختياري)',
    ph: { name: 'مثلاً: أرز مصري 1 كغ', price: '18000', desc: 'مثلاً: كيس 1 كغ' },
    quick: ['مواد غذائية', 'معلبات', 'منظفات', 'مشروبات', 'متفرقات'],
    status: {
      available: T('متوفر'), sold_out: T('غير متوفر', 'يظهر للزبون أنه غير متوفر حالياً'), soon: T('قريباً'), custom: T('حالة تكتبها'),
      hidden: T('مخفي', 'لا يظهر للزبون، ويبقى للبيع في الكاشير'),
    },
    allowed: ['available', 'sold_out', 'hidden'],
    image: 'optional', barcode: true,
    page: { name: 'صفحة المنتجات', title: 'رابط المنتجات للزبائن', line: 'امسح الرمز لتصفّح المنتجات', en: 'SHOP' },
    empty: 'ابدأ بفئة، أو اختر إحدى هذه الفئات بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.bag, itemCol: 'المنتج', countLabel: 'عدد القطع', totalLabel: 'إجمالي الفاتورة', footer: 'شكراً لتسوّقكم معنا', place: false,
      sample: { kind: 'counter', lines: [{ name: 'أرز مصري 1 كغ', price: 18000, qty: 2 }, { name: 'زيت 1 لتر', price: 30000, qty: 1 }, { name: 'سكر 1 كغ', price: 12000, qty: 1 }] },
    },
  },
  flowers: {
    item: 'منتج', items: 'منتجات', section: 'فئة', sections: 'فئات', sectionFem: true, oneItem: 'منتجاً واحداً', newItem: 'منتج جديد', addAction: 'إضافة المنتج',
    priceLabel: 'السعر (ل.س)', availLabel: 'متوفر الآن', descLabel: 'وصف التنسيقة أو الهدية (اختياري)',
    ph: { name: 'مثلاً: باقة ورد جوري أحمر', price: '150000', desc: 'مثلاً: 12 وردة مع تغليف وبطاقة' },
    quick: ['باقات ورد', 'تنسيقات', 'هدايا', 'نباتات', 'مناسبات'],
    status: {
      available: T('متوفر'), sold_out: T('غير متوفر اليوم', 'يظهر للزبون أنه غير متوفر حالياً'), soon: T('قريباً'),
      custom: T('حالة تكتبها', 'مثلاً: حسب الطلب، تُجهَّز خلال يوم'), hidden: T('مخفي', 'لا يظهر للزبون'),
    },
    allowed: ['available', 'sold_out', 'custom', 'hidden'],
    image: 'main', barcode: true,
    page: { name: 'معرض المنتجات', title: 'رابط المعرض للزبائن', line: 'امسح الرمز لتصفّح المعرض', en: 'FLOWERS & GIFTS' },
    empty: 'ابدأ بفئة، أو اختر إحدى هذه الفئات بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.flower, itemCol: 'المنتج', countLabel: 'عدد القطع', totalLabel: 'إجمالي الفاتورة', footer: 'نتمنى لكم مناسبة سعيدة', place: false,
      sample: { kind: 'counter', lines: [{ name: 'باقة ورد جوري', price: 150000, qty: 1, note: 'مع بطاقة إهداء' }, { name: 'علبة شوكولا', price: 60000, qty: 1 }, { name: 'نبتة صبار', price: 25000, qty: 2 }] },
    },
  },
  pharmacy: {
    item: 'منتج', items: 'منتجات', section: 'فئة', sections: 'فئات', sectionFem: true, oneItem: 'منتجاً واحداً', newItem: 'منتج جديد', addAction: 'إضافة المنتج',
    priceLabel: 'سعر البيع (ل.س)', availLabel: 'متوفر للبيع', descLabel: 'الاسم العلمي والعيار والعبوة (اختياري)',
    ph: { name: 'مثلاً: بنادول 500 ملغ', price: '9000', desc: 'مثلاً: باراسيتامول، علبة 24 حبة' },
    quick: ['أدوية', 'مسكنات وخافضات حرارة', 'فيتامينات ومكملات', 'العناية بالبشرة', 'مستلزمات الأطفال', 'مستلزمات طبية'],
    status: {
      available: T('متوفر'), sold_out: T('غير متوفر', 'يظهر للزبون أنه غير متوفر حالياً'), soon: T('قريباً'),
      custom: T('حالة تكتبها', 'مثلاً: يُصرف بوصفة طبية'), hidden: T('مخفي', 'لا يظهر للزبون، ويبقى للبيع في الكاشير'),
    },
    allowed: ['available', 'sold_out', 'custom', 'hidden'],
    image: 'optional', barcode: true,
    page: { name: 'صفحة المنتجات', title: 'رابط المنتجات للزبائن', line: 'امسح الرمز لتصفّح المنتجات', en: 'PHARMACY' },
    empty: 'ابدأ بفئة، أو اختر إحدى هذه الفئات بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.pill, itemCol: 'المنتج', countLabel: 'عدد القطع', totalLabel: 'إجمالي الفاتورة', footer: 'نتمنى لكم دوام الصحة والعافية', place: false,
      sample: { kind: 'counter', lines: [{ name: 'بنادول 500 ملغ', price: 9000, qty: 2 }, { name: 'فيتامين سي 1000', price: 35000, qty: 1 }, { name: 'لصاقات جروح', price: 6000, qty: 1 }] },
    },
  },
  library: {
    item: 'منتج', items: 'منتجات', section: 'فئة', sections: 'فئات', sectionFem: true, oneItem: 'منتجاً واحداً', newItem: 'منتج جديد', addAction: 'إضافة المنتج',
    priceLabel: 'سعر البيع (ل.س)', availLabel: 'متوفر للبيع', descLabel: 'المؤلف ودار النشر أو المواصفات (اختياري)',
    ph: { name: 'مثلاً: دفتر 100 ورقة', price: '8000', desc: 'مثلاً: مسطّر، غلاف كرتون' },
    quick: ['كتب', 'روايات وقصص', 'كتب مدرسية', 'دفاتر', 'أقلام وأدوات', 'حقائب مدرسية', 'تصوير وطباعة'],
    status: {
      available: T('متوفر'), sold_out: T('غير متوفر', 'يظهر للزبون أنه غير متوفر حالياً'), soon: T('قريباً', 'مثلاً: طبعة جديدة قادمة'),
      custom: T('حالة تكتبها', 'مثلاً: يُطلب خلال أسبوع'), hidden: T('مخفي', 'لا يظهر للزبون، ويبقى للبيع في الكاشير'),
    },
    allowed: ['available', 'sold_out', 'soon', 'custom', 'hidden'],
    image: 'optional', barcode: true,
    page: { name: 'صفحة الكتب والقرطاسية', title: 'رابط المكتبة للزبائن', line: 'امسح الرمز لتصفّح الكتب والقرطاسية', en: 'BOOKSHOP' },
    empty: 'ابدأ بفئة، أو اختر إحدى هذه الفئات بضغطة:',
    receipt: {
      doc: 'فاتورة', icon: ICON.book, itemCol: 'المنتج', countLabel: 'عدد القطع', totalLabel: 'إجمالي الفاتورة', footer: 'شكراً لزيارتكم، وقراءة ممتعة', place: false,
      sample: { kind: 'counter', lines: [{ name: 'دفتر 100 ورقة', price: 8000, qty: 3 }, { name: 'علبة أقلام تلوين', price: 25000, qty: 1 }, { name: 'تصوير ورقة A4', price: 500, qty: 20 }] },
    },
  },
  warehouse: {
    item: 'مادة', items: 'مواد', section: 'تصنيف', sections: 'تصنيفات', sectionFem: false, oneItem: 'مادة واحدة', newItem: 'مادة جديدة', addAction: 'إضافة المادة',
    priceLabel: 'سعر الوحدة (ل.س)', availLabel: 'متوفرة في المستودع', descLabel: 'الوحدة والملاحظات (اختياري)',
    ph: { name: 'مثلاً: طحين 50 كغ', price: '350000', desc: 'مثلاً: كيس 50 كغ، المورد: شركة النور' },
    quick: ['مواد أولية', 'مواد تعبئة', 'قطع', 'متفرقات'],
    status: { available: T('متوفرة'), sold_out: T('نفدت'), soon: T('قريباً'), custom: T('حالة تكتبها'), hidden: T('موقوفة', 'لا تظهر في قوائم الصرف') },
    allowed: ['available', 'sold_out', 'hidden'],
    image: 'none', barcode: true, page: null,
    empty: 'ابدأ بتصنيف، أو اختر أحد هذه التصنيفات بضغطة:',
    receipt: {
      doc: 'سند', icon: ICON.box, itemCol: 'المادة', countLabel: 'عدد الوحدات', totalLabel: 'إجمالي السند', footer: 'تم الاستلام والتسليم حسب السند', place: false,
      sample: { kind: 'counter', name: 'شركة النور', lines: [{ name: 'طحين 50 كغ', price: 350000, qty: 4 }, { name: 'كرتون كبير', price: 12000, qty: 20 }] },
    },
  },
  school: {
    item: 'رسم', items: 'رسوم', section: 'نوع', sections: 'أنواع', sectionFem: false, oneItem: 'رسماً واحداً', newItem: 'رسم جديد', addAction: 'إضافة الرسم',
    priceLabel: 'المبلغ (ل.س)', availLabel: 'فعّال', descLabel: 'تفاصيل (اختياري)',
    ph: { name: 'مثلاً: القسط الشهري', price: '300000', desc: 'مثلاً: يُدفع في أول كل شهر' },
    quick: ['أقساط', 'كتب وقرطاسية', 'نقل', 'أنشطة'],
    status: { available: T('فعّال'), sold_out: T('موقوف'), soon: T('قريباً'), custom: T('حالة تكتبها'), hidden: T('موقوف', 'لا يظهر عند التحصيل') },
    allowed: ['available', 'hidden'],
    image: 'none', barcode: false, page: null,
    empty: 'ابدأ بنوع، أو اختر أحد هذه الأنواع بضغطة:',
    receipt: {
      doc: 'إيصال', icon: ICON.cap, itemCol: 'الرسم', countLabel: 'عدد البنود', totalLabel: 'إجمالي الإيصال', footer: 'نشكركم على ثقتكم', place: false,
      sample: { kind: 'counter', name: 'أحمد محمد', lines: [{ name: 'القسط الشهري', price: 300000, qty: 1 }, { name: 'كتب وقرطاسية', price: 120000, qty: 1 }] },
    },
  },
};

/** «ال» التعريف: قسم ← القسم */
export const the = (w: string) => `ال${w}`;
export const identityOf = (kind?: string | null): Identity => IDENTITY[(kind as BusinessKind) in IDENTITY ? (kind as BusinessKind) : 'cafe'];

// ---------- مسار الطلب: كلمات كل نشاط ----------
// المقهى «قيد التحضير / سفري»، ومحل الورد «قيد التنسيق / استلام أو توصيل»، والمتجر «قيد التجهيز / استلام».
export interface Flow {
  /** هل للطلب مراحل (قبول ثم جاهز)؟ المقهى والمطعم ومحل الورد والمتجر، أما الباقي فبيع مباشر */
  stages: boolean;
  /** أسماء الحالات كما تظهر للموظف */
  status: { new: string; preparing: string; ready: string; done: string };
  /** زر القبول وزر الجاهز وعنوان العمود الأخير في شاشة المطبخ */
  accept: string; readyBtn: string; readyCol: string;
  /** مكان الطلب: بيع على الكاونتر، وطلب من الجوال للخارج */
  counter: string; take: string;
  /** أسماء الأمكنة في نافذة الدفع ونقطة البيع */
  kinds: { counter: string; takeaway: string };
}
const COMMON = { new: 'جديد', done: 'تم التسليم' };
export const FLOW: Record<BusinessKind, Flow> = {
  cafe: { stages: true, status: { ...COMMON, preparing: 'قيد التحضير', ready: 'جاهز' }, accept: 'قبول', readyBtn: 'جاهز', readyCol: 'جاهز للتسليم', counter: 'كاونتر', take: 'سفري', kinds: { counter: 'كاونتر', takeaway: 'سفري' } },
  restaurant: { stages: true, status: { ...COMMON, preparing: 'قيد الطهي', ready: 'جاهز للتقديم' }, accept: 'بدء الطهي', readyBtn: 'جاهز', readyCol: 'جاهز للتقديم', counter: 'كاونتر', take: 'سفري', kinds: { counter: 'كاونتر', takeaway: 'سفري' } },
  shop: { stages: true, status: { ...COMMON, preparing: 'قيد التجهيز', ready: 'جاهز للاستلام' }, accept: 'بدء التجهيز', readyBtn: 'جاهز للاستلام', readyCol: 'جاهز للاستلام', counter: 'في المحل', take: 'استلام', kinds: { counter: 'في المحل', takeaway: 'استلام من المحل' } },
  flowers: { stages: true, status: { ...COMMON, preparing: 'قيد التنسيق', ready: 'جاهز للاستلام أو التوصيل' }, accept: 'بدء التنسيق', readyBtn: 'تم التنسيق', readyCol: 'جاهز للتسليم', counter: 'في المحل', take: 'استلام أو توصيل', kinds: { counter: 'في المحل', takeaway: 'استلام أو توصيل' } },
  pharmacy: { stages: true, status: { ...COMMON, preparing: 'قيد التجهيز', ready: 'جاهز للاستلام' }, accept: 'بدء التجهيز', readyBtn: 'جاهز للاستلام', readyCol: 'جاهز للاستلام', counter: 'في الصيدلية', take: 'استلام أو توصيل', kinds: { counter: 'في الصيدلية', takeaway: 'استلام أو توصيل' } },
  library: { stages: true, status: { ...COMMON, preparing: 'قيد التجهيز', ready: 'جاهز للاستلام' }, accept: 'بدء التجهيز', readyBtn: 'جاهز للاستلام', readyCol: 'جاهز للاستلام', counter: 'في المكتبة', take: 'استلام أو توصيل', kinds: { counter: 'في المكتبة', takeaway: 'استلام أو توصيل' } },
  warehouse: { stages: false, status: { ...COMMON, preparing: 'قيد التجهيز', ready: 'جاهز للصرف' }, accept: 'بدء التجهيز', readyBtn: 'جاهز للصرف', readyCol: 'جاهز للصرف', counter: 'في المستودع', take: 'تسليم خارجي', kinds: { counter: 'في المستودع', takeaway: 'تسليم خارجي' } },
  school: { stages: false, status: { ...COMMON, preparing: 'قيد المعالجة', ready: 'جاهز' }, accept: 'بدء', readyBtn: 'جاهز', readyCol: 'جاهز', counter: 'في الإدارة', take: 'عن بُعد', kinds: { counter: 'في الإدارة', takeaway: 'عن بُعد' } },
};
export const flowOf = (kind?: string | null): Flow => FLOW[(kind as BusinessKind) in FLOW ? (kind as BusinessKind) : 'cafe'];

// ---------- بطاقة الولاء: لكل نشاط رمزه ومكافآته ----------
// الرمز المرسوم على بطاقة الزبون في صفحته العامة هو نفسه (m/menu.js، مفتاح stamp).
export interface Loyalty {
  /** اسم الوحدة: ختم/أختام، وردة/ورود */
  one: string; many: string; manyIn: string;
  /** «كم ختماً» / «كم وردة» */
  acc: string;
  /** رمز البطاقة (Lucide)، ويطابق ما في صفحة الزبائن */
  glyph: 'bean' | 'fork' | 'tag' | 'flower' | 'pill' | 'book';
  /** مكافآت جاهزة تُختار بضغطة */
  rewards: string[];
  /** نص يشرح قاعدة البطاقة للموظف */
  rule: string;
}
export const LOYALTY: Record<BusinessKind, Loyalty> = {
  cafe: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'bean', rewards: ['مشروب مجاني', 'قهوة مجانية', 'حلوى مجانية', 'خصم 50%'], rule: 'كل طلب مدفوع = ختم' },
  restaurant: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'fork', rewards: ['وجبة مجانية', 'طبق حلويات مجاني', 'مشروب مجاني', 'خصم 30% على الفاتورة'], rule: 'كل طلب مدفوع = ختم' },
  shop: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'tag', rewards: ['خصم 20% على مشترياتك', 'هدية من المحل', 'خصم 50% على قطعة', 'توصيل مجاني'], rule: 'كل عملية شراء = ختم' },
  flowers: { one: 'وردة', many: 'ورود', manyIn: 'ورود', acc: 'وردة', glyph: 'flower', rewards: ['وردة هدية', 'باقة صغيرة هدية', 'خصم 25% على باقتك', 'توصيل مجاني'], rule: 'كل طلب مدفوع = وردة تُضاف إلى بطاقتك' },
  pharmacy: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'pill', rewards: ['خصم 10% على مشترياتك', 'هدية من منتجات العناية', 'توصيل مجاني'], rule: 'كل عملية شراء = ختم' },
  library: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'book', rewards: ['خصم 15% على مشترياتك', 'دفتر هدية', 'تصوير مجاني 50 ورقة'], rule: 'كل عملية شراء = ختم' },
  warehouse: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'tag', rewards: ['خصم 5% على الطلب'], rule: 'كل عملية = ختم' },
  school: { one: 'ختم', many: 'أختام', manyIn: 'أختام', acc: 'ختماً', glyph: 'tag', rewards: ['خصم على القسط'], rule: 'كل دفعة = ختم' },
};
export const loyaltyOf = (kind?: string | null): Loyalty => LOYALTY[(kind as BusinessKind) in LOYALTY ? (kind as BusinessKind) : 'cafe'];

/** أمثلة نصية خاصة بكل نشاط (للحقول الإرشادية) */
export const EXAMPLES: Record<string, { offer: string; event: string; time: string; ad: string; mats: string; buy: string }> = {
  cafe: { offer: 'مثال: خصم 20% على الحلويات', event: 'مثال: سهرة طرب وعود', time: 'مثال: 9:00 مساءً', ad: 'مثال: عصير طازج كل صباح!', mats: 'مثلاً: بن، حليب، أكواب، علب', buy: 'مثلاً: من المورّد' },
  restaurant: { offer: 'مثال: خصم 15% على وجبات الغداء', event: 'مثال: سهرة عائلية وشواء مفتوح', time: 'مثال: 8:00 مساءً', ad: 'مثال: وجبة اليوم بسعر خاص!', mats: 'مثلاً: لحم، دجاج، أرز، زيت', buy: 'مثلاً: من المورّد' },
  shop: { offer: 'مثال: تخفيضات نهاية الموسم 30%', event: 'مثال: افتتاح مجموعة جديدة', time: 'مثال: من الغد حتى الجمعة', ad: 'مثال: وصل حديثاً: مجموعة الشتاء!', mats: 'مثلاً: أكياس، علب تغليف، شماعات', buy: 'مثلاً: من تاجر الجملة' },
  flowers: { offer: 'مثال: خصم 20% على باقات الورد', event: 'مثال: عرض عيد الأم', time: 'مثال: من 15 إلى 21 آذار', ad: 'مثال: ورد جوري طازج وصل اليوم!', mats: 'مثلاً: ورد جوري، أشرطة، ورق تغليف', buy: 'مثلاً: من مشتل الورد' },
  pharmacy: { offer: 'مثال: خصم 15% على الفيتامينات', event: 'مثال: يوم فحص ضغط وسكر مجاني', time: 'مثال: السبت من 10 صباحاً', ad: 'مثال: وصلت منتجات العناية بالبشرة!', mats: 'مثلاً: أكياس، علب، ملصقات', buy: 'مثلاً: من مستودع الأدوية' },
  library: { offer: 'مثال: خصم 10% على القوائم المدرسية', event: 'مثال: توقيع كتاب جديد', time: 'مثال: الخميس 5 مساءً', ad: 'مثال: وصلت مستلزمات العودة إلى المدرسة!', mats: 'مثلاً: ورق تصوير، حبر، أكياس', buy: 'مثلاً: من دار النشر أو تاجر الجملة' },
  warehouse: { offer: 'مثال: خصم على الكميات الكبيرة', event: 'مثال: وصول شحنة جديدة', time: 'مثال: بداية الأسبوع', ad: 'مثال: أسعار جملة جديدة!', mats: 'مثلاً: كراتين، منصّات، أكياس', buy: 'مثلاً: من المورّد' },
  school: { offer: 'مثال: خصم 10% للأخوة', event: 'مثال: يوم مفتوح للأهالي', time: 'مثال: 10:00 صباحاً', ad: 'مثال: بدء التسجيل للعام الجديد!', mats: 'مثلاً: قرطاسية، كتب، أدوات', buy: 'مثلاً: من المكتبة' },
};
export const examplesOf = (kind?: string | null) => EXAMPLES[kind ?? 'cafe'] ?? EXAMPLES.cafe;
