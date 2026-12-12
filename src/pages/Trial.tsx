// =========================================================
// «جرّب مجاناً» (/trial): الزائر ينشئ حسابه بنفسه ويدخل البرنامج فوراً، مع أصناف جاهزة للتجربة.
// الحساب تنشئه الدالة الطرفية trial-signup، ويُقفل وحده بعد المدة التي حددها المدير. تجربة واحدة لكل رقم جوال.
// =========================================================
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { sb } from '../lib/supabase';
import { PRIMEVIEW_SITE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { CAPTCHA_FAIL } from '../lib/captcha';
import { daysText, useProductSettings } from '../lib/settings';
import { PROFILES, type BusinessKind } from '../business/profiles';
import { useSession } from '../session/session';
import { AuthPage, EMAIL_RE, useCaptcha } from '../ui/auth';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

export default function Trial() {
  const settings = useProductSettings();
  const { status } = useSession();
  const nav = useNavigate();
  const first = useRef(true);
  // من عنده حساب مفتوح: إلى برنامجه (عند فتح الصفحة فقط)
  useEffect(() => {
    if (!first.current || status === 'loading') return;
    first.current = false;
    if (status === 'ready') nav('/', { replace: true });
  }, [status, nav]);
  if (!settings) return <div className="boot"><Spinner /></div>;
  if (!settings.trial.on) {
    return <AuthPage><StateBox icon="lock" title="التجربة المجانية متوقفة حالياً"><p>أرسل طلب اشتراك، وسنتواصل معك لنريك البرنامج.</p><Link className="btn btn-primary" to="/signup">طلب اشتراك</Link></StateBox></AuthPage>;
  }
  return <TrialForm days={settings.trial.days} kinds={(Object.keys(PROFILES) as BusinessKind[]).filter((k) => settings.kinds[k])} />;
}

function TrialForm({ days, kinds }: { days: number; kinds: BusinessKind[] }) {
  const nav = useNavigate();
  const toast = useToast();
  const { reload } = useSession();
  const cap = useCaptcha();
  const form = useRef<HTMLFormElement>(null);
  const [f, setF] = useState({ business: '', kind: kinds[0] as string, name: '', phone: '', email: '', password: '', website: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const put = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fail = (m: string, name: string) => { setErr(m); (form.current?.elements.namedItem(name) as HTMLElement | null)?.focus(); };
    setErr('');
    if (f.business.trim().length < 2) return fail('اكتب اسم نشاطك.', 'business');
    if (f.name.trim().length < 2) return fail('اكتب اسمك.', 'name');
    if (f.phone.replace(/[٠-٩]/g, '0').replace(/\D/g, '').length < 9) return fail('اكتب رقم جوال صحيحاً (واتساب).', 'phone');
    if (!EMAIL_RE.test(f.email.trim())) return fail('اكتب بريداً إلكترونياً صحيحاً.', 'email');
    if (f.password.length < 8) return fail('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.', 'password');
    setBusy(true);
    try {
      const captchaToken = await cap.token();
      if (captchaToken === null) { setErr(CAPTCHA_FAIL); cap.reset(); return; }
      const email = f.email.trim().toLowerCase();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/trial-signup`, {
        method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, email, phone: f.phone.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))) }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) { setErr(out.error || 'تعذّر بدء التجربة. حاول بعد قليل.'); return; }
      const { error } = await sb.auth.signInWithPassword({ email, password: f.password, options: { captchaToken } });
      cap.reset();
      if (error) { toast('جُهّز حسابك. سجّل الدخول ببريدك وكلمة مرورك.'); nav('/', { replace: true }); return; }
      await reload();
      toast('أهلاً بك في برايم كاش ✓ أضفنا أصنافاً لتجرّب بها');
      nav('/', { replace: true });
    } catch { setErr('تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.'); } finally { setBusy(false); }
  }

  return (
    <AuthPage title={`جرّب مجاناً ${daysText(days)}`} lead="كل أدوات نشاطك مفتوحة، دون دفع ولا بطاقة. تدخل فوراً، ويُقفل الحساب وحده عند انتهاء المدة.">
      <form ref={form} className="form" onSubmit={submit} onFocus={cap.prime} noValidate>
        <label className="field"><span>اسم النشاط</span><input className="input" name="business" maxLength={80} autoComplete="organization" placeholder={`مثلاً: ${({ cafe: 'مقهى الياسمين', restaurant: 'مطعم الأصيل', shop: 'متجر النور', flowers: 'زهور الياسمين', warehouse: 'مستودع الشام', school: 'مدرسة الأمل' } as Record<string, string>)[f.kind] || 'اسم نشاطك'}`} value={f.business} onChange={put('business')} /></label>
        <label className="field"><span>نوع النشاط</span><select className="input" value={f.kind} onChange={put('kind')}>{kinds.map((k) => <option key={k} value={k}>{PROFILES[k].label}</option>)}</select></label>
        <label className="field"><span>اسمك</span><input className="input" name="name" maxLength={80} autoComplete="name" value={f.name} onChange={put('name')} /></label>
        <label className="field"><span>رقم الجوال (واتساب)</span><input className="input" name="phone" dir="ltr" inputMode="tel" maxLength={30} autoComplete="tel" placeholder="09xx xxx xxx" value={f.phone} onChange={put('phone')} /></label>
        <label className="field"><span>البريد الإلكتروني</span><input className="input" name="email" type="email" dir="ltr" autoComplete="username" value={f.email} onChange={put('email')} /></label>
        <label className="field"><span>كلمة المرور (8 أحرف على الأقل)</span><input className="input" name="password" type="password" dir="ltr" maxLength={72} autoComplete="new-password" value={f.password} onChange={put('password')} /></label>
        <input className="sr-only" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={f.website} onChange={put('website')} />
        {cap.box}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'نجهّز حسابك…' : 'ابدأ التجربة'}</button>
      </form>
      <div className="login-links"><Link to="/">لديّ حساب</Link><Link to="/signup">الأسعار والاشتراك</Link></div>
      <p className="legal-line">ببدء التجربة، أنت توافق على <a href={`${PRIMEVIEW_SITE}terms.html`} target="_blank" rel="noopener">الشروط</a> و<a href={`${PRIMEVIEW_SITE}privacy.html`} target="_blank" rel="noopener">سياسة الخصوصية</a>. نستعمل رقمك للتواصل بشأن تجربتك فقط.</p>
    </AuthPage>
  );
}
