// =========================================================
// تطبيق أندرويد «برايم كاش» (APK): إشعارات فورية عبر خدمة Google (FCM).
// التطبيق غلاف أصلي يفتح البرنامج المنشور نفسه؛ هنا فقط ما يخص الجوال: رمز الجهاز، الإذن، قناة التنبيهات، ونقرة الإشعار.
// في المتصفح لا يعمل شيء من هذا (isNative = false) وتبقى إشعارات المتصفح كما هي.
// =========================================================
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { errText, sb } from './supabase';

const FCM_KEY = 'pc-fcm';
export const isNative = () => Capacitor.isNativePlatform();
export const isAndroid = () => /Android/i.test(navigator.userAgent);
/** رابط التنزيل الثابت لآخر نسخة من التطبيق */
export const APK_URL = 'https://github.com/jadkraeem/primecash/releases/latest/download/primecash.apk';

let tokenWait: Promise<string> | null = null;
/** رمز هذا الجهاز من Google (يُطلب مرة ويُحفظ) */
export function nativeToken(): Promise<string> {
  tokenWait ||= new Promise<string>((ok, no) => {
    const subs: Promise<{ remove: () => Promise<void> }>[] = [];
    const done = (fn: () => void) => { clearTimeout(timer); subs.forEach((s) => s.then((h) => h.remove())); fn(); };
    const fail = () => done(() => { tokenWait = null; no(new Error('تعذّر الاتصال بخدمة الإشعارات. تأكد من الإنترنت ومن تحديث «خدمات Google Play» ثم حاول مجدداً.')); });
    const timer = setTimeout(fail, 20000);
    subs.push(PushNotifications.addListener('registration', (r) => done(() => {
      try { localStorage.setItem(FCM_KEY, r.value); } catch { /* نكمل */ }
      ok(r.value);
    })));
    subs.push(PushNotifications.addListener('registrationError', fail));
    PushNotifications.register().catch(fail);
  });
  return tokenWait;
}
export const savedToken = () => { try { return localStorage.getItem(FCM_KEY) || ''; } catch { return ''; } };
export const nativeGranted = async () => (await PushNotifications.checkPermissions()).receive === 'granted';

/** تسجيل الجهاز على الخادم بالأنواع المختارة. ask = نطلب الإذن (من نقرة المستخدم) */
export async function nativeRegister(kinds: string[], ask: boolean) {
  if (ask) {
    const p = await PushNotifications.requestPermissions();
    if (p.receive !== 'granted') throw new Error('الإشعارات محظورة لهذا التطبيق. افتح إعدادات الجوال ← التطبيقات ← برايم كاش ← الإشعارات، واسمح بها.');
    // قناة عالية الأهمية: صوت واهتزاز وظهور فوق الشاشة
    await PushNotifications.createChannel({ id: 'alerts', name: 'التنبيهات', description: 'الطلبات والنداءات والموافقات والتقارير', importance: 5, visibility: 1, vibration: true, lights: true }).catch(() => undefined);
  }
  const token = await nativeToken();
  const { error } = await sb.rpc('push_on_native', { p_token: token, p_kinds: kinds });
  if (error) throw new Error(errText(error));
}

/** نقرة على إشعار (والتطبيق مغلق أو في الخلفية)، أو إشعار وصل والتطبيق مفتوح أمامك */
export function nativePushListen(onOpen: (path: string, cafe: string) => void, onShow: (title: string, body: string) => void) {
  if (!isNative()) return () => undefined;
  const a = PushNotifications.addListener('pushNotificationActionPerformed', (e) => onOpen(String(e.notification.data?.path || ''), String(e.notification.data?.cafe || '')));
  const b = PushNotifications.addListener('pushNotificationReceived', (n) => onShow(String(n.title || n.data?.title || ''), String(n.body || n.data?.body || '')));
  return () => { a.then((h) => h.remove()); b.then((h) => h.remove()); };
}
