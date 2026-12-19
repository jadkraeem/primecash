// =========================================================
// «الفريق» (المالك والمدير) — تطبيق العمال الموحّد (pv_0077):
// - دعوة موظف: الاسم والدور والعمل والأدوات المسموحة وجدول الدوام والقفل خارج الدوام ← رمز لمرة واحدة (48 ساعة) + QR.
// - قائمة الفريق: بحث وتصفية بالحالة، تعديل، سماح مؤقت، إيقاف وإعادة، تجربة الإشعار.
// - سجل الحضور والانصراف مع ساعات العمل والتأخر.
// القفل الحقيقي في القاعدة: member_role و has_module و hall_kind تحترم الأدوات والدوام والإيقاف.
// =========================================================
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BellRing, CalendarClock, Clock, Download, Pause, Pencil, Play, Search, Timer, Trash2, UserPlus, Users } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { addDays, downloadCSV, fmtD, today } from '../lib/dates';
import { toolsFor } from '../lib/tools';
import { CALL_KINDS, DAYS, defaultCalls, fmtTime, HALL_CALL_ROLES, inviteUrl, isPanelRole, minutesText, scheduleText, TEAM_ROLE, TEAM_ROLE_HINT, WEEK, type CallKind, type Schedule, type TeamRole } from '../lib/team';
import { useBusiness } from '../session/session';
import { InstallNote, INSTALL_STEPS, QrImage, SendRow } from '../ui/StaffApp';
import { Modal, useDialogs } from '../ui/dialog';
import { PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { TeamDoor } from './TeamDoor';
import { TeamShifts } from './TeamShifts';
import { syncExternal } from '../lib/external';

interface Person {
  user_id: string; name: string; role: TeamRole | 'owner'; phone: string | null; email: string | null; job: string | null;
  tools: string[] | null; calls: CallKind[] | null; schedule: Schedule; enforce: boolean; override_until: string | null; suspended: boolean;
  on_duty: boolean; clocked_in: string | null; last_seen: string | null; since: string; devices: number; push_seen: string | null;
  team: boolean; mine: boolean; can_edit: boolean;
}
interface Invite { id: number; name: string; role: TeamRole; job: string | null; expires_at: string }
interface Access { name: string; role: TeamRole; job: string; tools: string[] | null; calls: CallKind[] | null; schedule: Schedule; enforce: boolean }
type Status = 'all' | 'working' | 'off' | 'suspended';

const fmtDay = (ts: string) => fmtD(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date(ts)), { weekday: 'short', day: 'numeric', month: 'short' });

/** الأدوار المتاحة: العمال (الصالة إن كان للنشاط طاولات وطلبات، والمطبخ، والمجلى، والعامل)، وحسابات اللوحة (مدير، كاشير) منفصلة */
function useRoles(edit?: TeamRole) {
  const { business, profile } = useBusiness();
  const hall = profile.dineIn && !!business.modules.orders;
  const owner = business.role === 'owner';
  let workers: TeamRole[] = [...(hall ? HALL_CALL_ROLES : []), ...(profile.dineIn ? ['kitchen' as const] : []), 'dish', 'worker'];
  let panel: TeamRole[] = [...(owner ? ['manager' as const] : []), 'cashier'];
  if (edit) {
    // التعديل لا يخلط بين حساب (مدير، كاشير، مطبخ) وعامل
    const acc = isPanelRole(edit);
    workers = workers.filter((r) => isPanelRole(r) === acc);
    panel = panel.filter((r) => isPanelRole(r) === acc);
  }
  return { workers, panel, calls: hall };
}

