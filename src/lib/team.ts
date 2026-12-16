// =========================================================
// تطبيق العمال الموحّد (pv_0077): الأدوار، وجدول الدوام، والاتصال بالدالة الطرفية team (التسجيل والدخول).
// =========================================================
import { STAFF_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { sb } from './supabase';

export type TeamRole = 'manager' | 'cashier' | 'kitchen' | 'waiter' | 'captain' | 'charcoal' | 'hall' | 'dish' | 'worker';
export const TEAM_ROLE: Record<TeamRole | 'owner', string> = {
  owner: 'المالك', manager: 'مدير', cashier: 'كاشير', kitchen: 'مطبخ', waiter: 'كرسون', captain: 'كابتن الصالة',
  charcoal: 'مسؤول الأراكيل', hall: 'كرسون وأراكيل', dish: 'مجلى', worker: 'عامل',
};
export const TEAM_ROLE_HINT: Record<TeamRole, string> = {
  manager: 'حساب لوحة: كل الأدوات التي تختارها، عدا إدارة المالك.',
  cashier: 'حساب لوحة: البيع والدفع والصندوق، وما تختاره من أدوات.',
  kitchen: 'شاشة المطبخ: الطلبات وورقة المطبخ.',
  waiter: 'نداءات «الكرسون» و«الحساب» من الطاولات.',
  captain: 'يشرف على الصالة: تصله كل نداءات الطاولات.',
  charcoal: 'نداءات «تغيير الفحم».',
  hall: 'نداءات الكرسون والفحم والحساب.',
  dish: 'الدوام والحضور والإشعارات.',
  worker: 'الدوام والحضور والإشعارات، وما تختاره من نداءات.',
};
/** أدوار لها أدوات في اللوحة (والبقية عمال: شاشة العامل) */
export const isPanelRole = (r: string): r is 'manager' | 'cashier' | 'kitchen' => r === 'manager' || r === 'cashier' || r === 'kitchen';
/** أدوار العمال التي تحتاج نداءات الطاولات */
export const HALL_CALL_ROLES: TeamRole[] = ['waiter', 'captain', 'charcoal', 'hall'];

// ---------- نداءات الطاولات التي تصل كل عامل ----------
export type CallKind = 'waiter' | 'bill' | 'charcoal';
export const CALL_KINDS: Array<[CallKind, string]> = [['waiter', 'نداء الكرسون'], ['bill', 'طلب الحساب'], ['charcoal', 'تغيير الفحم']];
export const defaultCalls = (r: TeamRole): CallKind[] =>
  r === 'waiter' ? ['waiter', 'bill'] : r === 'charcoal' ? ['charcoal'] : r === 'dish' || r === 'worker' ? [] : ['waiter', 'bill', 'charcoal'];

// ---------- جدول الدوام: {"0": [["09:00","17:00"]]} المفتاح يوم الأسبوع (0 = الأحد) ----------
export type Schedule = Record<string, Array<[string, string]>>;
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
/** ترتيب العرض: الأسبوع يبدأ بالسبت */
export const WEEK = [6, 0, 1, 2, 3, 4, 5];

export interface Duty {
  on: boolean;
  enforce: boolean;
  suspended: boolean;
  override_until: string | null;
  schedule: Schedule;
  clocked_in: string | null;
  shift: { s: string; e: string } | null;
}

const tFmt = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: 'numeric', minute: '2-digit' });
export const fmtTime = (ts: string | number | Date) => tFmt.format(new Date(ts));
/** «09:00» ← «9:00 ص» */
export function fmtHM(hm: string) {
  const [h, m] = hm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}
/** ملخص الجدول: «السبت–الخميس 9:00 ص – 5:00 م» أو أيام متفرقة */
export function scheduleText(s: Schedule | null | undefined) {
  const days = WEEK.filter((d) => s?.[d]?.length);
  if (!days.length) return 'بلا جدول دوام';
  const groups = new Map<string, number[]>();
  for (const d of days) {
    const k = s![d].map(([a, b]) => `${fmtHM(a)} – ${fmtHM(b)}`).join(' و');
    groups.set(k, [...(groups.get(k) || []), d]);
  }
  return [...groups].map(([k, ds]) => `${ds.length === 7 ? 'كل الأيام' : ds.map((d) => DAYS[d]).join('، ')}: ${k}`).join(' · ');
}
export function minutesText(m: number) {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  if (!h) return `${r} دقيقة`;
  return `${h} ساعة${r ? ` و${r} دقيقة` : ''}`;
}

/** رابط الدعوة: يفتح تطبيق العمال على شاشة التسجيل والرمز مكتوب */
export const inviteUrl = (code: string) => `${STAFF_URL}join?c=${encodeURIComponent(code)}`;

/** الدالة الطرفية team: التسجيل والدخول، ثم فتح الجلسة برمز لمرة واحدة */
export async function teamAuth(body: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/team`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY }, body: JSON.stringify(body),
    });
  } catch { throw new Error('تعذّر الاتصال. تأكد من الإنترنت.'); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.token_hash) throw new Error(out.error || 'تعذّر الدخول. حاول بعد قليل.');
  const { error } = await sb.auth.verifyOtp({ token_hash: out.token_hash, type: 'email' });
  if (error) throw new Error('تعذّر الدخول. حاول مرة أخرى.');
  return out as { role?: TeamRole };
}

/** آخر رقم أو بريد دخل به الموظف على هذا الجهاز (لتسهيل الدخول التالي) */
const IDENT = 'pc-team-ident';
export const savedIdent = () => { try { return localStorage.getItem(IDENT) || ''; } catch { return ''; } };
export const saveIdent = (v: string) => { try { localStorage.setItem(IDENT, v); } catch { /* نكمل دونه */ } };
