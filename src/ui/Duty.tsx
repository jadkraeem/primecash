// =========================================================
// دوام الموظف في تطبيق العمال (pv_0077): شريط «بدء الدوام / إنهاء الدوام»، وشاشة القفل خارج الدوام،
// ونافذة «حسابي» (الاسم والتواصل وتغيير الرمز السري). القفل الحقيقي في القاعدة (member_role و has_module).
// =========================================================
import { useEffect, useState, type FormEvent } from 'react';
import { Clock, KeyRound, LogIn, LogOut, Lock, RefreshCw, UserRound, Wallet, WifiOff } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { fmtDate, fmtPrice } from '../lib/format';
import { beep } from '../lib/sound';
import { fmtTime, minutesText, payDate, PERIOD_NAME, scheduleText, type Duty, type Pay } from '../lib/team';
import { Modal } from './dialog';
import { useToast } from './toast';

async function clock(cafe: string, on: boolean) {
  const { data, error } = await sb.rpc('team_clock', { p_cafe: cafe, p_in: on });
  if (error) throw new Error(errText(error));
  return data as { in: boolean; late_min?: number };
}

/** شريط الدوام أعلى الصفحة: الحالة وزر البدء أو الإنهاء وزر «حسابي» */
export function DutyBar({ cafe, duty, onChange }: { cafe: string; duty: Duty; onChange: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [acc, setAcc] = useState(false);
  const shift = duty.shift && new Date(duty.shift.s).getTime() - Date.now() < 18 * 3600e3 ? duty.shift : null;
  // يُغلق الحساب عند نهاية الدوام (لمن اختاره المالك): تنبيه قبل خمس دقائق، ثم تحديث لحظة النهاية
  const endAt = duty.close && duty.shift && !duty.override_until ? new Date(duty.shift.e).getTime() + (duty.grace || 0) * 60000 : 0;
  useEffect(() => {
    if (!endAt) return;
    const left = endAt - Date.now(), cap = (n: number) => Math.max(0, Math.min(n, 2 ** 31 - 1));
    const a = setTimeout(() => { const m = Math.ceil((endAt - Date.now()) / 60000); if (m > 0) { beep(2); toast(`يُغلق حسابك بعد ${m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : `${m} دقائق`} لانتهاء دوامك. أكمل عملك الآن.`, true); } }, cap(left - 300000));
    const b = setTimeout(onChange, cap(left + 1500));
    return () => { clearTimeout(a); clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endAt]);
  async function toggle() {
    setBusy(true);
    try {
      const r = await clock(cafe, !duty.clocked_in);
      toast(r.in ? (r.late_min && r.late_min >= 5 ? `بدأ دوامك. تأخرت ${minutesText(r.late_min)}` : 'بدأ دوامك. يومك موفق') : 'انتهى دوامك. شكراً لك');
      onChange();
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  }
  return (
    <>
      <div className={`duty-bar${duty.clocked_in ? ' is-in' : ''}`} role="status">
        <Clock size={18} aria-hidden />
        <div className="duty-text">
          {duty.clocked_in
            ? <b>على رأس العمل منذ {fmtTime(duty.clocked_in)}</b>
            : <b>{shift ? `دوامك: ${fmtTime(shift.s)} – ${fmtTime(shift.e)}` : 'لم تبدأ دوامك'}</b>}
          {duty.override_until && <small className="muted">سماح من الإدارة حتى {fmtTime(duty.override_until)}</small>}
        </div>
        <button className={`btn btn-sm ${duty.clocked_in ? '' : 'btn-primary'}`} type="button" disabled={busy} onClick={toggle}>
          {duty.clocked_in ? <><LogOut size={15} /> إنهاء الدوام</> : <><LogIn size={15} /> بدء الدوام</>}
        </button>
        <button className="icon-btn" type="button" onClick={() => setAcc(true)} aria-label="حسابي"><UserRound size={18} /></button>
      </div>
      {acc && <AccountModal cafe={cafe} onClose={() => setAcc(false)} />}
    </>
  );
}

/** خارج الدوام أو موقوف: لا أدوات، فقط الحالة وزر بدء الدوام إن اقترب موعده */
export function OffDuty({ cafe, name, duty, onChange, onOut }: { cafe: string; name: string; duty: Duty; onChange: () => void; onOut: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [acc, setAcc] = useState(false);
  const net = !duty.suspended && duty.door === 'network';
  const soon = !net && duty.shift && new Date(duty.shift.s).getTime() - Date.now() <= 3600e3;
  async function start() {
    setBusy(true);
    try { await clock(cafe, true); toast('بدأ دوامك. يومك موفق'); onChange(); }
    catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  }
  return (
    <div className="off-duty card">
      <span className="off-duty-icon" aria-hidden>{net ? <WifiOff size={26} /> : <Lock size={26} />}</span>
      <h2>{duty.suspended ? 'حسابك موقوف' : net ? 'اتصل بشبكة المحل' : 'خارج وقت دوامك'}</h2>
      <p className="muted">{name}</p>
      {duty.suspended
        ? <p>أوقفت الإدارة دخولك إلى أدوات هذا العمل. تواصل معها إن كان هذا خطأ.</p>
        : net ? <p>يعمل حسابك من شبكة الواي فاي في المحل فقط. أوقف بيانات الجوال والـVPN، ثم اضغط «تحديث».</p>
        : <>
            <p>تُفتح أدواتك قبل موعد دوامك بنصف ساعة، أو حين تسمح لك الإدارة.</p>
            {duty.shift && <p><b>دوامك القادم: {new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long' }).format(new Date(duty.shift.s))} {fmtTime(duty.shift.s)} – {fmtTime(duty.shift.e)}</b></p>}
            <p className="muted small">{scheduleText(duty.schedule)}</p>
          </>}
      <div className="row">
        {!duty.suspended && soon && <button className="btn btn-primary" type="button" disabled={busy} onClick={start}><LogIn size={16} /> بدء الدوام</button>}
        <button className="btn" type="button" onClick={onChange}><RefreshCw size={16} /> تحديث</button>
        <button className="btn btn-ghost" type="button" onClick={() => setAcc(true)}><UserRound size={16} /> حسابي</button>
        <button className="btn btn-ghost" type="button" onClick={onOut}><LogOut size={16} /> خروج</button>
      </div>
      {acc && <AccountModal cafe={cafe} onClose={() => setAcc(false)} />}
    </div>
  );
}

/** حسابي: بيانات الدخول وتغيير الرمز السري */
export function AccountModal({ cafe, onClose }: { cafe: string; onClose: () => void }) {
  const toast = useToast();
  const [me, setMe] = useState<{ name: string; phone: string | null; email: string | null } | null | undefined>(undefined);
  const [pay, setPay] = useState<Pay | null>(null);
  useEffect(() => { sb.rpc('team_my_rules', { p_cafe: cafe }).then(({ data }) => setPay((data as { pay: Pay | null } | null)?.pay ?? null)); }, [cafe]);
  const [f, setF] = useState({ old: '', pin: '', pin2: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { sb.rpc('team_me').then(({ data }) => setMe((data as typeof me) ?? null)); }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(f.pin)) { setErr('الرمز السري الجديد من 4 إلى 6 أرقام.'); return; }
    if (f.pin !== f.pin2) { setErr('الرمزان غير متطابقين.'); return; }
    setBusy(true); setErr('');
    const { error } = await sb.rpc('team_pin_change', { p_old: f.old, p_new: f.pin });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    toast('تغيّر رمزك السري'); onClose();
  }
  const num = (k: keyof typeof f, label: string) => (
    <label className="field"><span>{label}</span>
      <input className="input num" type="password" inputMode="numeric" autoComplete={k === 'old' ? 'current-password' : 'new-password'} dir="ltr" maxLength={6}
        value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} /></label>
  );
  return (
    <Modal title="حسابي" onClose={onClose}>
      {pay && (
        <section className="my-pay">
          <h3 className="small"><Wallet size={15} aria-hidden /> راتبي</h3>
          <dl className="door-info">
            <div><dt>الراتب</dt><dd><span className="num">{fmtPrice(pay.salary)}</span> {PERIOD_NAME[pay.pay_period]}</dd></div>
            {pay.bonus > 0 && <div><dt>مكافآت</dt><dd className="num">{fmtPrice(pay.bonus)}</dd></div>}
            {pay.deduction > 0 && <div><dt>خصومات</dt><dd className="num">{fmtPrice(pay.deduction)}</dd></div>}
            {pay.advance > 0 && <div><dt>سلف</dt><dd className="num">{fmtPrice(pay.advance)}</dd></div>}
            {pay.paid_salary > 0 && <div><dt>المدفوع</dt><dd className="num">{fmtPrice(pay.paid_salary)}</dd></div>}
            <div className="is-total"><dt>الباقي لك</dt><dd className="num">{fmtPrice(pay.left)}</dd></div>
            <div><dt>موعد القبض</dt><dd>{fmtDate(payDate(pay))}</dd></div>
          </dl>
        </section>
      )}
      {me === undefined ? <p className="muted">جارٍ التحميل…</p> : me === null ? (
        <p className="muted">هذا الحساب قديم (دخول برمز المشروع). اطلب من الإدارة دعوة جديدة لتدخل برقمك أو بريدك ورمز سري تختاره.</p>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <p><b>{me.name}</b><br /><span className="muted num" dir="ltr">{me.phone ? `+${me.phone}` : me.email}</span></p>
          <h3 className="small"><KeyRound size={15} aria-hidden /> تغيير الرمز السري</h3>
          {num('old', 'الرمز الحالي')}
          {num('pin', 'الرمز الجديد (4 إلى 6 أرقام)')}
          {num('pin2', 'أعد كتابة الرمز الجديد')}
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ الرمز الجديد'}</button>
        </form>
      )}
    </Modal>
  );
}
