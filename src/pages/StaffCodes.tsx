// =========================================================
// «رموز الموظفين» (للمالك): الكرسون وعامل الأراكيل وعامل الصالة والمطبخ يدخلون تطبيق الموظفين برمز.
// إضافة موظف = اسمه وعمله، ثم يُولَّد رمزه (رمز المشروع + ٦ أرقام) ويُرسل بالواتساب أو QR.
// لا تحتاج أداة الرواتب. القفل في القاعدة (staff_codes / staff_code_add / pin_provision).
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChefHat, Flame, Hand, KeyRound, MailCheck, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { projectCode } from '../lib/pin';
import { useBusiness } from '../session/session';
import { PIN_HINT, PIN_KINDS, PinForm, pinKindsFor, type PinKind } from '../ui/PinCode';
import { Modal, useDialogs } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Row { id: number; name: string; job: string | null; phone: string | null; kind: PinKind | null; on: boolean; email: boolean }
const ICON: Record<PinKind, LucideIcon> = { kitchen: ChefHat, waiter: Hand, charcoal: Flame, hall: Users };

/** اختيار العمل ببطاقات كبيرة (تُستعمل هنا وفي «الموظفون») */
export function KindPick({ value, onChange, kinds }: { value: PinKind; onChange: (k: PinKind) => void; kinds: PinKind[] }) {
  return (
    <div className="role-pick" role="radiogroup" aria-label="العمل">
      {kinds.map((k) => {
        const Icon = ICON[k];
        return (
          <button key={k} type="button" role="radio" aria-checked={value === k} className={`role-opt${value === k ? ' is-on' : ''}`} onClick={() => onChange(k)}>
            <b><Icon size={15} aria-hidden="true" /> {PIN_KINDS[k]}</b><small className="muted">{PIN_HINT[k]}</small>
          </button>
        );
      })}
    </div>
  );
}

/** موظف جديد بالرمز: الاسم والعمل ثم نموذج الرمز مباشرة */
export function AddCodeForm({ kind0, name0 = '', onClose, onDone }: { kind0?: PinKind; name0?: string; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const kinds = pinKindsFor(business.modules);
  const [name, setName] = useState(name0);
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState<PinKind>(kind0 && kinds.includes(kind0) ? kind0 : kinds[0] ?? 'waiter');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [emp, setEmp] = useState<{ id: number; name: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { setErr('اكتب اسم الموظف.'); return; }
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc('staff_code_add', { p_cafe: business.id, p_name: name.trim(), p_job: PIN_KINDS[kind], p_phone: phone.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setEmp({ id: Number(data), name: name.trim() }); onDone();
  }
  if (emp) return <PinForm emp={emp} kind0={kind} onClose={onClose} onDone={onDone} />;
  return (
    <Modal title="موظف جديد برمز" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>اسم الموظف</span><input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: سامر" autoFocus /></label>
        <div className="field"><span>عمله</span><KindPick value={kind} onChange={setKind} kinds={kinds} /></div>
        <label className="field"><span>رقم الجوال (اختياري)</span><input className="input num" inputMode="tel" dir="ltr" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><KeyRound size={16} /> {busy ? 'جارٍ الإنشاء…' : 'التالي: توليد الرمز'}</button>
      </form>
    </Modal>
  );
}

export default function StaffCodes() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<null | { k: 'add' } | { k: 'pin'; r: Row }>(null);
  const proj = projectCode(business.slug);

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('staff_codes', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setRows(data as Row[]);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  async function stop(r: Row) {
    if (!await dialogs.confirm(`إيقاف ${r.name}؟ يتوقف دخوله فوراً ويُخفى من القائمة، ويبقى سجله القديم محفوظاً.`, { ok: 'إيقاف' })) return;
    const { error: e } = await sb.rpc('staff_code_delete', { p_cafe: business.id, p_emp: r.id });
    if (e) toast(errText(e), true); else { toast(`أُوقف ${r.name}`); load(); }
  }

  if (!rows) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const on = rows.filter((r) => r.on).length;
  return (
    <div>
      <PageHead title="رموز الموظفين" sub={<>الكرسون وعامل الأراكيل والمطبخ يدخلون تطبيق الموظفين برمز، ويرى كل منهم شاشة عمله فقط. رمز مشروعك: <b className="num" dir="ltr">{proj}</b></>}>
        <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'add' })}><UserPlus size={16} /> موظف جديد</button>
      </PageHead>
      {!rows.length ? (
        <section className="card codes-empty">
          <Users size={28} aria-hidden="true" />
          <h3>لا يوجد موظفون بالرمز بعد</h3>
          <p className="muted">أضف الكرسون أو عامل الأراكيل أو المطبخ، ثم أرسل له رمزه بالواتساب أو اجعله يمسح رمز QR.</p>
          <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'add' })}><UserPlus size={16} /> موظف جديد</button>
        </section>
      ) : (
        <section className="section">
          <h3>الموظفون ({rows.length}) · برمز فعّال: {on}</h3>
          <div className="card-grid">
            {rows.map((r) => {
              const Icon = r.kind ? ICON[r.kind] : KeyRound;
              return (
                <article key={r.id} className="card staff-card">
                  <header><b><Icon size={16} aria-hidden="true" /> {r.name}</b>
                    <span className={`badge ${r.on ? 'is-ok' : 'is-warn'}`}>{r.on && r.kind ? PIN_KINDS[r.kind] : 'بلا رمز'}</span></header>
                  {r.job && <p className="muted small">{r.job}</p>}
                  {r.phone && <p className="muted small num" style={{ textAlign: 'end' }} dir="ltr">{r.phone}</p>}
                  {r.email && <p className="muted small"><MailCheck size={13} aria-hidden="true" /> سجّل بريده وكلمة مروره</p>}
                  <div className="row row-start">
                    <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'pin', r })}><KeyRound size={14} /> {r.on ? 'رمز جديد' : 'توليد رمز'}</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => stop(r)}><UserMinus size={14} /> إيقاف</button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <p className="muted small">الرمز يظهر مرة واحدة عند توليده. إن نسيه الموظف فولّد له رمزاً جديداً، فيتوقف القديم فوراً.</p>
      {modal?.k === 'add' && <AddCodeForm onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'pin' && <PinForm emp={modal.r} has={modal.r.on ? modal.r.kind ?? undefined : undefined} onClose={() => setModal(null)} onDone={load} />}
    </div>
  );
}
