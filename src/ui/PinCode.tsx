// =========================================================
// رمز الدخول (المالك) للمطبخ وعمّال الصالة: نموذج واحد تستعمله «رموز الموظفين» و«الموظفون» و«الرواتب».
// الرمز = رمز المشروع + ٦ أرقام. الحفظ عبر دالة pin-login (action: set)، والقفل في القاعدة (pin_provision).
// =========================================================
import { useState, type FormEvent } from 'react';
import { Copy, Shuffle } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { STAFF_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { projectCode } from '../lib/pin';
import { useBusiness } from '../session/session';
import { InstallNote, INSTALL_STEPS, QrImage, SendRow } from './StaffApp';
import { Modal, useDialogs } from './dialog';
import { useToast } from './toast';

export type PinKind = 'kitchen' | 'waiter' | 'charcoal' | 'hall';
export const PIN_KINDS: Record<PinKind, string> = { kitchen: 'المطبخ', waiter: 'كرسون', charcoal: 'أراكيل', hall: 'كرسون وأراكيل' };
export const PIN_HINT: Record<PinKind, string> = {
  kitchen: 'شاشة المطبخ: الطلبات وورقة المطبخ وتحديد الصنف «نفد».',
  waiter: 'نداءات «الكرسون» و«الحساب» من طاولات المنيو.',
  charcoal: 'نداءات «تغيير الفحم» من طاولات المنيو.',
  hall: 'كل نداءات الطاولات: الكرسون والحساب والفحم.',
};
const WEAK = /^(\d)\1{5}$|^(123456|654321|012345|543210|123123|112233)$/;
export function randomPin() {
  const a = new Uint32Array(1);
  let p = '';
  do { crypto.getRandomValues(a); p = String(a[0] % 1e6).padStart(6, '0'); } while (WEAK.test(p));
  return p;
}
/** الأعمال المتاحة حسب الاشتراك: المطبخ يحتاج وحدة المطبخ، والصالة وحدة الطلبات */
export function pinKindsFor(modules: Record<string, boolean | undefined>): PinKind[] {
  return (Object.keys(PIN_KINDS) as PinKind[]).filter((k) => (k === 'kitchen' ? modules.kitchen : modules.orders));
}
export const guessKind = (job: string | null | undefined): PinKind =>
  /مطبخ|شيف|طباخ/.test(job || '') ? 'kitchen' : /كرسون وأراكيل|صالة/.test(job || '') ? 'hall' : /أراكيل|فحم/.test(job || '') ? 'charcoal' : 'waiter';

export function PinForm({ emp, has, kind0, onClose, onDone }: {
  emp: { id: number; name: string; job?: string | null }; has?: PinKind; kind0?: PinKind; onClose: () => void; onDone: () => void;
}) {
  const { business } = useBusiness();
  const dialogs = useDialogs();
  const toast = useToast();
  const kinds = pinKindsFor(business.modules);
  const guess: PinKind = has || kind0 || guessKind(emp.job);
  const [kind, setKind] = useState<PinKind>(kinds.includes(guess) ? guess : kinds[0]);
  const [pin, setPin] = useState(randomPin);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const link = `${STAFF_URL}?c=${encodeURIComponent(business.slug)}`;   // تطبيق الموظفين المستقل

  async function save(e: FormEvent) {
    e.preventDefault();
    const p = pin.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\s/g, '');
    if (!/^\d{6}$/.test(p)) { setErr('الرمز ٦ أرقام.'); return; }
    if (WEAK.test(p)) { setErr('هذا الرمز سهل التخمين. اضغط «ولّد».'); return; }
    setBusy(true); setErr('');
    try {
      const { data: { session } } = await sb.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ action: 'set', cafe: business.id, employee: emp.id, kind, pin: p }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || 'تعذّر حفظ الرمز. حاول بعد قليل.');
      setDone(p); onDone();
    } catch (ex) {
      setErr(/fetch|network/i.test((ex as Error).message) ? 'تعذّر الاتصال. تأكد من الإنترنت.' : (ex as Error).message);
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!await dialogs.confirm(`إلغاء رمز ${emp.name}؟ يتوقف دخوله بالرمز فوراً.`, { ok: 'إلغاء الرمز' })) return;
    const { error } = await sb.rpc('pin_remove', { p_cafe: business.id, p_employee: emp.id });
    if (error) { setErr(errText(error)); return; }
    toast(`أُلغي رمز ${emp.name}`); onDone(); onClose();
  }

  if (!kinds.length) {
    return (
      <Modal title="رموز الدخول" onClose={onClose}>
        <p className="muted">رموز الدخول للمطبخ وعمّال الصالة تحتاج وحدة «الطلبات» أو «المطبخ» في اشتراكك.</p>
      </Modal>
    );
  }
  if (done) {
    const proj = projectCode(business.slug);
    const text = `أهلاً ${emp.name}، هذا رمزك في ${business.name} (${PIN_KINDS[kind]}):\n${proj}-${done}\n\n1) افتح الرابط وثبّت التطبيق على جوالك:\n${link}\n2) ادخل برمزك: رمز المشروع ${proj} ثم رمزك الشخصي ${done}.\n3) فعّل الإشعارات لتصلك ${kind === 'kitchen' ? 'الطلبات' : 'النداءات'} والتطبيق مغلق، ويمكنك بعدها تسجيل بريدك وكلمة مرور.\n\n${INSTALL_STEPS}`;
    return (
      <Modal title="حُفظ الرمز" onClose={onClose}>
        <div className="form">
          <p>رمز <b>{emp.name}</b> ({PIN_KINDS[kind]}):</p>
          <p className="pin-big num" dir="ltr">{proj}-{done}</p>
          <p className="muted small">رمز المشروع <b className="num">{proj}</b> يحدد {business.name} وحده، ثم رمزه الشخصي <b className="num">{done}</b>. يفهم التطبيق منه المشروع والدور والعمل المكلّف به.</p>
          <div className="staff-qr-box"><QrImage text={link} size={180} label={`رمز QR لتحميل تطبيق ${business.name}`} /><InstallNote /></div>
          <p className="banner is-warn">احفظه أو أرسله الآن: لا يظهر الرمز مرة أخرى. إن نسيه الموظف فعيّن رمزاً جديداً.</p>
          <div className="copy-row"><code>{link}</code>
            <button className="btn btn-sm" type="button" onClick={async () => { try { await navigator.clipboard.writeText(link); toast('نُسخ الرابط ✓'); } catch { toast('انسخ الرابط يدوياً', true); } }}><Copy size={14} /> نسخ</button></div>
          <SendRow text={text} onDone={onClose} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`رمز دخول ${emp.name}`} onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        <p className="muted">يدخل الموظف من تطبيق الموظفين برمز، دون بريد ولا كلمة مرور، ولا يرى إلا شاشة عمله.</p>
        <label className="field"><span>عمله</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as PinKind)}>
            {kinds.map((k) => <option key={k} value={k}>{PIN_KINDS[k]}{k === 'kitchen' ? ' (شاشة المطبخ)' : ' (نداءات الطاولات)'}</option>)}
          </select></label>
        <p className="muted small">{PIN_HINT[kind]}</p>
        <div className="field"><span>الرمز (٦ أرقام)</span>
          <div className="row row-start nowrap"><input className="input num" inputMode="numeric" maxLength={6} dir="ltr" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} aria-label="الرمز" />
            <button className="btn" type="button" onClick={() => setPin(randomPin())}><Shuffle size={16} /> ولّد</button></div></div>
        {has && <p className="banner is-warn">لهذا الموظف رمز يعمل الآن ({PIN_KINDS[has]}). الحفظ يستبدله بالرمز الجديد.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row row-start">
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ الرمز'}</button>
          {has && <button className="btn btn-ghost" type="button" onClick={remove}>إلغاء الرمز</button>}
        </div>
      </form>
    </Modal>
  );
}
