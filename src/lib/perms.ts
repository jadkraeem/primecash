// =========================================================
// صلاحيات الكاشير (صفحة «الصلاحيات»، pv_0092): المالك يفتح للكاشير عمليات كانت للمالك والمدير فقط.
// القفل الحقيقي في القاعدة (private.perm_ok)؛ هنا لإظهار الأزرار والأدوات فقط.
// =========================================================
import type { Business } from '../session/types';

export type Perm = 'menu' | 'price' | 'orders' | 'expenses' | 'reports' | 'inventory' | 'suppliers' | 'credit' | 'loyalty' | 'tables' | 'schedule' | 'wifi' | 'print' | 'audit' | 'fx';

export interface PermInfo { key: Perm; label: string; hint: string; module: string | null; dineIn?: boolean }
export const PERMS: Array<{ group: string; items: PermInfo[] }> = [
  { group: 'البيع والطلبات', items: [
    { key: 'price', label: 'الخصم وتغيير السعر في الطلب', hint: 'دون أن يطلب موافقتك.', module: 'orders' },
    { key: 'orders', label: 'تعديل الطلبات وإلغاؤها والتراجع عن الدفع', hint: 'بعد إرسالها أو دفعها، دون طلب موافقة.', module: 'orders' },
    { key: 'tables', label: 'إدارة الطاولات وإعدادات الطلبات', hint: 'إضافة الطاولات وتعديلها، واستقبال الطلبات والسفري.', module: 'orders', dineIn: true },
    { key: 'schedule', label: 'إعدادات المواعيد والحجوزات', hint: 'الأوقات والإغلاقات وتعديل الحجوزات.', module: 'booking' },
  ] },
  { group: 'الأصناف والمخزون', items: [
    { key: 'menu', label: 'إضافة الأصناف وتعديل أسعارها', hint: 'وحذفها وترتيبها والاستيراد من Excel.', module: 'menu' },
    { key: 'inventory', label: 'إدارة المخزون والمقادير والكلفة', hint: 'إضافة المواد وتعديلها، والجرد، ووصفات الأصناف.', module: 'inventory' },
    { key: 'suppliers', label: 'الموردون والمشتريات', hint: 'عرض الموردين وتسجيل المشتريات والدفعات.', module: 'suppliers' },
  ] },
  { group: 'المال والتقارير', items: [
    { key: 'reports', label: 'التقارير والنظرة العامة', hint: 'المبيعات والأرباح وتقرير الأصناف وسجل الورديات.', module: 'accounting' },
    { key: 'expenses', label: 'تعديل المصاريف وحذفها', hint: 'حتى بعد إغلاق الوردية، دون طلب موافقة.', module: 'accounting' },
    { key: 'credit', label: 'إلغاء حركات الديون', hint: 'في دفتر العملاء والديون.', module: 'credit' },
    { key: 'fx', label: 'سعر الدولار', hint: 'تغيير سعر الصرف وتسعير الأصناف بالدولار.', module: 'menu' },
  ] },
  { group: 'الزبائن والنظام', items: [
    { key: 'loyalty', label: 'إدارة بطاقات الولاء', hint: 'تعديل البطاقات والأختام والإعدادات.', module: 'loyalty' },
    { key: 'wifi', label: 'إعداد شبكة الواي فاي', hint: 'اسم الشبكة وكلمة السر في المنيو.', module: 'orders', dineIn: true },
    { key: 'print', label: 'شكل الفاتورة', hint: 'ما يُطبع في الفاتورة وترتيبه.', module: 'orders' },
    { key: 'audit', label: 'سجل التتبع', hint: 'من فعل ماذا ومتى.', module: null },
  ] },
];

/** هل يملك هذا الحساب الصلاحية؟ المالك والمدير دائماً، والكاشير إن فتحها له المالك */
export const can = (b: Pick<Business, 'role' | 'perms'>, p: Perm) =>
  b.role === 'owner' || b.role === 'manager' || (b.role === 'cashier' && !!b.perms?.includes(p));