/** نموذج الصلاحيات المشترك بين الدعوة والتعديل */
function AccessForm({ init, edit, busy, err, submitLabel, onSubmit }: { init: Access; edit?: boolean; busy: boolean; err: string; submitLabel: string; onSubmit: (a: Access) => void }) {
  const { business, profile } = useBusiness();
  const { workers, panel, calls: hasCalls } = useRoles(edit ? init.role : undefined);
  const [a, setA] = useState<Access>(init);
  const [showPanel, setShowPanel] = useState(!workers.includes(init.role) && panel.includes(init.role));
  const worker = !isPanelRole(a.role);
  const myCalls = new Set(a.calls ?? defaultCalls(a.role));
  const toggleCall = (k: CallKind) => { const s = new Set(myCalls); if (s.has(k)) s.delete(k); else s.add(k); set({ calls: CALL_KINDS.map(([c]) => c).filter((c) => s.has(c)) }); };
  const [all, setAll] = useState(init.tools === null);
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('17:00');
  // أدوات الدور المتاحة في اشتراك هذا النشاط (المساعدة متاحة دائماً)
  const avail = useMemo(() => (isPanelRole(a.role) && a.role !== 'kitchen'
    ? toolsFor({ ...business, role: a.role, tools: null }, profile).filter((t) => t.id !== 'help' && t.id !== 'settings')
    : []), [a.role, business, profile]);
  const sel = new Set(a.tools ?? avail.map((t) => t.id));
  const set = (p: Partial<Access>) => setA((x) => ({ ...x, ...p }));
  const toggleTool = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); set({ tools: [...s] }); };
  const day = (d: number) => a.schedule[d]?.[0];
  const setDay = (d: number, v: [string, string] | null) => { const s = { ...a.schedule }; if (v) s[d] = [v]; else delete s[d]; set({ schedule: s }); };
  const days = WEEK.filter((d) => day(d));

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit({ ...a, tools: isPanelRole(a.role) && a.role !== 'kitchen' && !all ? [...sel] : null, calls: worker ? a.calls : null });
  }
  return (
    <form className="form" onSubmit={submit} noValidate>
      {!edit && <label className="field"><span>اسم الموظف</span><input className="input" maxLength={40} value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="مثلاً: سامر" autoFocus /></label>}
      {workers.length > 0 && (
        <div className="field"><span>عمل الموظف</span>
          <div className="role-pick" role="radiogroup" aria-label="عمل الموظف">
            {workers.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={a.role === r} className={`role-opt${a.role === r ? ' is-on' : ''}`} onClick={() => set({ role: r, tools: null, calls: null })}>
                <b>{TEAM_ROLE[r]}</b><small className="muted">{TEAM_ROLE_HINT[r]}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {panel.length > 0 && (showPanel || !workers.length ? (
        <div className="field"><span>حساب لوحة (يعمل على شاشة البيع والإدارة)</span>
          <div className="role-pick" role="radiogroup" aria-label="حساب لوحة">
            {panel.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={a.role === r} className={`role-opt${a.role === r ? ' is-on' : ''}`} onClick={() => set({ role: r, tools: null, calls: null })}>
                <b>{TEAM_ROLE[r]}</b><small className="muted">{TEAM_ROLE_HINT[r]}</small>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button className="btn btn-ghost btn-sm role-more" type="button" onClick={() => setShowPanel(true)}>إضافة حساب لوحة بدلاً من عامل (مدير أو كاشير)</button>
      ))}

      {worker && hasCalls && (
        <fieldset className="field tool-pick">
          <legend>النداءات التي تصله من الطاولات</legend>
          <div className="tool-grid">
            {CALL_KINDS.map(([k, label]) => (
              <label key={k} className={`tool-chip${myCalls.has(k) ? ' is-on' : ''}`}>
                <input type="checkbox" checked={myCalls.has(k)} onChange={() => toggleCall(k)} /> <span>{label}</span>
              </label>
            ))}
          </div>
          <small className="muted">{a.calls === null ? `الافتراضي لدور ${TEAM_ROLE[a.role]}. غيّره كما تشاء.` : 'اختيارك الخاص لهذا الموظف.'}{!myCalls.size && ' لن تصله نداءات: يعمل بالدوام والإشعارات فقط.'}</small>
        </fieldset>
      )}
      <label className="field"><span>المسمى الوظيفي (اختياري)</span><input className="input" maxLength={40} value={a.job} onChange={(e) => set({ job: e.target.value })} placeholder="مثلاً: كاشير الوردية المسائية" /></label>

      {avail.length > 0 && (
        <fieldset className="field tool-pick">
          <legend>الأدوات المسموحة</legend>
          <label className="switch-row"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); if (!e.target.checked && a.tools === null) set({ tools: avail.map((t) => t.id) }); }} />
            <span><b>{`كل أدوات دور ${TEAM_ROLE[a.role]}`}</b><small className="muted">ألغِ التحديد لتختار الأدوات واحدة واحدة.</small></span></label>
          {!all && (
            <div className="tool-grid">
              {avail.map((t) => { const Icon = t.icon; return (
                <label key={t.id} className={`tool-chip${sel.has(t.id) ? ' is-on' : ''}`}>
                  <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggleTool(t.id)} />
                  <Icon size={15} aria-hidden /> <span>{t.label(profile)}</span>
                </label>
              ); })}
            </div>
          )}
        </fieldset>
      )}

      <fieldset className="field team-sched">
        <legend>أوقات الدوام (اختياري)</legend>
        <div className="sched-fill">
          <span className="muted small">وقت واحد للأيام المختارة:</span>
          <input className="input num" type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="بداية الدوام" />
          <span aria-hidden>–</span>
          <input className="input num" type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label="نهاية الدوام" />
          <button className="btn btn-sm" type="button" disabled={!from || !to || from === to}
            onClick={() => { const s: Schedule = {}; (days.length ? days : WEEK.filter((d) => d !== 5)).forEach((d) => { s[d] = [[from, to]]; }); set({ schedule: s }); }}>
            تطبيق
          </button>
        </div>
        <div className="sched-days">
          {WEEK.map((d) => { const v = day(d); return (
            <div key={d} className={`sched-day${v ? ' is-on' : ''}`}>
              <label className="check"><input type="checkbox" checked={!!v} onChange={(e) => setDay(d, e.target.checked ? [from, to] : null)} /> {DAYS[d]}</label>
              {v && <>
                <input className="input num" type="time" value={v[0]} onChange={(e) => setDay(d, [e.target.value, v[1]])} aria-label={`بداية ${DAYS[d]}`} />
                <span aria-hidden>–</span>
                <input className="input num" type="time" value={v[1]} onChange={(e) => setDay(d, [v[0], e.target.value])} aria-label={`نهاية ${DAYS[d]}`} />
              </>}
            </div>
          ); })}
        </div>
        <p className="muted small">نهاية قبل البداية تعني دواماً بعد منتصف الليل (مثل 18:00 – 02:00). يصلك تنبيه إن لم يبدأ الموظف دوامه بعد 10 دقائق من موعده.</p>
        <label className="switch-row"><input type="checkbox" checked={a.enforce} disabled={!days.length} onChange={(e) => set({ enforce: e.target.checked })} />
          <span><b>قفل الأدوات خارج الدوام</b><small className="muted">تُفتح قبل الموعد بنصف ساعة وتُقفل بعد نهايته بنصف ساعة، ولا تصله إشعارات العمل خارج دوامه. يمكنك السماح له مؤقتاً متى شئت.</small></span></label>
      </fieldset>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : submitLabel}</button>
    </form>
  );
}

function InviteModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [out, setOut] = useState<{ code: string; name: string; role: TeamRole; expires_at: string } | null>(null);
  async function create(a: Access) {
    if (a.name.trim().length < 2) { setErr('اكتب اسم الموظف.'); return; }
    if (a.enforce && !Object.keys(a.schedule).length) { setErr('حدد أيام الدوام قبل تفعيل القفل.'); return; }
    if (a.tools && !a.tools.length) { setErr('اختر أداة واحدة على الأقل، أو فعّل «كل الأدوات».'); return; }
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc('team_invite_create', { p_cafe: business.id, p_name: a.name.trim(), p_role: a.role, p_job: a.job.trim(), p_tools: a.tools, p_schedule: a.schedule, p_enforce: a.enforce });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const d = data as { id: number; code: string; expires_at: string };
    if (a.calls !== null) await sb.rpc('team_invite_calls', { p_cafe: business.id, p_id: d.id, p_calls: a.calls });
    setOut({ ...d, name: a.name.trim(), role: a.role }); onDone();
  }
  if (out) {
    const url = inviteUrl(out.code);
    const msg = `أهلاً ${out.name}، هذه دعوتك للعمل في «${business.name}» (${TEAM_ROLE[out.role]}).\nرمز الدعوة: ${out.code}\n\n1) افتح الرابط وثبّت تطبيق العمال: ${url}\n2) اكتب اسمك ورقم جوالك أو بريدك، واختر رمزاً سرياً تدخل به بعد ذلك (تراه الإدارة).\n3) فعّل الإشعارات لتصلك أعمالك والتطبيق مغلق.\n\nالرمز لمرة واحدة وصالح 48 ساعة.\n${INSTALL_STEPS}`;
    return (
      <Modal title="دعوة الموظف جاهزة" onClose={onClose}>
        <div className="form">
          <p className="muted">رمز دعوة {out.name} ({TEAM_ROLE[out.role]}):</p>
          <p className="pin-big num" dir="ltr">{out.code}</p>
          <p className="banner is-warn small">الرمز لمرة واحدة ويصلح حتى {fmtDay(out.expires_at)} {fmtTime(out.expires_at)}. يظهر الآن فقط: أرسله قبل الإغلاق.</p>
          <div className="staff-qr-box"><QrImage text={url} size={180} label={`رمز QR لدعوة ${out.name}`} /><InstallNote /></div>
          <SendRow text={msg} onDone={onClose} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="دعوة موظف" onClose={onClose} wide>
      <AccessForm init={{ name: '', role: 'worker', job: '', tools: null, calls: null, schedule: {}, enforce: false }} busy={busy} err={err} submitLabel="إنشاء رمز الدعوة" onSubmit={create} />
    </Modal>
  );
}

