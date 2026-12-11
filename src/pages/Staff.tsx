// =========================================================
// «الموظفون» (للمالك): لكل موظف حساب خاص ودور (مدير، كاشير، مطبخ).
// المالك ينشئ «رمز موظف» ويرسله؛ الموظف يفتح الرابط وينشئ حسابه. الصلاحيات في القاعدة (pv_0007).
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, Pencil, Send, UserPlus, UserX } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_APP } from '../lib/config';
import { dayOf, fmtD } from '../lib/dates';
import { useBusiness } from '../session/session';
import { ROLE_LABEL, type Role } from '../session/types';
import { profileOf } from '../business/profiles';
import { Modal, useDialogs } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Member { user_id: string; name: string; email: string; role: Role; since: string; me?: boolean }
interface Invite { id: number; name: string; role: Role; expires_at: string }
type StaffRole = 'manager' | 'cashier' | 'kitchen';
const BADGE: Record<Role, string> = { owner: 'is-gold', manager: 'is-ok', cashier: 'is-warn', kitchen: '' };
const day = (d: string) => fmtD(dayOf(d), { day: 'numeric', month: 'long', year: 'numeric' });

function RolePick({ value, onChange, dineIn }: { value: StaffRole; onChange: (r: StaffRole) => void; dineIn: boolean }) {
  const roles: Array<[StaffRole, string, string]> = [
    ['manager', 'مدير', 'كل الأدوات: الأصناف والبيع والصندوق والتقارير والإعدادات، عدا إدارة الموظفين.'],
    ['cashier', 'كاشير', 'البيع والدفع والصندوق والمصاريف، ويستطيع تحديد الصنف «نفد».'],
    ...(dineIn ? [['kitchen', 'مطبخ', 'شاشة المطبخ، ويستطيع تحديد الصنف «نفد».'] as [StaffRole, string, string]] : []),
  ];
  return (
    <div className="role-pick" role="radiogroup" aria-label="الدور">
      {roles.map(([k, l, d]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={`role-opt${value === k ? ' is-on' : ''}`} onClick={() => onChange(k)}>
          <b>{l}</b><small className="muted">{d}</small>
        </button>
      ))}
    </div>
  );
}

function InviteForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const dineIn = profileOf(business.kind).dineIn;
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [inv, setInv] = useState<{ name: string; role: Role; code: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { setErr('اكتب اسم الموظف.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('staff_invite_create', { p_cafe: business.id, p_name: name.trim(), p_role: role });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setInv(data as { name: string; role: Role; code: string }); onDone();
  }
  if (inv) {
    const msg = `أهلاً ${inv.name}، هذا رمز حسابك في «${business.name}» (${ROLE_LABEL[inv.role]}):\n${inv.code}\n\nافتح الرابط: ${PRIMEVIEW_APP}?staff=1\nأدخل الرمز وأنشئ حسابك ببريدك الإلكتروني وكلمة مرور. الرمز صالح 7 أيام ولمرة واحدة.`;
    return (
      <Modal title="رمز الموظف" onClose={onClose}>
        <div className="form">
          <p className="muted">رمز {inv.name} ({ROLE_LABEL[inv.role]}):</p>
          <p className="pin-big num">{inv.code}</p>
          <p className="banner is-warn">يظهر الرمز الآن مرة واحدة فقط. انسخه أو أرسله إلى الموظف قبل الإغلاق.</p>
          <div className="row row-start">
            <button className="btn btn-primary" type="button" onClick={async () => { try { await navigator.clipboard.writeText(msg); toast('نُسخت الرسالة ✓'); } catch { toast('انسخ الرمز يدوياً', true); } }}><Copy size={16} /> نسخ الرسالة</button>
            <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener"><Send size={16} /> واتساب</a>
            <button className="btn btn-ghost" type="button" onClick={onClose}>تم</button>
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="موظف جديد" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>اسم الموظف</span><input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: سامر" autoFocus /></label>
        <div className="field"><span>الدور</span><RolePick value={role} onChange={setRole} dineIn={dineIn} /></div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء الرمز'}</button>
      </form>
    </Modal>
  );
}

function EditForm({ m, onClose, onDone }: { m: Member; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const owner = m.role === 'owner';
  const [name, setName] = useState(m.name || '');
  const [role, setRole] = useState<StaffRole>(owner ? 'manager' : (m.role as StaffRole));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await sb.rpc('staff_update', { p_cafe: business.id, p_user: m.user_id, p_name: name.trim(), p_role: owner ? 'owner' : role });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone();
  }
  return (
    <Modal title={owner ? 'تعديل اسمي' : `تعديل ${m.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>الاسم</span><input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {!owner && <div className="field"><span>الدور</span><RolePick value={role} onChange={setRole} dineIn={profileOf(business.kind).dineIn || m.role === 'kitchen'} /></div>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

export default function Staff() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<{ members: Member[]; invites: Invite[] } | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<null | { k: 'invite' } | { k: 'edit'; m: Member }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('staff_list', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as { members: Member[]; invites: Invite[] });
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  async function remove(m: Member) {
    if (!await dialogs.confirm(`إزالة ${m.name || m.email} من الفريق؟ يتوقف دخوله فوراً، وتبقى عملياته القديمة محفوظة.`, { ok: 'إزالة' })) return;
    const { error: e } = await sb.rpc('staff_remove', { p_cafe: business.id, p_user: m.user_id });
    if (e) toast(errText(e), true); else { toast('أُزيل الموظف'); load(); }
  }
  async function revoke(i: Invite) {
    if (!await dialogs.confirm(`إلغاء رمز ${i.name}؟ لن يعمل بعد ذلك.`, { ok: 'إلغاء الرمز' })) return;
    const { error: e } = await sb.rpc('staff_invite_revoke', { p_cafe: business.id, p_id: i.id });
    if (e) toast(errText(e), true); else { toast('أُلغي الرمز'); load(); }
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  return (
    <div>
      <PageHead title="الموظفون" sub="لكل موظف حساب خاص ببريده وكلمة مروره، ولا يرى إلا أدوات دوره. أنشئ «رمز موظف» وأرسله إليه، فينشئ حسابه بنفسه.">
        <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'invite' })}><UserPlus size={16} /> موظف جديد</button>
      </PageHead>
      <section className="section">
        <h3>الفريق ({data.members.length})</h3>
        <div className="card-grid">
          {data.members.map((m) => (
            <article key={m.user_id} className="card staff-card">
              <header><b>{m.name || m.email.split('@')[0]}{m.me && <small className="muted"> (أنت)</small>}</b><span className={`badge ${BADGE[m.role]}`}>{ROLE_LABEL[m.role]}</span></header>
              <p className="muted small num" style={{ textAlign: 'end' }}>{m.email}</p>
              <p className="muted small">منذ {day(m.since)}</p>
              <div className="row row-start">
                <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'edit', m })}><Pencil size={14} /> {m.role === 'owner' ? 'تعديل اسمي' : 'تعديل'}</button>
                {m.role !== 'owner' && <button className="btn btn-ghost btn-sm" type="button" onClick={() => remove(m)}><UserX size={14} /> إزالة</button>}
              </div>
            </article>
          ))}
        </div>
      </section>
      {data.invites.length > 0 && (
        <section className="section">
          <h3>رموز لم تُفعَّل بعد</h3>
          <div className="card-grid">
            {data.invites.map((i) => (
              <article key={i.id} className="card staff-card">
                <header><b>{i.name}</b><span className={`badge ${BADGE[i.role]}`}>{ROLE_LABEL[i.role]}</span></header>
                <p className="muted small">صالح حتى {day(i.expires_at)}</p>
                <div className="row row-start"><button className="btn btn-ghost btn-sm" type="button" onClick={() => revoke(i)}>إلغاء الرمز</button></div>
              </article>
            ))}
          </div>
        </section>
      )}
      {modal?.k === 'invite' && <InviteForm onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'edit' && <EditForm m={modal.m} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('حُفظ ✓'); load(); }} />}
    </div>
  );
}
