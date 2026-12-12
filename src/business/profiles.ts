// =========================================================
// أنواع النشاط: برايم كاش برنامج عام يُباع للمقاهي والمطاعم والمحلات ومحلات الورود
// والصيدليات والمكتبات والمستودعات والمدارس. لكل نوع مصطلحاته وأدواته، والكود واحد للجميع.
// إضافة نوع جديد = إضافة سطر هنا (والأدوات الخاصة به في tools.ts).
// =========================================================
export type BusinessKind = 'cafe' | 'restaurant' | 'shop' | 'flowers' | 'pharmacy' | 'library' | 'warehouse' | 'school';

export interface BusinessProfile {
  kind: BusinessKind;
  /** اسم النوع كما يظهر عند الاختيار */
  label: string;
  /** المكان: المقهى / المتجر / المستودع / المدرسة */
  place: string;
  /** قائمة ما يُباع: المنيو / الأصناف / المواد / الرسوم */
  catalog: string;
  /** صاحب الطلب: الزبون / الطالب / الجهة */
  customer: string;
  /** العملية الأساسية: طلب / فاتورة / حركة / دفعة */
  sale: string;
  sales: string;
  /** هل للنشاط طاولات وشاشة مطبخ ومنيو QR للزبائن؟ */
  dineIn: boolean;
  /** يظهر في قائمة الأنواع المتاحة للبيع الآن (الباقي قيد التجهيز) */
  ready: boolean;
}

export const PROFILES: Record<BusinessKind, BusinessProfile> = {
  cafe: { kind: 'cafe', label: 'مقهى', place: 'المقهى', catalog: 'المنيو', customer: 'الزبون', sale: 'طلب', sales: 'الطلبات', dineIn: true, ready: true },
  restaurant: { kind: 'restaurant', label: 'مطعم', place: 'المطعم', catalog: 'المنيو', customer: 'الزبون', sale: 'طلب', sales: 'الطلبات', dineIn: true, ready: true },
  shop: { kind: 'shop', label: 'محل تجاري', place: 'المحل', catalog: 'الأصناف', customer: 'الزبون', sale: 'فاتورة', sales: 'الفواتير', dineIn: false, ready: true },
  flowers: { kind: 'flowers', label: 'محل ورود وهدايا', place: 'المحل', catalog: 'الأصناف والتنسيقات', customer: 'الزبون', sale: 'فاتورة', sales: 'الفواتير', dineIn: false, ready: true },
  pharmacy: { kind: 'pharmacy', label: 'صيدلية', place: 'الصيدلية', catalog: 'الأدوية والمنتجات', customer: 'الزبون', sale: 'فاتورة', sales: 'الفواتير', dineIn: false, ready: true },
  library: { kind: 'library', label: 'مكتبة وقرطاسية', place: 'المكتبة', catalog: 'الكتب والقرطاسية', customer: 'الزبون', sale: 'فاتورة', sales: 'الفواتير', dineIn: false, ready: true },
  warehouse: { kind: 'warehouse', label: 'مستودع', place: 'المستودع', catalog: 'المواد', customer: 'الجهة', sale: 'حركة', sales: 'الحركات', dineIn: false, ready: true },
  school: { kind: 'school', label: 'مدرسة أو معهد', place: 'المدرسة', catalog: 'الرسوم والخدمات', customer: 'الطالب', sale: 'دفعة', sales: 'الدفعات', dineIn: false, ready: true },
};

/** نوع النشاط من بيانات الحساب؛ الحسابات القديمة كلها مقاهٍ */
export const profileOf = (kind?: string | null): BusinessProfile =>
  PROFILES[(kind as BusinessKind) in PROFILES ? (kind as BusinessKind) : 'cafe'];
