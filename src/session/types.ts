// شكل بيانات الحساب كما تعيده الدالة my_cafes في القاعدة
import type { Duty } from '../lib/team';
import type { External } from '../lib/external';
export type Role = 'owner' | 'manager' | 'cashier' | 'kitchen';

export interface Business {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  brand_color: string;
  parent_id: string | null;
  branch_label: string | null;
  role: Role;
  member_name: string | null;
  /** الوحدات المفتوحة الآن (مدفوعة وضمن المهلة) */
  modules: Record<string, boolean>;
  /** الوحدات المشترك بها ولو انتهت */
  subscribed?: Record<string, boolean>;
  ends_at: string | null;
  state: 'active' | 'grace' | 'expired';
  grace_days: number;
  /** حساب تجريبي: يُقفل عند ends_at تماماً، بلا أيام سماح */
  trial?: boolean;
  /** أوقفته الإدارة: كل شيء مقفل وبياناته محفوظة */
  suspended?: boolean;
  /** نوع النشاط (يُضاف في القاعدة لاحقاً؛ غيابه = مقهى) */
  kind?: string | null;
  /** أدوات اختارتها الإدارة لهذا الموظف (null = كل أدوات دوره) */
  tools?: string[] | null;
  /** وصف عمله كما كتبته الإدارة */
  job?: string | null;
  /** حالة الدوام (لغير المالك) */
  duty?: Duty | null;
  /** مشروع خاص من برايم فيو (مثل ديلي دوز): له تطبيقه، وهنا إدارة فريقه فقط */
  external?: External | null;
  /** صلاحيات فتحها المالك للكاشير (pv_0092) */
  perms?: string[] | null;
}

export const ROLE_LABEL: Record<Role, string> = { owner: 'المالك', manager: 'مدير', cashier: 'كاشير', kitchen: 'مطبخ' };
