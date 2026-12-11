// =========================================================
// استعادة كلمة المرور: /forgot يرسل الرابط إلى البريد، و/reset يستقبله ويحفظ الكلمة الجديدة.
// الرابط يحمل رمز الجلسة المؤقتة بعد # (type=recovery)، ونمسحه من شريط العنوان فوراً.
// حساب عليه التحقق بخطوتين (مدير PrimeView) يكتب رمز التحقق أولاً، لأن الخادم يشترطه.
// =========================================================
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { sb } from '../lib/supabase';
import { RESET_REDIRECT } from '../lib/config';
import { CAPTCHA_FAIL, isCaptchaError } from '../lib/captcha';
import { useSession } from '../session/session';
import { AuthPage, digitsOf, EMAIL_RE, useCaptcha } from '../ui/auth';
import { useToast } from '../ui/toast';

export function Forgot() {
  const cap = useCaptcha();
  const expired = (useLocation().state as { expired?: boolean } | null)?.expired;
  const [email, setEmail] = useState('');
  const [err, setErr] = useState(expired ? 'انتهت صلاحية رابط الاستعادة أو استُخدم من قبل. اطلب رابطاً جديداً.' : '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    setErr('');
    if (!EMAIL_RE.test(to)) { setErr('اكتب بريداً إلكترونياً صحيحاً.'); return; }
    setBusy(true);
    try {
      const captchaToken = await cap.token();
      if (captchaToken === null) { setErr(CAPTCHA_FAIL); cap.reset(); return; }
      const { error } = await sb.auth.resetPasswordForEmail(to, { redirectTo: RESET_REDIRECT, captchaToken });
      cap.reset();
      if (!error) { setSent(true); return; }
      setErr(isCaptchaError(error) ? CAPTCHA_FAIL
        : /rate|seconds|limit/i.test(error.message) ? 'طلبت رابطاً قبل قليل. انتظر دقيقة ثم حاول مرة أخرى.'
        : 'تعذّر الإرسال حالياً. تأكد من الإنترنت وحاول بعد قليل.');
    } finally { setBusy(false); }
  }

  return (
    <AuthPage title="استعادة كلمة المرور" lead={sent ? undefined : 'اكتب بريدك الإلكتروني، ونرسل إليك رابطاً لاختيار كلمة مرور جديدة.'}>
      {/* الرسالة نفسها سواء كان البريد مسجلاً أم لا، كي لا تكشف الصفحة الحسابات الموجودة */}
      {sent ? (
        <p className="banner is-info" role="status">إذا كان هذا البريد مسجلاً لدينا، فستصلك خلال دقائق رسالة فيها رابط الاستعادة. افتحه من أي جهاز، وتحقق من مجلد الرسائل غير المرغوب فيها أيضاً.</p>
      ) : (
        <form className="form" onSubmit={submit} onFocus={cap.prime} noValidate>
          <label className="field"><span>البريد الإلكتروني</span>
            <input className="input" type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {cap.box}
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط الاستعادة'}</button>
        </form>
      )}
      <div className="login-links"><Link to="/">العودة إلى الدخول</Link></div>
    </AuthPage>
  );
}

/** رمز الاستعادة كما وصل في الرابط. يُقرأ مرة واحدة عند تحميل الملف ثم يُمسح من العنوان */
const recovery = (() => {
  if (typeof location === 'undefined' || !/\/reset\/?$/.test(location.pathname)) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  if (!location.hash) return null;
  history.replaceState(history.state, '', location.pathname);
  const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
  return h.get('type') === 'recovery' && access_token && refresh_token ? { access_token, refresh_token } : null;
})();
let opened: Promise<boolean> | null = null;   // الرمز يُستعمل مرة واحدة
const openSession = () => (opened ||= recovery ? sb.auth.setSession(recovery).then(({ error }) => !error, () => false) : Promise.resolve(false));

export function Reset() {
  const nav = useNavigate();
  const toast = useToast();
  const { reload } = useSession();
  const [step, setStep] = useState<'wait' | 'code' | 'password'>('wait');
  const factor = useRef('');
  const [code, setCode] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = await openSession();
      if (!alive) return;
      if (!ok) { nav('/forgot', { replace: true, state: { expired: true } }); return; }
      const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data } = await sb.auth.mfa.listFactors();
        factor.current = data?.totp.find((x) => x.status === 'verified')?.id || '';
        if (alive) setStep(factor.current ? 'code' : 'password');
      } else if (alive) setStep('password');
    })();
    return () => { alive = false; };
  }, [nav]);

  async function verify(e: FormEvent) {
    e.preventDefault();
    const c = digitsOf(code);
    if (c.length !== 6) { setErr('الرمز 6 أرقام.'); return; }
    setBusy(true); setErr('');
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.current, code: c });
    setBusy(false);
    if (error) { setErr('الرمز غير صحيح أو انتهت صلاحيته. اكتب الرمز الجديد من التطبيق.'); return; }
    setStep('password');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (p1.length < 8) { setErr('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.'); return; }
    if (p1 !== p2) { setErr('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) {
      setErr(/different|same/i.test(error.message) ? 'اختر كلمة مرور مختلفة عن القديمة.'
        : /session|expired|jwt/i.test(error.message) ? 'انتهت صلاحية الرابط. اطلب رابطاً جديداً من «نسيت كلمة المرور؟».'
        : /weak|pwned|characters/i.test(error.message) ? 'كلمة المرور ضعيفة أو شائعة. اختر كلمة أقوى.'
        : 'تعذّر الحفظ. تأكد من الإنترنت وحاول مرة أخرى.');
      return;
    }
    toast('حُفظت كلمة المرور الجديدة ✓');
    await reload();
    nav('/', { replace: true });
  }

  if (step === 'wait') return <AuthPage title="كلمة مرور جديدة"><span className="spinner login-spin" role="status" aria-label="جارٍ التحقق من الرابط" /></AuthPage>;
  if (step === 'code') {
    return (
      <AuthPage title="رمز التحقق" lead="حسابك محمي بخطوتين. اكتب الرمز المكوّن من 6 أرقام من تطبيق رموز التحقق.">
        <form className="form" onSubmit={verify} noValidate>
          <label className="field"><span>الرمز</span><input className="input code-input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></label>
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>تحقق</button>
        </form>
      </AuthPage>
    );
  }
  return (
    <AuthPage title="كلمة مرور جديدة" lead="اختر كلمة مرور لا تستعملها في موقع آخر.">
      <form className="form" onSubmit={save} noValidate>
        <label className="field"><span>كلمة المرور الجديدة</span><input className="input" type="password" dir="ltr" autoComplete="new-password" maxLength={72} value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label className="field"><span>أعد كتابتها</span><input className="input" type="password" dir="ltr" autoComplete="new-password" maxLength={72} value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور'}</button>
      </form>
    </AuthPage>
  );
}
