// =========================================================
// خطوة الأمان في الدخول (Cloudflare Turnstile): تمنع المحاولات الآلية.
// المربع غير مرئي عادةً، ولا يطلب نقرة إلا عند الاشتباه.
// الرمز يُرسل مع طلب الدخول، والتحقق الحقيقي على خادم Supabase بالمفتاح السري.
// =========================================================
import { TURNSTILE_SITEKEY } from './config';

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: TurnstileApi } }

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC; s.async = true;
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
      s.onerror = () => { loading = null; reject(new Error('turnstile')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export type CaptchaPhase = 'hidden' | 'ask' | 'done';

export interface Captcha {
  enabled: boolean;
  prime(): void;
  token(ms?: number): Promise<string | null | undefined>;
  reset(): void;
  destroy(): void;
}

/** box: عنصر يُرسم فيه مربع Cloudflare. onPhase: لإظهار البطاقة عند طلب نقرة فقط */
export function createCaptcha(box: HTMLElement, onPhase: (p: CaptchaPhase) => void): Captcha {
  if (!TURNSTILE_SITEKEY) return { enabled: false, prime() {}, token: async () => undefined, reset() {}, destroy() {} };
  let id: string | null = null;
  let tok: string | null = null;
  let waiters: Array<(v: string | null) => void> = [];
  let closeTimer = 0;
  const flush = (v: string | null) => { const w = waiters; waiters = []; w.forEach((f) => f(v)); };
  const done = () => { onPhase('done'); clearTimeout(closeTimer); closeTimer = window.setTimeout(() => onPhase('hidden'), 1600); };

  async function prime() {
    if (id !== null) return;
    const ts = await loadScript();
    if (id !== null) return;
    id = ts.render(box, {
      sitekey: TURNSTILE_SITEKEY,
      language: 'ar',
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      appearance: 'interaction-only',
      size: box.clientWidth >= 300 ? 'flexible' : 'compact',
      'refresh-expired': 'auto',
      'before-interactive-callback': () => { clearTimeout(closeTimer); onPhase('ask'); },
      'after-interactive-callback': done,
      callback: (t: string) => { tok = t; flush(t); },
      'expired-callback': () => { tok = null; },
      'error-callback': () => { tok = null; flush(null); return true; },
    });
  }

  async function token(ms = 90000) {
    try { await prime(); } catch { return null; }
    if (tok) return tok;
    return new Promise<string | null>((resolve) => {
      const t = window.setTimeout(() => { waiters = waiters.filter((f) => f !== fin); resolve(null); }, ms);
      const fin = (v: string | null) => { clearTimeout(t); resolve(v); };
      waiters.push(fin);
    });
  }

  return {
    enabled: true,
    prime: () => { prime().catch(() => { /* يظهر الخطأ عند طلب الرمز */ }); },
    token,
    // الرمز يُستعمل مرة واحدة: بعد كل محاولة نطلب رمزاً جديداً
    reset: () => { tok = null; if (id !== null) window.turnstile?.reset(id); },
    destroy: () => { clearTimeout(closeTimer); if (id !== null) window.turnstile?.remove(id); id = null; },
  };
}

export const CAPTCHA_FAIL = 'لم تكتمل خطوة الأمان. تأكّد من اتصالك بالإنترنت، ثم أعد تحميل الصفحة وحاول مجدداً.';
export const isCaptchaError = (e: { message?: string } | null) => !!e && /captcha/i.test(e.message || '');
