// =========================================================
// تطبيق أندرويد «برايم كاش» (APK): إشعارات فورية دون Google (pv_0094).
// خدمة أصلية في التطبيق (LivePush) تبقى متصلة بقناة سرية خاصة بهذا الجهاز على خادمنا، وتعرض التنبيهات،
// وتسحب ما فاتها عند عودة الإنترنت. الجهاز يُعرَّف بسرّ عشوائي يُولَّد هنا ويُحفظ (endpoint = 'rt:' || السر).
// السرّ مشترك مع شاشات العمال (برايم تيم) لأنهما في التطبيق نفسه: جهاز واحد = قناة واحدة.
// في المتصفح لا يعمل شيء من هذا (isNative = false) وتبقى إشعارات المتصفح كما هي.
// =========================================================
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { errText, sb } from './supabase';

interface LivePushPlugin {
  status(): Promise<{ granted: boolean; running: boolean; exempt: boolean }>;
  requestPermission(): Promise<{ granted: boolean }>;
  start(o: { url: string; key: string; secret: string }): Promise<void>;
  stop(): Promise<void>;
  batteryExempt(): Promise<{ exempt: boolean }>;
  addListener(e: 'tap', f: (d: { path?: string; cafe?: string }) => void): Promise<PluginListenerHandle>;
}
const LivePush = registerPlugin<LivePushPlugin>('LivePush');

const LIVE_KEY = 'pv-live';
export const isNative = () => Capacitor.isNativePlatform();
export const isAndroid = () => /Android/i.test(navigator.userAgent);
/** رابط التنزيل الثابت لآخر نسخة من التطبيق */
export const APK_URL = 'https://github.com/jadkraeem/primecash/releases/latest/download/primecash.apk';

/** سرّ قناة هذا الجهاز (يُولَّد مرة) */
function secret(): string {
  try {
    let s = localStorage.getItem(LIVE_KEY);
    if (!s || !/^[A-Za-z0-9_-]{40,64}$/.test(s)) {
      const b = crypto.getRandomValues(new Uint8Array(32));
      s = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      localStorage.setItem(LIVE_KEY, s);
    }
    return s;
  } catch { return ''; }
}
/** عنوان الجهاز في القاعدة، أو '' إن لم يُفعَّل بعد */
export const nativeEndpoint = () => { try { const s = localStorage.getItem(LIVE_KEY); return s ? 'rt:' + s : ''; } catch { return ''; } };
export const nativeGranted = async () => (await LivePush.status()).granted;

/** تسجيل الجهاز بالأنواع المختارة وتشغيل الاتصال الدائم. ask = من نقرة المستخدم (نطلب الإذن واستثناء البطارية) */
export async function nativeRegister(kinds: string[], ask: boolean) {
  if (ask) {
    const p = await LivePush.requestPermission();
    if (!p.granted) throw new Error('الإشعارات محظورة لهذا التطبيق. افتح إعدادات الجوال ← التطبيقات ← برايم كاش ← الإشعارات، واسمح بها.');
  }
  const s = secret();
  if (!s) throw new Error('تعذّر تجهيز الإشعارات على هذا الجهاز.');
  const { error } = await sb.rpc('push_on_live', { p_secret: s, p_kinds: kinds });
  if (error) throw new Error(errText(error));
  await LivePush.start({ url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY, secret: s });
  if (ask) await LivePush.batteryExempt().catch(() => undefined);   // نافذة النظام: «السماح بالعمل في الخلفية»
}
/** إيقاف الاتصال الدائم على هذا الجهاز */
export const nativeStop = () => LivePush.stop().catch(() => undefined);

/** نقرة على تنبيه: الشاشة المطلوبة وفرعها */
export function nativePushListen(onOpen: (path: string, cafe: string) => void) {
  if (!isNative()) return () => undefined;
  const h = LivePush.addListener('tap', (d) => onOpen(String(d.path || ''), String(d.cafe || '')));
  return () => { h.then((x) => x.remove()); };
}
