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

// الشركة الأم PrimeView: موقعها، ولوحة إدارتها (فيها قسم برايم كاش)
export const PRIMEVIEW_SITE = 'https://jadkraeem.github.io/primeview/';
// رقم واتساب برايم فيو للطلبات الخاصة (أرقام فقط، مع رمز الدولة)
export const SUPPORT_WHATSAPP = '352681555332';
export const PRIMEVIEW_ADMIN = `${PRIMEVIEW_SITE}admin/`;

// برايم كاش نفسه: للروابط التي تُرسل إلى الموظفين (التفعيل، الدخول برمز)
export const APP_URL = 'https://jadkraeem.github.io/primecash/';
// رابط تطبيق الموظفين (يُرسل للكرسون وعامل المطبخ). صفحته الرئيسية حقيقية، فيُثبَّت التطبيق الصحيح
// «برايم تيم»: تطبيق العمال المستقل على رابطه الخاص (نفس الكود مبنياً بـ VITE_TEAM=1، مستودع primeteam)
export const STAFF_URL = 'https://jadkraeem.github.io/primeteam/';
// رابط استعادة كلمة المرور في البريد. هذا العنوان مسموح به في Supabase (Authentication ← URL Configuration)،
// وهو يحوّل فوراً إلى ‎/primecash/reset مع الرمز. لاستعمال الرابط المباشر: أضفه هناك أولاً ثم غيّره هنا.
export const RESET_REDIRECT = `${PRIMEVIEW_SITE}app/`;

// تطبيق الموظفين (عمّال الصالة والمطبخ) تطبيق مستقل على ‎/primecash/staff/: نفس الكود، لكن بجلسة وإشعارات
// وأيقونة خاصة به. فيمكن على جوال واحد أن يبقى الكاشير مسجّلاً في برايم كاش، والكرسون في تطبيق الموظفين، معاً.
export const BASE = import.meta.env.BASE_URL;   // ‎/primecash/
export const TEAM_BUILD = import.meta.env.VITE_TEAM === '1';   // نسخة «برايم تيم» المستقلة (‎/primeteam/)
/** الرابط القديم ‎/primecash/staff/ يحوّل إلى برايم تيم */
export const OLD_STAFF = !TEAM_BUILD && typeof location !== 'undefined' && location.pathname.startsWith(`${BASE}staff`);
export const STAFF_APP = TEAM_BUILD || OLD_STAFF;
export const APP_BASE = TEAM_BUILD ? BASE : OLD_STAFF ? `${BASE}staff/` : BASE;
// مفتاح الجلسة (كان مشتركاً مع تطبيق PrimeView القديم، ونبقيه كي لا يخرج أحد من حسابه)
export const AUTH_STORAGE_KEY = STAFF_APP ? 'pv-staff-auth' : 'pv-app-auth';
// الفرع النشط
export const ACTIVE_CAFE_KEY = STAFF_APP ? 'pv-staff-cafe' : 'pv-cafe';
export const THEME_KEY = 'pv-theme';
// رابط النشاط الذي دخل منه عامل المطبخ أو الصالة برمز على هذا الجهاز
export const PIN_SLUG_KEY = 'pv-pin';

// المساعد الذكي (Cloudflare Worker، مجلد worker/)
export const ASSISTANT_URL = 'https://primeview-assistant.dailydosecafe.workers.dev';
// خدمة عملاء برايم فيو (Cloudflare Worker + Claude، مجلد worker-support/)
export const SUPPORT_URL = 'https://primeview-support.dailydosecafe.workers.dev';

// المفتاح العام لإشعارات الجوال (الخاص في قاعدة البيانات، لا يقرؤه إلا الخادم)
export const PUSH_PUBLIC_KEY = 'BJkgyGnat5kLS6Y7TSGOqDEG2c7FNNylm2vHOeM8ycZV6KBmJPyN6pC38DBE06T-ifA_4O8R-kiBnPXySAfcXaM';

export const TZ = 'Asia/Damascus';
