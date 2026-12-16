// =========================================================
// إشعارات الجوال: تصل والتطبيق مغلق (pv_0041). الاشتراك لكل جهاز، والخادم يختار من يصله كل حدث حسب دوره.
// الآيفون يسمح بها فقط بعد تثبيت البرنامج على الشاشة الرئيسية.
// عند تسجيل الخروج يُلغى اشتراك الجهاز، كي لا تصل تنبيهات العمل إلى من يستعمله بعدك.
// =========================================================
import { APP_BASE, BASE, PUSH_PUBLIC_KEY, STAFF_APP, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { errText, sb } from './supabase';

export type PushKind = 'order' | 'call' | 'approval' | 'report' | 'team';
// { uid, kinds }: ما اختاره هذا المستخدم على هذا الجهاز. لكل تطبيق اشتراكه (برايم كاش وتطبيق الموظفين)
const KEY = STAFF_APP ? 'pc-push-staff' : 'pc-push';

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const saved = (): { uid: string; kinds: PushKind[] } | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const save = (v: { uid: string; kinds: PushKind[] } | null) => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* نكمل دون حفظ */ } };
const userId = async () => (await sb.auth.getSession()).data.session?.user.id || '';

/** تسجيل عامل الخدمة الخاص بهذا التطبيق بالضبط (نطاق تطبيق الموظفين أضيق من نطاق برايم كاش، فلا نقبل تسجيل الآخر) */
async function registration() {
  let r = await navigator.serviceWorker.getRegistration(APP_BASE);
  if (!r || new URL(r.scope).pathname !== APP_BASE) r = await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: APP_BASE }).catch(() => undefined);
  if (!r) return null;
  const reg = r;
  if (!reg.active) {
    await new Promise<void>((ok) => {
      const w = reg.installing || reg.waiting;
      if (!w) { ok(); return; }
      w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); });
      setTimeout(ok, 8000);
    });
  }
  return reg.active ? reg : null;
}
const current = async () => (pushSupported() ? (await registration())?.pushManager.getSubscription() ?? null : null);
const keyBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64u = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

async function register(sub: PushSubscription, kinds: PushKind[]) {
  const { error } = await sb.rpc('push_on', { p_app: 'cash',   /* التطبيقان «cash» في القاعدة؛ لكل منهما عنوان اشتراك مختلف */ p_endpoint: sub.endpoint, p_p256dh: b64u(sub.getKey('p256dh')), p_auth: b64u(sub.getKey('auth')), p_kinds: kinds });
  if (error) throw new Error(errText(error));
  save({ uid: await userId(), kinds });
}

/** الأنواع المفعّلة على هذا الجهاز، أو null إن كانت متوقفة */
export async function pushState(): Promise<PushKind[] | null> {
  const sub = await current();
  if (!sub || Notification.permission !== 'granted') return null;
  const { data, error } = await sb.rpc('push_state', { p_endpoint: sub.endpoint });
  if (error) throw new Error(errText(error));
  return data as PushKind[] | null;
}

export async function pushEnable(kinds: PushKind[]) {
  // طلب الإذن أولاً وقبل أي انتظار: المتصفح يقبله من نقرة المستخدم فقط
  const ok = await Notification.requestPermission();
  if (ok !== 'granted') throw new Error(ok === 'denied' ? 'denied' : 'لم يكتمل السماح بالإشعارات. اضغط «تفعيل» واختر «سماح».');
  const reg = await registration();
  if (!reg) throw new Error('لم يجهز البرنامج بعد. أعد تحميل الصفحة ثم حاول مرة أخرى.');
  let sub = await reg.pushManager.getSubscription();
  const opt = { userVisibleOnly: true, applicationServerKey: keyBytes(PUSH_PUBLIC_KEY) };
  try { sub ||= await reg.pushManager.subscribe(opt); } catch { throw new Error('تعذّر الاشتراك في الإشعارات. تأكد من الإنترنت ومن تحديث المتصفح ثم حاول مرة أخرى.'); }
  await register(sub, kinds);
}
export async function pushSetKinds(kinds: PushKind[]) {
  const sub = await current();
  if (!sub) throw new Error('الإشعارات متوقفة على هذا الجهاز.');
  await register(sub, kinds);
}
export async function pushDisable() {
  save(null);
  const sub = await current();
  if (!sub) return;
  await sb.rpc('push_off', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => false);
}
/** عند الخروج: نحاول ثلاث ثوانٍ ثم نخرج على أي حال */
export const pushForget = () => Promise.race([pushDisable().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);

/** عند فتح البرنامج: إن كان المستخدم قد فعّلها وضاع تسجيل الجهاز (جدّده المتصفح مثلاً) نعيده بهدوء */
export async function pushSync() {
  try {
    const s = saved();
    if (!s || !pushSupported() || Notification.permission !== 'granted' || s.uid !== await userId()) return;
    if (await pushState()) return;
    const reg = await registration();
    if (!reg) return;
    await register(await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUSH_PUBLIC_KEY) }), s.kinds);
  } catch { /* نحاول في المرة القادمة */ }
}

export async function pushTest() {
  const sub = await current();
  const { data: { session } } = await sb.auth.getSession();
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/push-send`, {
      method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session?.access_token || ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test', endpoint: sub?.endpoint || '' }),
    });
  } catch { throw new Error('تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.'); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'تعذّر إرسال التجربة.');
}
