// =========================================================
// برايم كاش — الإعدادات العامة
// تنبيه: هذا الملف علني. لا يوضع فيه أي مفتاح سري أبداً.
// المفتاح هنا «publishable» (عام)، والحماية الحقيقية من سياسات RLS في القاعدة.
// برايم كاش منتج من شركة PrimeView: نفس القاعدة ونفس الحسابات ونفس الاشتراكات.
// =========================================================
export const SUPABASE_URL = 'https://wsgpvqwapdpmpqsdjbks.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_NRLTHP1jIdH_DYL7-jtOCw_XXe8s4Tf';

// مفتاح الموقع لأداة Cloudflare Turnstile (عام). المفتاح السري في لوحة Supabase فقط.
// VITE_TURNSTILE_SITEKEY للتجربة على الجهاز فقط (مفتاح Cloudflare التجريبي)، والنسخة المنشورة تستعمل المفتاح الحقيقي.
// مؤجّلة إلى نهاية المشروع بطلب المالك (2026-12-11). لإعادتها: ضع '0x4AAAAAAGp_uMWXvumnvIGe' بدل ''.
export const TURNSTILE_SITEKEY: string = import.meta.env.VITE_TURNSTILE_SITEKEY ?? '';

// الشركة الأم: موقعها، وتطبيقها (التفعيل، استعادة كلمة المرور، والأدوات التي لم تُنقل بعد)
export const PRIMEVIEW_SITE = 'https://jadkraeem.github.io/primeview/';
export const PRIMEVIEW_APP = 'https://jadkraeem.github.io/primeview/app/';

// مفتاح الجلسة نفسه الذي يستعمله تطبيق PrimeView: الدخول مرة واحدة يكفي للتطبيقين (نفس النطاق)
export const AUTH_STORAGE_KEY = 'pv-app-auth';
// الفرع النشط، مشترك مع تطبيق PrimeView
export const ACTIVE_CAFE_KEY = 'pv-cafe';
export const THEME_KEY = 'pv-theme';

export const TZ = 'Asia/Damascus';
