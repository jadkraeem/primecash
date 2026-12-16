// =========================================================
// تطبيق العمال الموحّد (pv_0077): الدخول بالجوال أو البريد مع الرمز السري، والتسجيل برمز الدعوة (‎/join?c=).
// رمز الدعوة لمرة واحدة ويصلح 48 ساعة. من له حساب من قبل يضيف العمل الجديد إلى حسابه برمزه السري نفسه.
// =========================================================
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { KeyRound, LogIn, UserPlus } from 'lucide-react';
import { sb } from '../lib/supabase';
import { mediaUrl } from '../lib/media';
import { applyBrand } from '../lib/brandTheme';
import { saveIdent, savedIdent, teamAuth, TEAM_ROLE, type TeamRole } from '../lib/team';
import { AuthPage } from '../ui/auth';
import { Seg } from '../ui/kit';

interface Invite { business: string; logo_url: string | null; brand_color: string | null; name: string; role: TeamRole; job: string | null }
const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const showCode = (v: string) => (v.length > 4 ? `${v.slice(0, 4)}-${v.slice(4)}` : v);

function PinInput({ value, onChange, label, auto }: { value: string; onChange: (v: string) => void; label: string; auto: string }) {
  return (
    <label className="field"><span>{label}</span>
      <input className="input num team-pin" type="password" inputMode="numeric" autoComplete={auto} dir="ltr" maxLength={6}
        value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d٠-٩]/g, '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)))} /></label>
  );
}

export default function TeamLogin() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const fromLink = cleanCode(params.get('c') || '');
  const [mode, setMode] = useState<'login' | 'join'>(fromLink || location.pathname.endsWith('/join') ? 'join' : 'login');
  const [ident, setIdent] = useState(savedIdent);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState(fromLink);
  const [inv, setInv] = useState<Invite | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // دعوة صالحة؟ نعرض اسم العمل وشعاره ودور الموظف قبل التسجيل
  useEffect(() => {
    if (code.length !== 8) { setInv(null); return; }
    let alive = true;
    sb.rpc('team_invite_peek', { p_code: code }).then(({ data }) => {
      if (!alive) return;
      setInv((data as Invite) || null);
      if (data) setName((n) => n || (data as Invite).name);
      else setErr('رمز الدعوة غير صالح أو استُعمل أو انتهت مدته (48 ساعة). اطلب رمزاً جديداً من الإدارة.');
    });
    return () => { alive = false; };
  }, [code]);
  useEffect(() => { applyBrand(inv?.brand_color); return () => applyBrand(null); }, [inv?.brand_color]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!ident.trim()) { setErr('اكتب رقم جوالك أو بريدك الإلكتروني.'); return; }
    if (!/^\d{4,6}$/.test(pin)) { setErr('الرمز السري من 4 إلى 6 أرقام.'); return; }
    if (mode === 'join') {
      if (!inv) { setErr('اكتب رمز الدعوة الذي أرسلته لك الإدارة.'); return; }
      if (name.trim().length < 2) { setErr('اكتب اسمك.'); return; }
      if (pin !== pin2) { setErr('الرمزان السريان غير متطابقين.'); return; }
    }
    setBusy(true); setErr('');
    try {
      await teamAuth(mode === 'join' ? { action: 'join', code, name: name.trim(), ident: ident.trim(), pin } : { action: 'login', ident: ident.trim(), pin });
      saveIdent(ident.trim());
      nav('/', { replace: true });
    } catch (ex) { setErr((ex as Error).message); setPin(''); setPin2(''); } finally { setBusy(false); }
  }

  const logo = inv ? (
    <div className="pin-biz">
      <span className="biz-mark" style={{ '--biz': inv.brand_color || undefined } as CSSProperties}>{inv.logo_url ? <img src={mediaUrl(inv.logo_url)} alt="" /> : [...inv.business.trim()][0]}</span>
      <b>{inv.business}</b>
    </div>
  ) : undefined;

  return (
    <AuthPage title={mode === 'join' ? 'تسجيل موظف جديد' : 'برايم تيم · دخول الموظفين'}
      lead={mode === 'join' ? 'أدخل رمز الدعوة، ثم اسمك ورقم جوالك أو بريدك، واختر رمزاً سرياً تدخل به بعد ذلك.' : 'ادخل برقم جوالك أو بريدك ورمزك السري.'}
      logo={logo}>
      <Seg label="الدخول أو التسجيل" value={mode} onChange={(m) => { setMode(m); setErr(''); }} options={[['login', 'دخول'], ['join', 'لديّ رمز دعوة']]} />
      <form className="form" onSubmit={submit} noValidate>
        {mode === 'join' && (
          <>
            <label className="field"><span>رمز الدعوة</span>
              <input className="input num team-code" dir="ltr" autoComplete="off" autoCapitalize="characters" placeholder="K7M2-Q9TX" maxLength={9}
                value={showCode(code)} onChange={(e) => { setCode(cleanCode(e.target.value)); setErr(''); }} /></label>
            {inv && <p className="banner is-ok small">دعوة إلى «{inv.business}» بوظيفة {inv.job || TEAM_ROLE[inv.role]}.</p>}
            <label className="field"><span>اسمك</span><input className="input" maxLength={40} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
          </>
        )}
        <label className="field"><span>رقم الجوال أو البريد الإلكتروني</span>
          <input className="input" dir="ltr" autoComplete="username" inputMode="email" placeholder="09xxxxxxxx" maxLength={254} value={ident} onChange={(e) => { setIdent(e.target.value); setErr(''); }} /></label>
        <PinInput label={mode === 'join' ? 'اختر رمزاً سرياً (4 إلى 6 أرقام)' : 'الرمز السري'} value={pin} onChange={(v) => { setPin(v); setErr(''); }} auto={mode === 'join' ? 'new-password' : 'current-password'} />
        {mode === 'join' && <PinInput label="أعد كتابة الرمز السري" value={pin2} onChange={(v) => { setPin2(v); setErr(''); }} auto="new-password" />}
        {mode === 'join' && <p className="muted small">إن كان لك حساب موظف من قبل، فاكتب رقمك أو بريدك ورمزك السري الحالي، فيُضاف هذا العمل إلى حسابك.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {mode === 'join' ? <><UserPlus size={16} /> {busy ? 'جارٍ التسجيل…' : 'تسجيل والدخول'}</> : <><LogIn size={16} /> {busy ? 'جارٍ الدخول…' : 'دخول'}</>}
        </button>
      </form>
      <div className="login-links">
        <Link to="/pin"><KeyRound size={13} aria-hidden /> عندي رمز قديم (رمز المشروع والرقم الشخصي)</Link>
        <Link to="/login">الدخول بالبريد وكلمة المرور</Link>
      </div>
    </AuthPage>
  );
}
