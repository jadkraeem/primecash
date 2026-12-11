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
