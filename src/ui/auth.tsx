// =========================================================
// أساس شاشات الحساب (الدخول، التفعيل، استعادة كلمة المرور، الدخول برمز):
// البطاقة في وسط الصفحة مع زر الوضع، وخطوة الأمان المشتركة بينها.
// =========================================================
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Moon, ShieldCheck, Sun } from 'lucide-react';
import { createCaptcha, type Captcha, type CaptchaPhase } from '../lib/captcha';
import { Credit, Logo } from './brand';
import { useTheme } from './theme';

export function AuthPage({ title, lead, children, logo }: { title?: string; lead?: ReactNode; children: ReactNode; logo?: ReactNode }) {
  const { theme, toggle } = useTheme();
  return (
    <div className="login">
      <button className="icon-btn login-theme" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <div className="login-card card">
        {logo || <Logo size="lg" />}
        {title && <h1 className="login-title">{title}</h1>}
        {lead && <p className="login-lead">{lead}</p>}
        {children}
      </div>
      <Credit />
    </div>
  );
}

/** خطوة الأمان: ضع box داخل النموذج، واستدعِ prime عند أول لمسة، وtoken قبل الإرسال */
export function useCaptcha() {
  const [phase, setPhase] = useState<CaptchaPhase>('hidden');
  const el = useRef<HTMLDivElement>(null);
  const cap = useRef<Captcha | null>(null);
  useEffect(() => {
    if (!el.current) return;
    cap.current = createCaptcha(el.current, setPhase);
    return () => cap.current?.destroy();
  }, []);
  const prime = useCallback(() => cap.current?.prime(), []);
  const token = useCallback(() => cap.current?.token() ?? Promise.resolve(undefined), []);
  const reset = useCallback(() => cap.current?.reset(), []);
  const box = (
    <div className={`captcha${phase !== 'hidden' ? ' is-open' : ''}`} aria-live="polite">
      {phase !== 'hidden' && (
        <p className="captcha-note"><ShieldCheck size={18} />
          <span><b>{phase === 'done' ? 'تم التأكيد' : 'خطوة أمان سريعة'}</b>
            {phase === 'done' ? 'شكراً لك، نكمل الآن.' : 'اضغط على المربع أدناه لنتأكد أنك أنت من يرسل الطلب.'}</span>
        </p>
      )}
      <div ref={el} className="captcha-box" />
    </div>
  );
  return { box, prime, token, reset };
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** الأرقام فقط، ويقبل الأرقام العربية */
export const digitsOf = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
