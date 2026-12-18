// =========================================================
// تطبيق الموظفين: رمز QR للتحميل المباشر، وملاحظة التثبيت، والإشعارات الدائمة،
// وتسجيل البريد وكلمة المرور لمن دخل برمز (عامل الصالة والمطبخ).
// =========================================================
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BellRing, Download, KeyRound, Send } from 'lucide-react';
import { drawQr, qrMatrix } from '../lib/qr';
import { isInstalled, isIOS, pushAsk, pushDenied, pushEnable, pushState, pushSupported, type PushKind } from '../lib/push';
import { isNative } from '../lib/native';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { sb } from '../lib/supabase';
import { Modal } from './dialog';
import { useToast } from './toast';

/** رمز QR يفتح الرابط على جوال الموظف مباشرة */
export function QrImage({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const px = size * 2;   // دقة مضاعفة لشاشات الجوال
    cv.width = px; cv.height = px;
    drawQr(cv.getContext('2d')!, qrMatrix(text), 0, 0, px);
  }, [text, size]);
  return <canvas ref={ref} className="staff-qr" style={{ width: size, height: size }} role="img" aria-label={label} />;
}

/** نص التثبيت الذي يُرسل للموظف ويظهر له */
export const INSTALL_STEPS = 'لتثبيت التطبيق: افتح الرابط في Chrome (أندرويد) أو Safari (آيفون)، ثم من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';

export function InstallNote() {
  return (
    <div className="banner is-info staff-install">
      <Download size={18} aria-hidden />
      <div><b>تحميل التطبيق للموظف</b><p className="small">يمسح الموظف رمز QR بكاميرا جواله أو يفتح الرابط، ثم يثبّت التطبيق على شاشته الرئيسية. {INSTALL_STEPS.replace('لتثبيت التطبيق: ', '')} بعدها تصله الإشعارات حتى والتطبيق مغلق.</p></div>
    </div>
  );
}

/** أزرار الإرسال: واتساب مباشرة، أو المشاركة من الجوال */
export function SendRow({ text, onDone }: { text: string; onDone: () => void }) {
  const toast = useToast();
  return (
    <div className="row row-start">
      <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Send size={16} /> إرسال بالواتساب</a>
      <button className="btn" type="button" onClick={async () => {
        if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(text); toast('نُسخت الرسالة'); } catch { toast('انسخ الرسالة يدوياً', true); }
      }}>مشاركة أو نسخ</button>
      <button className="btn btn-ghost" type="button" onClick={onDone}>تم</button>
    </div>
  );
}

/**
 * إشعارات دائمة للكاشير والمطبخ والصالة: تُفعَّل تلقائياً متى سمح المتصفح، ولا يوجد زر إيقاف لهم.
 * إن لم يُسمح بعد يظهر شريط ثابت بزر واحد (المتصفح يطلب الإذن من نقرة فقط).
 */
export function PushAlways({ kinds }: { kinds: PushKind[] }) {
  const [need, setNeed] = useState<'' | 'ask' | 'denied' | 'ios'>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const key = kinds.join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!pushSupported()) { if (isIOS() && !isInstalled()) setNeed('ios'); return; }
      if (pushDenied()) { setNeed('denied'); return; }
      if (pushAsk() || (isNative() && !(await pushState().catch(() => null)))) { if (alive) setNeed('ask'); return; }
      // مسموح: نتأكد بهدوء أن الجهاز مشترك بكل الأنواع
      try {
        const on = await pushState();
        if (!on || kinds.some((k) => !on.includes(k))) await pushEnable(kinds);
        if (alive) setNeed('');
      } catch { /* نحاول في الفتح القادم */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!need) return null;
  async function enable() {
    setBusy(true); setErr('');
    try { await pushEnable(kinds); setNeed(''); } catch (e) { const m = (e as Error).message; if (m === 'denied') setNeed('denied'); else setErr(m); } finally { setBusy(false); }
  }
  return (
    <div className="push-always" role="alert">
      <BellRing size={20} aria-hidden />
      <div>
        <b>الإشعارات مطلوبة لعملك</b>
        {need === 'ask' && <p className="small">فعّلها لتصلك {kinds.includes('call') && kinds.includes('order') ? 'الطلبات والنداءات' : kinds.includes('call') ? 'النداءات' : 'الطلبات'} حتى والتطبيق مغلق والشاشة مقفلة.</p>}
        {need === 'denied' && <p className="small">الإشعارات محظورة. اسمح بها من إعدادات الموقع (أيقونة القفل بجانب العنوان) ثم أعد فتح التطبيق.</p>}
        {need === 'ios' && <p className="small">على الآيفون: اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من أيقونته لتفعيل الإشعارات.</p>}
        {err && <p className="small form-error">{err}</p>}
      </div>
      {need === 'ask' && <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={enable}>{busy ? 'جارٍ التفعيل…' : 'تفعيل الإشعارات'}</button>}
    </div>
  );
}

const PIN_DOMAIN = '@pin.primeview.app';

/** لمن دخل برمز: يسجّل بريده وكلمة مرور ليدخل بهما من أي جهاز (والرمز يبقى يعمل) */
export function ClaimAccount() {
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { sb.auth.getUser().then(({ data }) => setShow(!!data.user?.email?.endsWith(PIN_DOMAIN) && !data.user.email.startsWith('team-'))); }, []);
  if (!show) return null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.endsWith(PIN_DOMAIN)) { setErr('اكتب بريدك الإلكتروني بشكل صحيح.'); return; }
    if (pass.length < 8) { setErr('كلمة المرور 8 أحرف على الأقل.'); return; }
    if (pass !== pass2) { setErr('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true); setErr('');
    try {
      const { data: { session } } = await sb.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ action: 'claim', email: em, password: pass }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || 'تعذّر حفظ الحساب. حاول بعد قليل.');
      await sb.auth.refreshSession().catch(() => undefined);
      setOpen(false); setShow(false);
      toast('سُجّل حسابك. يمكنك الدخول ببريدك وكلمة المرور من أي جهاز');
    } catch (ex) {
      setErr(/fetch|network/i.test((ex as Error).message) ? 'تعذّر الاتصال. تأكد من الإنترنت.' : (ex as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <>
      <div className="banner is-info claim-bar">
        <KeyRound size={18} aria-hidden />
        <span>سجّل بريدك وكلمة مرور لتدخل بهما من أي جهاز.</span>
        <button className="btn btn-sm btn-primary" type="button" onClick={() => setOpen(true)}>تسجيل حسابي</button>
      </div>
      {open && (
        <Modal title="تسجيل حسابي" onClose={() => setOpen(false)}>
          <form className="form" onSubmit={submit} noValidate>
            <p className="muted small">دخلت برمز من صاحب العمل. سجّل بريدك وكلمة مرور، فتدخل بهما أو بالرمز. صلاحياتك لا تتغير.</p>
            <label className="field"><span>البريد الإلكتروني</span><input className="input" type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
            <label className="field"><span>كلمة المرور</span><input className="input" type="password" dir="ltr" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
            <label className="field"><span>تأكيد كلمة المرور</span><input className="input" type="password" dir="ltr" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></label>
            {err && <p className="form-error" role="alert">{err}</p>}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
