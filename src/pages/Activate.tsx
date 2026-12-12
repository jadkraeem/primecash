// =========================================================
// التفعيل برمز (/activate): اشتراك نشاط جديد، أو حساب موظف دعاه صاحب العمل (?staff=1).
// زائر جديد: الرمز + البريد وكلمة المرور (الدالة الطرفية claim-activation تنشئ الحساب وتربطه).
// مستخدم داخل بحسابه: الرمز يكفي (claim_activation أو staff_claim).
// الرمز مشفّر في القاعدة ويُستعمل مرة واحدة.
// =========================================================
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errText, sb } from '../lib/supabase';
import { PRIMEVIEW_SITE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { CAPTCHA_FAIL } from '../lib/captcha';
import { useSession } from '../session/session';
import { AuthPage, EMAIL_RE, useCaptcha } from '../ui/auth';
import { Seg } from '../ui/kit';
import { Spinner } from '../ui/states';
import { useToast } from '../ui/toast';

type Kind = 'owner' | 'staff';
/** تنسيق أثناء الكتابة: A1B2-C3D4-E5F6 */
const pretty = (v: string) => v.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 12).match(/.{1,4}/g)?.join('-') || '';

/** ننتظر معرفة الجلسة أول مرة فقط: أثناء إنشاء الحساب تصل جلسة جديدة ويجب أن يبقى النموذج كما هو */
export default function Activate() {
  const { status } = useSession();
  const [ready, setReady] = useState(false);
  useEffect(() => { if (status !== 'loading') setReady(true); }, [status]);
  return ready ? <ActivateForm /> : <div className="boot"><Spinner /></div>;
}

function ActivateForm() {
  const { session, reload, signOut } = useSession();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const cap = useCaptcha();
  const [kind, setKind] = useState<Kind>(params.has('staff') ? 'staff' : 'owner');
  const [f, setF] = useState({ code: '', name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const staff = kind === 'staff', inside = !!session;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fail = (m: string, name: string) => { setErr(m); (form.current?.elements.namedItem(name) as HTMLElement | null)?.focus(); };
    const code = f.code, email = f.email.trim().toLowerCase(), name = f.name.trim();
    setErr('');
    if (code.replace(/-/g, '').length !== 12) return fail('الرمز مكوّن من 12 حرفاً ورقماً، مثل: A1B2-C3D4-E5F6', 'code');
    if (!staff && name.length < 2) return fail('اكتب اسم نشاطك.', 'name');
    if (!inside && !EMAIL_RE.test(email)) return fail('اكتب بريداً إلكترونياً صحيحاً.', 'email');
    if (!inside && f.password.length < 8) return fail('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.', 'password');
    setBusy(true);
    try {
      if (inside) {
        const { error } = staff ? await sb.rpc('staff_claim', { p_code: code }) : await sb.rpc('claim_activation', { p_code: code, p_cafe_name: name });
        if (error) { setErr(errText(error)); return; }
      } else {
        // التحقق أولاً، كي لا يُنشأ حساب ثم يتعذّر الدخول إليه
        const captchaToken = await cap.token();
        if (captchaToken === null) { setErr(CAPTCHA_FAIL); cap.reset(); return; }
        const res = await fetch(`${SUPABASE_URL}/functions/v1/claim-activation`, {
          method: 'POST',
          headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify(staff ? { kind: 'staff', code, email, password: f.password } : { code, cafe_name: name, email, password: f.password }),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) { setErr(out.error || 'تعذّر التفعيل. حاول بعد قليل.'); return; }
        const { error } = await sb.auth.signInWithPassword({ email, password: f.password, options: { captchaToken } });
        cap.reset();
        if (error) { toast('فُعّل حسابك. سجّل الدخول بالبريد الإلكتروني وكلمة المرور.'); nav('/', { replace: true }); return; }
      }
      toast(staff ? 'تم تفعيل حسابك ✓ أهلاً بك في الفريق' : 'تم تفعيل اشتراكك ✓ أهلاً بك');
      await reload();
      nav('/', { replace: true });
    } catch {
      setErr('تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.');
    } finally { setBusy(false); }
  }

  return (
    <AuthPage title={staff ? 'حساب موظف' : 'تفعيل اشتراكك'}
      lead={staff
        ? (inside ? 'أدخل الرمز الذي أعطاك إياه صاحب العمل.' : 'أدخل الرمز الذي أعطاك إياه صاحب العمل، وأنشئ حسابك ببريدك الإلكتروني.')
        : (inside ? 'أدخل رمز التفعيل الذي وصلك منا، واسم نشاطك.' : 'أدخل الرمز الذي وصلك منا عبر واتساب، وأنشئ حسابك.')}>
      <Seg label="نوع الرمز" value={kind} onChange={(k) => { setKind(k); setErr(''); }} options={[['owner', 'صاحب النشاط'], ['staff', 'موظف']]} />
      <form ref={form} className="form" onSubmit={submit} onFocus={cap.prime} noValidate>
        <label className="field"><span>{staff ? 'رمز الموظف' : 'رمز التفعيل'}</span>
          <input className="input code-input" name="code" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="A1B2-C3D4-E5F6" value={f.code} onChange={(e) => setF({ ...f, code: pretty(e.target.value) })} /></label>
        {!staff && <label className="field"><span>اسم النشاط</span>
          <input className="input" name="name" maxLength={80} autoComplete="organization" placeholder="مثلاً: اسم نشاطك" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
        {!inside && <>
          <label className="field"><span>البريد الإلكتروني</span>
            <input className="input" name="email" type="email" dir="ltr" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="field"><span>كلمة المرور (8 أحرف على الأقل)</span>
            <input className="input" name="password" type="password" dir="ltr" autoComplete="new-password" maxLength={72} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        </>}
        {cap.box}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ التفعيل…' : 'تفعيل'}</button>
      </form>
      <div className="login-links">
        {inside ? <><Link to="/">العودة إلى البرنامج</Link><button className="link-btn" type="button" onClick={signOut}>الدخول بحساب آخر</button></>
          : <><Link to="/">لديّ حساب</Link><Link to="/signup">ليس لديّ رمز</Link></>}
      </div>
      <p className="legal-line">بالتفعيل، أنت توافق على <a href={`${PRIMEVIEW_SITE}terms.html`} target="_blank" rel="noopener">الشروط</a> و<a href={`${PRIMEVIEW_SITE}privacy.html`} target="_blank" rel="noopener">سياسة الخصوصية</a>.</p>
    </AuthPage>
  );
}
