// =========================================================
// شاشة الدخول: البريد وكلمة المرور + خطوة الأمان.
// التفعيل برمز واستعادة كلمة المرور في تطبيق PrimeView (الحساب واحد للتطبيقين).
// =========================================================
import { Link } from 'react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ShieldCheck, Sun, Moon } from 'lucide-react';
import { sb } from '../lib/supabase';
import { PRIMEVIEW_APP } from '../lib/config';
import { createCaptcha, CAPTCHA_FAIL, isCaptchaError, type Captcha, type CaptchaPhase } from '../lib/captcha';
import { PROFILES, type BusinessKind } from '../business/profiles';
import { useProductSettings } from '../lib/settings';
import { Credit, Logo } from '../ui/brand';
import { useTheme } from '../ui/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<CaptchaPhase>('hidden');
  const box = useRef<HTMLDivElement>(null);
  const cap = useRef<Captcha | null>(null);
  const { theme, toggle } = useTheme();
  const settings = useProductSettings();

  useEffect(() => {
    if (!box.current) return;
    cap.current = createCaptcha(box.current, setPhase);
    return () => cap.current?.destroy();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const captchaToken = await cap.current?.token();
      if (captchaToken === null) { setError(CAPTCHA_FAIL); return; }
      const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
      cap.current?.reset();
      if (err) {
        setError(isCaptchaError(err) ? CAPTCHA_FAIL
          : /invalid/i.test(err.message) ? 'البريد أو كلمة المرور غير صحيحة.'
          : /fetch|network/i.test(err.message) ? 'تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.'
          : 'تعذّر الدخول، حاول مرة أخرى.');
      }
    } finally { setBusy(false); }
  }

  // الأنواع المتاحة للبيع كما اختارها مدير PrimeView في صفحة الإعدادات
  const kinds = settings ? (Object.keys(PROFILES) as BusinessKind[]).filter((k) => settings.kinds[k]).map((k) => PROFILES[k].label).join(' · ') : '';

  return (
    <div className="login">
      <button className="icon-btn login-theme" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <div className="login-card card">
        <Logo size="lg" />
        <p className="login-lead">{settings ? <>{settings.tagline}{kinds && <><br /><span className="login-kinds">{kinds}</span></>}</> : '\u00a0'}</p>
        <form className="form" onSubmit={submit} onFocus={() => cap.current?.prime()} noValidate>
          <label className="field">
            <span>البريد الإلكتروني</span>
            <input className="input" type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>كلمة المرور</span>
            <input className="input" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className={`captcha${phase !== 'hidden' ? ' is-open' : ''}`} aria-live="polite">
            {phase !== 'hidden' && (
              <p className="captcha-note"><ShieldCheck size={18} />
                <span><b>{phase === 'done' ? 'تم التأكيد' : 'خطوة أمان سريعة'}</b>
                  {phase === 'done' ? 'شكراً لك، نكمل الدخول الآن.' : 'اضغط على المربع أدناه لنتأكد أن الدخول منك أنت.'}</span>
              </p>
            )}
            <div ref={box} className="captcha-box" />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy || !email || !password}>
            {busy ? 'جارٍ الدخول…' : 'دخول'}
          </button>
        </form>
        <div className="login-links">
          <a href={`${PRIMEVIEW_APP}?forgot`}>نسيت كلمة المرور؟</a>
          <a href={PRIMEVIEW_APP}>لديّ رمز تفعيل</a>
        </div>
        <Link className="btn btn-ghost btn-block login-new" to="/signup">ليس لديك حساب؟ اطلب برايم كاش لنشاطك</Link>
        <p className="legal-line">بالدخول، أنت توافق على <a href="https://jadkraeem.github.io/primeview/terms.html" target="_blank" rel="noopener">الشروط</a> و<a href="https://jadkraeem.github.io/primeview/privacy.html" target="_blank" rel="noopener">سياسة الخصوصية</a>.</p>
      </div>
      <Credit />
    </div>
  );
}
