// =========================================================
// شاشة الدخول: البريد وكلمة المرور + خطوة الأمان.
// والتفعيل برمز، واستعادة كلمة المرور، ودخول عمّال المطبخ والصالة برمز (إن دخلوا من هذا الجهاز سابقاً).
// =========================================================
import { Link } from 'react-router';
import { useState, type FormEvent } from 'react';
import { Download, KeyRound } from 'lucide-react';
import { sb } from '../lib/supabase';
import { CAPTCHA_FAIL, isCaptchaError } from '../lib/captcha';
import { PROFILES, type BusinessKind } from '../business/profiles';
import { PRIMEVIEW_SITE, STAFF_APP, STAFF_URL } from '../lib/config';
import { daysText, useProductSettings } from '../lib/settings';
import { AuthPage, useCaptcha } from '../ui/auth';
import { savedSlug } from '../lib/pin';
import { APK_URL, isAndroid, isNative } from '../lib/native';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => { try { if (sessionStorage.getItem('pc-deny')) { sessionStorage.removeItem('pc-deny'); return 'البريد أو كلمة المرور غير صحيحة.'; } } catch { /* تجاهل */ } return ''; });
  const cap = useCaptcha();
  const settings = useProductSettings();

  const pin = savedSlug();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const captchaToken = await cap.token();
      if (captchaToken === null) { setError(CAPTCHA_FAIL); return; }
      const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
      cap.reset();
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
    <AuthPage lead={settings ? <>{settings.tagline}{kinds && <><br /><span className="login-kinds">{kinds}</span></>}</> : '\u00a0'}>
      <form className="form" onSubmit={submit} onFocus={cap.prime} noValidate>
        <label className="field">
          <span>البريد الإلكتروني</span>
          <input className="input" type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>كلمة المرور</span>
          <input className="input" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {cap.box}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !email || !password}>
          {busy ? 'جارٍ الدخول…' : 'دخول'}
        </button>
      </form>
      <div className="login-links">
        <Link to="/forgot">نسيت كلمة المرور؟</Link>
        <Link to="/activate">لديّ رمز تفعيل</Link>
      </div>
      {/* عمّال الصالة والمطبخ لهم تطبيق مستقل (جلسة وإشعارات خاصة به) */}
      {STAFF_APP
        ? <Link className="btn btn-block" to="/"><KeyRound size={16} /> الدخول برمز الموظف</Link>
        : <a className="btn btn-block" href={`${STAFF_URL}${pin ? `?c=${encodeURIComponent(pin)}` : ''}`}><KeyRound size={16} /> {isNative() ? 'دخول العمال: الدوام والنداءات' : 'دخول الموظفين برمز (تطبيق الموظفين)'}</a>}
      {/* من متصفح أندرويد: تطبيق برايم كاش الشامل بإشعارات فورية */}
      {!STAFF_APP && isAndroid() && !isNative() && <a className="btn btn-ghost btn-block" href={APK_URL} rel="noopener"><Download size={16} /> تنزيل تطبيق برايم كاش لأندرويد</a>}
      {!STAFF_APP && settings?.trial.on && <Link className="btn btn-block" to="/trial">جرّب مجاناً {daysText(settings.trial.days)}</Link>}
      {!STAFF_APP && <Link className="btn btn-ghost btn-block login-new" to="/signup">ليس لديك حساب؟ اطلب برايم كاش لنشاطك</Link>}
      <p className="legal-line">بالدخول، أنت توافق على <a href={`${PRIMEVIEW_SITE}terms.html`} target="_blank" rel="noopener">الشروط</a> و<a href={`${PRIMEVIEW_SITE}privacy.html`} target="_blank" rel="noopener">سياسة الخصوصية</a>.</p>
    </AuthPage>
  );
}
