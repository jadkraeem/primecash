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
  /** سبب القفل: خارج شبكة المحل، أو خارج الدوام. close = يُغلق عند نهاية الدوام (+ grace دقيقة) */
  door?: 'network' | 'off' | null; close?: boolean; grace?: number;
}

// ---------- الراتب كما يراه الموظف (team_my_rules) ----------
export const PERIOD_NAME = { daily: 'يومياً', weekly: 'أسبوعياً', monthly: 'شهرياً' };
export interface Pay {
  pay_period: keyof typeof PERIOD_NAME; pay_day: number; salary: number; period_start: string; today: string;
  paid_salary: number; advance: number; bonus: number; deduction: number; left: number;
}
const shiftDay = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function dueIn(p: Pay, start: string) {
  if (p.pay_period === 'daily') return start;
  if (p.pay_period === 'weekly') return shiftDay(start, Math.min(Math.max(p.pay_day, 1), 7) - 1);
  const [y, m] = start.split('-').map(Number);
  return `${start.slice(0, 7)}-${String(Math.min(Math.max(p.pay_day, 1), new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0')}`;
}
/** موعد القبض القادم: موعد هذه الفترة ما دام له مبلغ باقٍ، وإلا موعد الفترة التالية */
export function payDate(p: Pay) {
  if (p.left > 0) return dueIn(p, p.period_start);
  const [y, m] = p.period_start.split('-').map(Number);
  return dueIn(p, p.pay_period === 'daily' ? shiftDay(p.period_start, 1) : p.pay_period === 'weekly' ? shiftDay(p.period_start, 7) : new Date(Date.UTC(y, m, 1, 12)).toISOString().slice(0, 10));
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
