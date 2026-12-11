// =========================================================
// دخول عمّال المطبخ والصالة برمز من 6 أرقام (/pin?c=<رابط النشاط>)، دون بريد ولا كلمة مرور.
// الرمز يتحقق منه الخادم (الدالة الطرفية pin-login، مع حدّ للمحاولات الخاطئة)، ثم ندخل برمز لمرة واحدة.
// رابط النشاط يُحفظ على الجهاز، فيكفي فتح التطبيق في المرة القادمة.
// =========================================================
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Delete } from 'lucide-react';
import { sb } from '../lib/supabase';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { savedSlug, saveSlug } from '../lib/pin';
import { mediaUrl } from '../lib/media';
import { useSession } from '../session/session';
import { AuthPage, digitsOf } from '../ui/auth';
import { Spinner, StateBox } from '../ui/states';

const LEN = 6;

export default function Pin() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { status, businesses, reload } = useSession();
  const slug = (params.get('c') || savedSlug()).trim().toLowerCase();
  const valid = /^[a-z0-9-]{3,60}$/.test(slug);
  const [biz, setBiz] = useState<{ name: string; logo?: string | null; color?: string } | null>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const first = useRef(true);

  // صاحب جلسة سابقة: إلى شاشته مباشرة (عند الفتح فقط)
  useEffect(() => {
    if (!first.current || status === 'loading') return;
    first.current = false;
    if (status === 'ready') nav(businesses[0]?.role === 'kitchen' ? '/kitchen' : '/', { replace: true });
    else if (status === 'no-business') sb.rpc('hall_me').then(({ data }) => { if (data) nav('/hall', { replace: true }); });
  }, [status, businesses, nav]);

  useEffect(() => {
    if (!valid) return;
    sb.rpc('public_menu', { p_slug: slug }).then(({ data }) => { if (data?.cafe) setBiz(data.cafe); });
  }, [slug, valid]);

  const submit = useCallback(async (code: string) => {
    if (working.current) return;
    working.current = true; setBusy(true); setErr('');
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY },
        body: JSON.stringify({ action: 'login', slug, pin: code }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.token_hash) throw new Error(out.error || 'تعذّر الدخول. حاول بعد قليل.');
      const { error } = await sb.auth.verifyOtp({ token_hash: out.token_hash, type: 'email' });
      if (error) throw new Error('تعذّر الدخول. حاول مرة أخرى.');
      saveSlug(slug);
      if (out.kind === 'kitchen') { await reload(); nav('/kitchen', { replace: true }); } else nav('/hall', { replace: true });
    } catch (e) {
      const m = (e as Error).message;
      setErr(/[؀-ۿ]/.test(m) ? m : 'تعذّر الاتصال. تأكد من الإنترنت.');
      setPin('');
    } finally { working.current = false; setBusy(false); }
  }, [slug, nav, reload]);

  const set = useCallback((v: string) => {
    if (working.current) return;
    const d = digitsOf(v).slice(0, LEN);
    setPin(d); setErr('');
    if (d.length === LEN) submit(d);
  }, [submit]);
  // لوحة المفاتيح على الحاسوب
  const cur = useRef(pin); cur.current = pin;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Backspace') set(cur.current.slice(0, -1));
      else if (digitsOf(e.key).length === 1 && e.key.length === 1) set(cur.current + e.key);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [set]);

  if (!valid) {
    return (
      <AuthPage>
        <StateBox icon="lock" title="رابط الدخول غير كامل">
          <p>اطلب من صاحب العمل رابط «الدخول برمز» وافتحه من جديد.</p>
          <Link className="btn" to="/">الدخول بالبريد الإلكتروني</Link>
        </StateBox>
      </AuthPage>
    );
  }
  if (status === 'loading' && first.current) return <div className="boot"><Spinner /></div>;
  return (
    <AuthPage title="دخول الموظفين" lead="اكتب رمزك المكوّن من 6 أرقام."
      logo={biz ? (
        <div className="pin-biz">
          <span className="biz-mark" style={{ '--biz': biz.color } as CSSProperties}>{biz.logo ? <img src={mediaUrl(biz.logo)} alt="" /> : [...biz.name.trim()][0]}</span>
          <b>{biz.name}</b>
        </div>
      ) : undefined}>
      <div className={`pin-dots${err ? ' is-bad' : ''}`} role="status" aria-label={`كُتب ${pin.length} من ${LEN}`}>
        {Array.from({ length: LEN }, (_, i) => <i key={i} className={i < pin.length ? 'is-on' : ''} />)}
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="pin-pad" dir="ltr">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} className="btn" type="button" disabled={busy} onClick={() => set(pin + n)}>{n}</button>)}
        <button className="btn btn-ghost" type="button" disabled={busy || !pin} onClick={() => set('')}>مسح</button>
        <button className="btn" type="button" disabled={busy} onClick={() => set(`${pin}0`)}>0</button>
        <button className="btn btn-ghost" type="button" disabled={busy || !pin} aria-label="حذف آخر رقم" onClick={() => set(pin.slice(0, -1))}><Delete size={20} /></button>
      </div>
      <div className="login-links"><Link to="/">المالك والكاشير: الدخول بالبريد الإلكتروني</Link></div>
    </AuthPage>
  );
}