function EditModal({ p, onClose, onDone }: { p: Person; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save(a: Access) {
    if (a.enforce && !Object.keys(a.schedule).length) { setErr('حدد أيام الدوام قبل تفعيل القفل.'); return; }
    if (a.tools && !a.tools.length) { setErr('اختر أداة واحدة على الأقل، أو فعّل «كل الأدوات».'); return; }
    setBusy(true); setErr('');
    const { error } = await sb.rpc('team_save', { p_cafe: business.id, p_user: p.user_id, p_role: a.role, p_job: a.job.trim(), p_tools: a.tools, p_schedule: a.schedule, p_enforce: a.enforce });
    const e2 = !error && !isPanelRole(a.role) ? (await sb.rpc('team_calls_set', { p_cafe: business.id, p_user: p.user_id, p_calls: a.calls })).error : null;
    setBusy(false);
    if (error || e2) { setErr(errText((error || e2)!)); return; }
    onDone();
  }
  return (
    <Modal title={`تعديل ${p.name}`} onClose={onClose} wide>
      <AccessForm edit init={{ name: p.name, role: p.role as TeamRole, job: p.job || '', tools: p.tools, calls: p.calls ?? null, schedule: p.schedule || {}, enforce: p.enforce }}
        busy={busy} err={err} submitLabel="حفظ" onSubmit={save} />
    </Modal>
  );
}

function OverrideModal({ p, onClose, onDone }: { p: Person; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(h: number) {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('team_override', { p_cafe: business.id, p_user: p.user_id, p_hours: h });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(h ? `سُمح لـ${p.name} بالعمل ${h === 1 ? 'ساعة' : `${h} ساعات`}، ووصله إشعار` : 'أُلغي السماح المؤقت');
  }
  return (
    <Modal title={`سماح مؤقت لـ${p.name}`} onClose={onClose}>
      <div className="form">
        <p className="muted">تُفتح أدواته الآن ولو كان خارج دوامه، ثم تُقفل وحدها بعد المدة.</p>
        <div className="row row-start">{[1, 2, 4, 8, 12].map((h) => <button key={h} className="btn" type="button" disabled={busy} onClick={() => go(h)}>{h === 1 ? 'ساعة' : `${h} ساعات`}</button>)}</div>
        {p.override_until && <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => go(0)}>إلغاء السماح الحالي (حتى {fmtTime(p.override_until)})</button>}
        {err && <p className="form-error" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

function statusOf(p: Person): Status {
  if (p.suspended) return 'suspended';
  if (p.clocked_in) return 'working';
  return p.on_duty ? 'all' : 'off';
}

function PersonCard({ p, onEdit, onOverride, onChanged }: { p: Person; onEdit: () => void; onOverride: () => void; onChanged: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true);
    const { data, error } = await sb.rpc('team_push_test', { p_cafe: business.id, p_user: p.user_id });
    setBusy(false);
    if (error) { toast(errText(error), true); return; }
    toast((data as { devices: number }).devices ? `أُرسل إشعار تجربة إلى ${p.name}. اسأله هل وصله.` : `${p.name} لم يفعّل الإشعارات بعد على أي جهاز.`, !(data as { devices: number }).devices);
  }
  async function suspend() {
    const on = !p.suspended;
    if (on && !await dialogs.confirm(`إيقاف ${p.name}؟ تُقفل أدواته فوراً ويخرج من أجهزته وتتوقف إشعاراته، وتبقى بياناته وسجله محفوظة. يمكنك إعادته متى شئت.`, { ok: 'إيقاف' })) return;
    setBusy(true);
    const { error } = await sb.rpc('team_suspend', { p_cafe: business.id, p_user: p.user_id, p_on: on });
    if (!error && on && business.external) await syncExternal(business.external, p.user_id).catch((e: Error) => toast(`أُوقف هنا، لكن تعذّر إيقافه في المشروع: ${e.message}`, true));
    setBusy(false);
    if (error) toast(errText(error), true); else { toast(on ? `أُوقف ${p.name}` : `أُعيد ${p.name}`); onChanged(); }
  }
  async function remove() {
    if (!await dialogs.confirm(`إزالة ${p.name} من الفريق؟ يخرج من أجهزته وتُحذف صلاحياته، ويبقى سجل حضوره في التقارير. للعودة يحتاج دعوة جديدة.`, { ok: 'إزالة' })) return;
    setBusy(true);
    const { error } = await sb.rpc('team_remove', { p_cafe: business.id, p_user: p.user_id });
    if (!error && business.external) await syncExternal(business.external, p.user_id).catch((e: Error) => toast(`أُزيل هنا، لكن تعذّر إيقافه في المشروع: ${e.message}`, true));
    setBusy(false);
    if (error) toast(errText(error), true); else { toast(`أُزيل ${p.name} من الفريق`); onChanged(); }
  }
  const st = statusOf(p);
  return (
    <article className={`card staff-card team-card${p.suspended ? ' is-off' : ''}`}>
      <header>
        <b>{p.name || p.email || TEAM_ROLE[p.role]}{p.mine && <small className="muted"> (أنت)</small>}</b>
        <span className={`badge ${p.role === 'owner' ? 'is-gold' : p.role === 'manager' ? 'is-ok' : ''}`}>{TEAM_ROLE[p.role]}</span>
      </header>
      {p.job && <p className="muted small">{p.job}</p>}
      <div className="team-state">
        {st === 'suspended' && <span className="badge is-bad">موقوف</span>}
        {st === 'working' && <span className="badge is-ok"><Clock size={12} aria-hidden /> يعمل منذ {fmtTime(p.clocked_in!)}</span>}
        {st === 'off' && <span className="badge is-warn">خارج الدوام</span>}
        {p.override_until && <span className="badge is-gold">سماح حتى {fmtTime(p.override_until)}</span>}
        {p.role !== 'owner' && <span className={`badge ${p.devices ? 'is-ok' : 'is-warn'}`}><BellRing size={12} aria-hidden /> {p.devices ? `الإشعارات على ${p.devices === 1 ? 'جهاز' : `${p.devices} أجهزة`}` : 'الإشعارات غير مفعّلة'}</span>}
      </div>
      {(p.phone || p.email) && <p className="muted small num" dir="ltr" style={{ textAlign: 'end' }}>{p.phone ? `+${p.phone}` : p.email}</p>}
      {p.role !== 'owner' && <p className="muted small"><CalendarClock size={13} aria-hidden /> {scheduleText(p.schedule)}{p.enforce ? ' · مقفل خارج الدوام' : ''}</p>}
      {p.tools && <p className="muted small">أدوات مختارة: {p.tools.length}</p>}
      {!p.team && p.role !== 'owner' && <p className="muted small">حساب قديم: يدخل بالبريد أو برمز المشروع.</p>}
      {p.last_seen && <p className="muted small">آخر دخول: {fmtDay(p.last_seen)} {fmtTime(p.last_seen)}</p>}
      {p.can_edit && (
        <div className="row row-start">
          <button className="btn btn-sm" type="button" disabled={busy} onClick={onEdit}><Pencil size={14} /> تعديل</button>
          <button className="btn btn-sm btn-ghost" type="button" disabled={busy} onClick={test}><BellRing size={14} /> تجربة إشعار</button>
          {p.enforce && !p.suspended && <button className="btn btn-sm btn-ghost" type="button" disabled={busy} onClick={onOverride}><Timer size={14} /> سماح مؤقت</button>}
          <button className="btn btn-sm btn-ghost" type="button" disabled={busy} onClick={suspend}>{p.suspended ? <><Play size={14} /> إعادة</> : <><Pause size={14} /> إيقاف</>}</button>
          <button className="btn btn-sm btn-ghost is-danger" type="button" disabled={busy} onClick={remove}><Trash2 size={14} /> إزالة</button>
        </div>
      )}
    </article>
  );
}

interface Att { id: number; user_id: string; name: string; in_at: string; out_at: string | null; late_min: number; minutes: number }

function Attendance() {
  const { business } = useBusiness();
  const [from, setFrom] = useState(() => addDays(today(), -6));
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<Att[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setRows(null); setErr('');
    const { data, error } = await sb.rpc('team_attendance_list', { p_cafe: business.id, p_from: from, p_to: to });
    if (error) setErr(errText(error)); else setRows(data as Att[]);
  }, [business.id, from, to]);
  useEffect(() => { load(); }, [load]);
  const sums = useMemo(() => {
    const m = new Map<string, { name: string; minutes: number; days: number; late: number }>();
    for (const r of rows || []) {
      const s = m.get(r.user_id) || { name: r.name, minutes: 0, days: 0, late: 0 };
      s.minutes += r.minutes; s.days += 1; if (r.late_min >= 10) s.late += 1;
      m.set(r.user_id, s);
    }
    return [...m.values()].sort((a, b) => b.minutes - a.minutes);
  }, [rows]);
  return (
    <section className="section">
      <div className="row row-start team-range">
        <label className="field"><span>من</span><input className="input num" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>إلى</span><input className="input num" type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label>
        {rows && rows.length > 0 && <button className="btn btn-sm" type="button" onClick={() => downloadCSV(`حضور-${from}-${to}`, [['الموظف', 'اليوم', 'البدء', 'الإنهاء', 'المدة بالدقائق', 'التأخر بالدقائق'], ...rows.map((r) => [r.name, fmtDay(r.in_at), fmtTime(r.in_at), r.out_at ? fmtTime(r.out_at) : 'لم ينهِ', r.minutes, r.late_min])])}><Download size={14} /> تنزيل</button>}
      </div>
      {err ? <p className="form-error">{err}</p> : !rows ? <Spinner /> : !rows.length ? <p className="muted">لا يوجد حضور مسجّل في هذه المدة.</p> : (
        <>
          <div className="card-grid">
            {sums.map((s) => (
              <article key={s.name} className="card staff-card"><header><b>{s.name}</b><span className="badge num">{minutesText(s.minutes)}</span></header>
                <p className="muted small">{s.days} {s.days === 1 ? 'يوم' : 'أيام'} · تأخر {s.late} {s.late === 1 ? 'مرة' : 'مرات'}</p></article>
            ))}
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>الموظف</th><th>اليوم</th><th>البدء</th><th>الإنهاء</th><th>المدة</th><th>التأخر</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}><td className="cell-title"><b>{r.name}</b></td><td data-l="اليوم">{fmtDay(r.in_at)}</td><td data-l="البدء" className="num">{fmtTime(r.in_at)}</td><td data-l="الإنهاء" className="num">{r.out_at ? fmtTime(r.out_at) : <span className="badge is-ok">يعمل الآن</span>}</td>
                  <td data-l="المدة">{minutesText(r.minutes)}</td><td data-l="التأخر">{r.late_min >= 10 ? <span className="badge is-warn">{minutesText(r.late_min)}</span> : '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default function Team() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<{ people: Person[]; invites: Invite[] } | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'people' | 'shifts' | 'attendance' | 'door'>('people');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [modal, setModal] = useState<null | { k: 'invite' } | { k: 'edit'; p: Person } | { k: 'override'; p: Person }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('team_list', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as { people: Person[]; invites: Invite[] });
  }, [business.id]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  async function revoke(i: Invite) {
    if (!await dialogs.confirm(`إلغاء دعوة ${i.name}؟ لن يعمل الرمز بعد ذلك.`, { ok: 'إلغاء الدعوة' })) return;
    const { error: e } = await sb.rpc('team_invite_revoke', { p_cafe: business.id, p_id: i.id });
    if (e) toast(errText(e), true); else { toast('أُلغيت الدعوة'); load(); }
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const words = q.trim().toLowerCase();
  const shown = data.people.filter((p) => (status === 'all' || statusOf(p) === status)
    && (!words || `${p.name} ${p.job || ''} ${p.phone || ''} ${p.email || ''} ${TEAM_ROLE[p.role]}`.toLowerCase().includes(words)));
  const count = (s: Status) => data.people.filter((p) => statusOf(p) === s).length;
  return (
    <div>
      <PageHead title="الفريق" sub="ادعُ موظفيك إلى تطبيق العمال، وحدد لكل منهم دوره وأدواته وأوقات دوامه. الدعوة لمرة واحدة وتصلح 48 ساعة.">
        <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'invite' })}><UserPlus size={16} /> دعوة موظف</button>
      </PageHead>
      <Seg label="القسم" value={tab} onChange={setTab} options={[['people', `الفريق (${data.people.length})`], ['shifts', 'الورديات'], ['attendance', 'الحضور والانصراف'], ...(business.role === 'owner' ? [['door', 'الدخول والإشعارات'] as ['door', string]] : [])]} />
      {tab === 'door' ? <TeamDoor /> : tab === 'attendance' ? <Attendance /> : tab === 'shifts' ? <TeamShifts people={data.people} onSaved={load} /> : (
        <>
          <div className="row row-start team-filter">
            <label className="input-icon"><Search size={16} aria-hidden /><input className="input" type="search" placeholder="ابحث بالاسم أو الرقم أو العمل" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث في الفريق" /></label>
            <Seg label="الحالة" value={status} onChange={setStatus} options={[['all', 'الكل'], ['working', `يعمل الآن (${count('working')})`], ['off', `خارج الدوام (${count('off')})`], ['suspended', `موقوف (${count('suspended')})`]]} />
          </div>
          {!shown.length ? (
            <section className="card codes-empty"><Users size={28} aria-hidden /><h3>{data.people.length > 1 ? 'لا نتائج' : 'لا يوجد موظفون بعد'}</h3>
              <p className="muted">ادعُ موظفك برمز يصله بالواتساب أو يمسحه من رمز QR.</p></section>
          ) : (
            <div className="card-grid">
              {shown.map((p) => <PersonCard key={p.user_id} p={p} onEdit={() => setModal({ k: 'edit', p })} onOverride={() => setModal({ k: 'override', p })} onChanged={load} />)}
            </div>
          )}
          {data.invites.length > 0 && (
            <section className="section">
              <h3>دعوات لم تُستعمل بعد ({data.invites.length})</h3>
              <div className="card-grid">
                {data.invites.map((i) => (
                  <article key={i.id} className="card staff-card">
                    <header><b>{i.name}</b><span className="badge">{TEAM_ROLE[i.role]}</span></header>
                    {i.job && <p className="muted small">{i.job}</p>}
                    <p className="muted small">تنتهي {fmtDay(i.expires_at)} {fmtTime(i.expires_at)}</p>
                    <div className="row row-start"><button className="btn btn-ghost btn-sm" type="button" onClick={() => revoke(i)}>إلغاء الدعوة</button></div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {modal?.k === 'invite' && <InviteModal onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'edit' && <EditModal p={modal.p} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('حُفظت صلاحيات الموظف'); load(); }} />}
      {modal?.k === 'override' && <OverrideModal p={modal.p} onClose={() => setModal(null)} onDone={(m) => { setModal(null); toast(m); load(); }} />}
    </div>
  );
}
