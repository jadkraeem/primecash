// =========================================================
// «الرواتب»: الموظفون وأجورهم وموعد قبضهم (يومي، أسبوعي، شهري)، والسلف والمكافآت والخصومات.
// المالك: يضيف ويعدّل ويحذف، ويسجّل كل الأنواع، ويلغي الدفعات، ويرى الأشهر السابقة، ويعطي رموز الدخول.
// المدير والكاشير: يسجّلان «راتب» و«سلفة» للفترة الحالية فقط. الحساب والصلاحيات في القاعدة.
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, Download, KeyRound, Pencil, Plus, Shuffle, Trash2, Wallet } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { APP_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/config';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { addDays, dayOf, daysBetween, downloadCSV, fmtD } from '../lib/dates';
import { useLatest } from '../lib/live';
import { useBusiness } from '../session/session';
import { ROLE_LABEL, type Role } from '../session/types';
import { InstallNote, INSTALL_STEPS, QrImage, SendRow } from '../ui/StaffApp';
import { projectCode } from '../lib/pin';
import { Modal, useDialogs } from '../ui/dialog';
import { Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Period = 'daily' | 'weekly' | 'monthly';
type PayKind = 'salary' | 'advance' | 'bonus' | 'deduction';
type PinKind = 'kitchen' | 'waiter' | 'charcoal' | 'hall';
interface Emp {
  id: number; name: string; job: string | null; phone: string | null; shift_hours: string | null; hired_at: string | null; note: string | null;
  pay_period: Period; pay_day: number; salary: number; active: boolean; member_user_id: string | null; member_name: string | null;
  period_start: string; due: number; left: number; advance: number; bonus: number; deduction: number; paid_salary: number;
}
interface Payment { id: number; name: string; kind: PayKind; amount: number; from_drawer: boolean; paid_at: string; by: string; note: string | null; voided_at: string | null; void_reason: string | null }
interface Data { role: Role; month: string; ref: string; today: string; shift_open: boolean; employees: Emp[]; payments: Payment[]; members: Array<{ user_id: string; name: string; role: Role }> }

const KINDS: Record<PayKind, string> = { salary: 'راتب', advance: 'سلفة', bonus: 'مكافأة', deduction: 'خصم' };
const PERIODS: Record<Period, string> = { daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري' };
const SALARY_LABEL: Record<Period, string> = { daily: 'الأجر اليومي', weekly: 'الأجر الأسبوعي', monthly: 'الراتب الشهري' };
const NOW_LABEL: Record<Period, string> = { daily: 'اليوم', weekly: 'هذا الأسبوع', monthly: 'هذا الشهر' };
const WEEKDAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];   // pay_day من 1 إلى 7
const PIN_KINDS: Record<PinKind, string> = { kitchen: 'المطبخ', waiter: 'كرسون', charcoal: 'أراكيل', hall: 'كرسون وأراكيل' };
const HINT: Record<PayKind, string> = {
  salary: 'يُسجَّل مصروفاً «رواتب» تلقائياً، وينقص الباقي.',
  advance: 'سلفة من الأجر: تُسجَّل مصروفاً، وتُخصم من الباقي لهذه الفترة.',
  bonus: 'مكافأة: تزيد المستحق، وتُسجَّل مصروفاً عند دفعها.',
  deduction: 'خصم: ينقص المستحق فقط، ولا يُسجَّل مصروفاً.',
};

/** موعد القبض للفترة التي فيها التاريخ (الأسبوع يبدأ السبت، كما في القاعدة) */
function dueDate(e: Emp, ref: string) {
  if (e.pay_period === 'daily') return ref;
  if (e.pay_period === 'weekly') return addDays(e.period_start, Math.min(Math.max(e.pay_day, 1), 7) - 1);
  const [y, m] = ref.split('-').map(Number);
  return `${ref.slice(0, 7)}-${String(Math.min(e.pay_day, new Date(y, m, 0).getDate())).padStart(2, '0')}`;
}
const monthName = (m: string) => fmtD(`${m}-15`, { month: 'long', year: 'numeric' });

// ---------- إضافة موظف أو تعديله (المالك) ----------
function EmpForm({ data, emp, jobs, onClose, onDone }: { data: Data; emp: Emp | null; jobs: string[]; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const [f, setF] = useState({
    name: emp?.name || '', job: emp?.job || '', pay_period: (emp?.pay_period || 'monthly') as Period, salary: emp ? String(emp.salary) : '',
    pay_day: emp?.pay_period === 'monthly' ? String(emp.pay_day) : '1', week_day: emp?.pay_period === 'weekly' ? emp.pay_day : 6,
    phone: emp?.phone || '', shift_hours: emp?.shift_hours || '', hired_at: emp?.hired_at || '', note: emp?.note || '',
    member: emp?.member_user_id || '', active: emp?.active ?? true,
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const free = data.members.filter((m) => m.user_id === emp?.member_user_id || !data.employees.some((x) => x.member_user_id === m.user_id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const salary = parseNumber(f.salary);
    const day = f.pay_period === 'weekly' ? Number(f.week_day) : f.pay_period === 'daily' ? 1 : parseNumber(f.pay_day);
    if (!f.name.trim()) { setErr('اكتب اسم الموظف.'); return; }
    if (salary === null) { setErr('اكتب الأجر رقماً صحيحاً.'); return; }
    if (!day || day < 1 || day > 31) { setErr('يوم القبض بين 1 و31.'); return; }
    const body = {
      name: f.name.trim(), job: f.job.trim(), pay_period: f.pay_period, salary, pay_day: day,
      phone: f.phone.trim(), shift_hours: f.shift_hours.trim(), hired_at: f.hired_at || null, note: f.note.trim(),
      member_user_id: f.member || null, ...(emp ? { active: f.active } : {}),
    };
    setBusy(true);
    const { error } = await sb.rpc('emp_save', { p_cafe: business.id, p_id: emp?.id ?? null, p_emp: body });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(emp ? 'حُفظت التعديلات ✓' : `أُضيف ${body.name} ✓`);
  }

  return (
    <Modal title={emp ? `تعديل — ${emp.name}` : 'موظف جديد'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate autoComplete="off">
        <label className="field"><span>الاسم</span><input className="input" maxLength={60} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="field"><span>الوظيفة</span><input className="input" maxLength={40} list="pc-jobs" value={f.job} onChange={(e) => set('job', e.target.value)} placeholder="مثلاً: محاسب" />
          <datalist id="pc-jobs">{jobs.map((j) => <option key={j} value={j} />)}</datalist></label>
        <div className="form-2">
          <label className="field"><span>موعد القبض</span>
            <select className="input" value={f.pay_period} onChange={(e) => set('pay_period', e.target.value as Period)}>
              {(Object.keys(PERIODS) as Period[]).map((k) => <option key={k} value={k}>{PERIODS[k]}</option>)}
            </select></label>
          <label className="field"><span>{SALARY_LABEL[f.pay_period]} (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.salary} onChange={(e) => set('salary', e.target.value)} /></label>
        </div>
        {f.pay_period === 'monthly' && <label className="field"><span>يوم القبض من كل شهر (1 – 31)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.pay_day} onChange={(e) => set('pay_day', e.target.value)} /></label>}
        {f.pay_period === 'weekly' && <label className="field"><span>يوم القبض من كل أسبوع</span>
          <select className="input" value={f.week_day} onChange={(e) => set('week_day', Number(e.target.value))}>{WEEKDAYS.map((w, i) => <option key={w} value={i + 1}>{w}</option>)}</select></label>}
        <details className="more" open={!!emp}>
          <summary>تفاصيل إضافية (اختياري)</summary>
          <div className="form">
            <label className="field"><span>رقم الجوال</span><input className="input" maxLength={20} inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
            <label className="field"><span>مواعيد الدوام</span><input className="input" maxLength={60} value={f.shift_hours} onChange={(e) => set('shift_hours', e.target.value)} placeholder="مثلاً: 9 صباحاً – 4 عصراً" /></label>
            <label className="field"><span>تاريخ بدء العمل</span><input className="input" type="date" value={f.hired_at} onChange={(e) => set('hired_at', e.target.value)} /></label>
            <label className="field"><span>ملاحظة</span><input className="input" maxLength={200} value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
            <label className="field"><span>ربطه بحساب دخول في الفريق</span>
              <select className="input" value={f.member} onChange={(e) => set('member', e.target.value)}>
                <option value="">لا يوجد</option>{free.map((x) => <option key={x.user_id} value={x.user_id}>{x.name} — {ROLE_LABEL[x.role]}</option>)}
              </select><small className="muted">الموظف الذي ليس له حساب يُضاف هنا دون حساب.</small></label>
          </div>
        </details>
        {emp && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> على رأس عمله</label>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

// ---------- دفعة ----------
function PayForm({ data, emp, isOwner, isNow, onClose, onDone }: { data: Data; emp: Emp; isOwner: boolean; isNow: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const kinds = (Object.keys(KINDS) as PayKind[]).filter((k) => isOwner || k === 'salary' || k === 'advance');
  const [kind, setKind] = useState<PayKind>(kinds[0]);
  const [amount, setAmount] = useState(emp.left > 0 ? String(emp.left) : '');
  const [note, setNote] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref] = useState(() => crypto.randomUUID());   // ضعف الاتصال: إعادة الإرسال لا تسجّل الدفعة مرتين

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = parseNumber(amount);
    if (!a || a <= 0) { setErr('اكتب المبلغ.'); return; }
    if ((kind === 'salary' || kind === 'advance') && a > emp.left) { setErr(`المبلغ أكبر من الباقي (${fmtPrice(emp.left)}). سجّل الزيادة «مكافأة».`); return; }
    setBusy(true);
    const { error } = await sb.rpc('pay_employee', { p_ref: ref, p_cafe: business.id, p_emp: emp.id, p_kind: kind, p_amount: a,
      p_from_drawer: kind !== 'deduction' && drawer, p_note: note.trim(), p_date: isNow ? null : data.ref });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(`سُجّل ${KINDS[kind]} ${emp.name}: ${fmtPrice(a)} ✓`);
  }

  return (
    <Modal title={`دفعة — ${emp.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">{PERIODS[emp.pay_period]} · {isNow ? NOW_LABEL[emp.pay_period] : monthName(data.month)} · المستحق <b className="money">{fmtPrice(emp.due)}</b> · الباقي <b className="money">{fmtPrice(emp.left)}</b></p>
        <div className="field"><span>النوع</span>
          <Seg label="نوع الدفعة" value={kind} options={kinds.map((k) => [k, KINDS[k]])} onChange={(k) => { setKind(k); setAmount(k === 'salary' && emp.left > 0 ? String(emp.left) : ''); }} /></div>
        <label className="field"><span>المبلغ (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {kind !== 'deduction' && (
          <label className="check"><input type="checkbox" checked={drawer} disabled={!data.shift_open} onChange={(e) => setDrawer(e.target.checked)} /> دُفعت من درج الوردية الحالية
            {!data.shift_open && <small className="muted"> (لا توجد وردية مفتوحة)</small>}</label>
        )}
        <p className="muted small">{HINT[kind]}</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ التسجيل…' : 'تسجيل'}</button>
      </form>
    </Modal>
  );
}

// ---------- رمز الدخول (المالك): للمطبخ وعمّال الصالة ----------
const WEAK = /^(\d)\1{5}$|^(123456|654321|012345|543210|123123|112233)$/;
function randomPin() {
  const a = new Uint32Array(1);
  let p = '';
  do { crypto.getRandomValues(a); p = String(a[0] % 1e6).padStart(6, '0'); } while (WEAK.test(p));
  return p;
}
function PinForm({ emp, has, onClose, onDone }: { emp: Emp; has: PinKind | undefined; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const dialogs = useDialogs();
  const toast = useToast();
  const kinds = (Object.keys(PIN_KINDS) as PinKind[]).filter((k) => (k === 'kitchen' ? business.modules.kitchen : business.modules.orders));
  const guess: PinKind = has || (/مطبخ|شيف/.test(emp.job || '') ? 'kitchen' : /أراكيل|فحم/.test(emp.job || '') ? 'charcoal' : 'waiter');
  const [kind, setKind] = useState<PinKind>(kinds.includes(guess) ? guess : kinds[0]);
  const [pin, setPin] = useState(randomPin);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const link = `${APP_URL}pin?c=${encodeURIComponent(business.slug)}`;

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
        <p className="muted">يدخل الموظف من رابط النشاط برمز من ٦ أرقام، دون بريد ولا كلمة مرور، ولا يرى إلا شاشة عمله.</p>
        <label className="field"><span>عمله</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as PinKind)}>
            {kinds.map((k) => <option key={k} value={k}>{PIN_KINDS[k]}{k === 'kitchen' ? ' (شاشة المطبخ)' : ' (نداءات الطاولات)'}</option>)}
          </select></label>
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

export default function Payroll() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [month, setMonth] = useState('');
  const [filter, setFilter] = useState<'all' | Period>('all');
  const [pins, setPins] = useState<Map<number, PinKind>>(new Map());
  const [modal, setModal] = useState<null | { kind: 'emp'; emp: Emp | null } | { kind: 'pay'; emp: Emp } | { kind: 'pin'; emp: Emp }>(null);
  const hasPins = !!(business.modules.orders || business.modules.kitchen) && profile.dineIn;

  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    const { data: d, error: e } = await sb.rpc('payroll', { p_cafe: business.id, p_month: month || null });
    if (!fresh()) return;
    if (e) { setError(errText(e)); return; }
    const dd = d as Data;
    setError(''); setData(dd);
    if (!month) setMonth(dd.month);
    if (dd.role === 'owner' && hasPins) {
      const { data: ps } = await sb.rpc('pin_status', { p_cafe: business.id });
      setPins(new Map(((ps || []) as Array<{ employee_id: number; kind: PinKind }>).map((p) => [p.employee_id, p.kind])));
    }
  }, [begin, business.id, month, hasPins]);
  useEffect(() => { load(); }, [load]);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;

  const isOwner = data.role === 'owner';
  const isNow = data.ref === data.today;
  const emps = data.employees;
  const live = emps.filter((e) => e.active);
  const leftOf = (p: Period) => live.filter((e) => e.pay_period === p).reduce((a, e) => a + e.left, 0);
  const soon = isNow ? live.filter((e) => e.left > 0 && daysBetween(data.today, dueDate(e, data.ref)) <= 3) : [];
  const paid = data.payments.filter((p) => !p.voided_at && (p.kind === 'salary' || p.kind === 'advance')).reduce((a, p) => a + p.amount, 0);
  const shown = emps.filter((e) => filter === 'all' || e.pay_period === filter)
    .sort((a, b) => (Number(b.active) - Number(a.active)) || (isNow ? dueDate(a, data.ref).localeCompare(dueDate(b, data.ref)) : 0) || a.name.localeCompare(b.name, 'ar'));
  const count = (p: 'all' | Period) => emps.filter((e) => p === 'all' || e.pay_period === p).length;
  const jobs = [...new Set(emps.map((e) => e.job).filter(Boolean) as string[])];

  function dueBadge(e: Emp) {
    if (!e.active) return <span className="badge">متوقف</span>;
    if (e.left <= 0) return <span className="badge is-ok">مقبوض ✓</span>;
    if (!isNow) return <span className="badge is-warn">لم يُقبض كاملاً</span>;
    const d = daysBetween(data!.today, dueDate(e, data!.ref));
    if (d < 0) return <span className="badge is-bad">متأخر {fmtNum(-d)} يوم</span>;
    if (d === 0) return <span className="badge is-warn">القبض اليوم</span>;
    return <span className={`badge${d <= 3 ? ' is-warn' : ''}`}>بعد {fmtNum(d)} يوم</span>;
  }

  async function removeEmp(e: Emp) {
    if (!await dialogs.confirm(`حذف ${e.name} من الرواتب؟ تبقى دفعاته السابقة محفوظة في السجل والمصاريف.`, { ok: 'حذف' })) return;
    const { error: er } = await sb.rpc('emp_remove', { p_cafe: business.id, p_id: e.id });
    if (er) toast(errText(er), true); else { toast(`حُذف ${e.name}`); load(); }
  }
  async function voidPay(p: Payment) {
    const why = await dialogs.reason(`إلغاء ${KINDS[p.kind]} ${p.name} (${fmtPrice(p.amount)})`, { label: 'سبب الإلغاء', ok: 'إلغاء الدفعة', danger: true,
      note: p.kind === 'deduction' ? 'يعود الخصم إلى مستحق الموظف.' : 'يُحذف مصروفها من «الصندوق»، ويعود المبلغ إلى الباقي للموظف.' });
    if (!why) return;
    const { error: er } = await sb.rpc('pay_void', { p_cafe: business.id, p_id: p.id, p_reason: why });
    if (er) toast(errText(er), true); else { toast('أُلغيت الدفعة'); load(); }
  }
  function csv() {
    downloadCSV(`دفعات-الرواتب-${data!.month}`, [
      ['الموظف', 'النوع', 'المبلغ', 'من الدرج', 'الوقت', 'سجّلها', 'ملاحظة', 'الحالة'],
      ...data!.payments.map((p) => [p.name, KINDS[p.kind], p.amount, p.from_drawer ? 'نعم' : 'لا', new Date(p.paid_at).toLocaleString('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus' }),
        p.by, p.note, p.voided_at ? `ملغاة: ${p.void_reason}` : 'فعّالة']),
    ]);
  }
  const done = (m: string) => { setModal(null); toast(m); load(); };
  const fmtPaidAt = (t: string) => `${fmtD(dayOf(t))} · ${new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: '2-digit', minute: '2-digit' }).format(new Date(t))}`;

  return (
    <div>
      <PageHead title="الرواتب" sub={isOwner ? undefined : 'تستطيع تسجيل «راتب» أو «سلفة» للفترة الحالية. المكافأة والخصم وتعديل الموظفين للمالك.'}>
        {isOwner && <>
          <input className="input input-sm" type="month" aria-label="الشهر" value={month} max={data.today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <button className="btn btn-primary" type="button" onClick={() => setModal({ kind: 'emp', emp: null })}><Plus size={16} /> موظف</button>
        </>}
      </PageHead>
      {!isNow && <p className="banner is-warn">تعرض الآن {monthName(data.month)}: الباقي محسوب حتى آخر يوم فيه.</p>}
      <div className="kpis">
        {(['daily', 'weekly', 'monthly'] as Period[]).filter((p) => live.some((e) => e.pay_period === p)).map((p) => (
          <Kpi key={p} label={`${PERIODS[p]} · الباقي ${isNow ? NOW_LABEL[p] : ''}`} value={fmtPrice(leftOf(p))} tone={leftOf(p) ? 'warn' : 'ok'} />
        ))}
        <Kpi label={`${isOwner ? `المدفوع في ${monthName(data.month)}` : 'ما سجّلتَه هذا الشهر'} (رواتب وسلف)`} value={fmtPrice(paid)} tone="ok" />
        {isNow && <Kpi label="قبضهم خلال 3 أيام أو متأخر" value={fmtNum(soon.length)} tone={soon.length ? 'bad' : undefined} />}
      </div>
      {emps.length > 0 && (
        <div className="chips filters">
          {([['all', 'الكل'], ['daily', 'يومي'], ['weekly', 'أسبوعي'], ['monthly', 'شهري']] as Array<['all' | Period, string]>).map(([k, l]) => (
            <button key={k} type="button" className={`chip${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} <span className="num">({fmtNum(count(k))})</span></button>
          ))}
        </div>
      )}
      {shown.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الموظف</th><th>الأجر</th><th>سلف</th><th>مكافأة / خصم</th><th>الباقي</th><th>موعد القبض</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>{shown.map((e) => (
            <tr key={e.id} className={e.active ? '' : 'is-off'}>
              <td className="wrap cell-title"><b>{e.name}</b><br /><small className="muted">{[e.job, e.phone, e.shift_hours].filter(Boolean).join(' · ') || '—'}</small>
                {e.member_name && <><br /><span className="badge is-ok"><KeyRound size={11} /> حساب الدخول: {e.member_name}</span></>}
                {pins.has(e.id) && <><br /><span className="badge is-gold">يدخل برمز: {PIN_KINDS[pins.get(e.id)!]}</span></>}</td>
              <td className="money" data-l="الأجر">{fmtPrice(e.salary)}<br /><small className="muted">{PERIODS[e.pay_period]}</small></td>
              <td className="money" data-l="سلف">{e.advance ? fmtPrice(e.advance) : '—'}</td>
              <td data-l="مكافأة / خصم">{e.bonus ? <span className="tone-ok num">+{fmtNum(e.bonus)} </span> : null}{e.deduction ? <span className="tone-bad num">−{fmtNum(e.deduction)}</span> : null}{!e.bonus && !e.deduction && '—'}</td>
              <td className="money" data-l="الباقي"><b>{fmtPrice(e.left)}</b>{e.paid_salary > 0 && <><br /><small className="muted">قبض {fmtPrice(e.paid_salary)}</small></>}</td>
              <td data-l="موعد القبض"><small className="muted">{fmtD(dueDate(e, data.ref), { weekday: 'short', day: 'numeric', month: 'short' })}</small><br />{dueBadge(e)}</td>
              <td className="actions"><div className="row row-start nowrap">
                {e.active && <button className="btn btn-primary btn-sm" type="button" onClick={() => setModal({ kind: 'pay', emp: e })}><Wallet size={14} /> دفعة</button>}
                {isOwner && e.active && hasPins && <button className="btn btn-sm" type="button" onClick={() => setModal({ kind: 'pin', emp: e })}><KeyRound size={14} /> رمز</button>}
                {isOwner && <>
                  <button className="icon-btn icon-btn-sm" type="button" aria-label={`تعديل ${e.name}`} onClick={() => setModal({ kind: 'emp', emp: e })}><Pencil size={15} /></button>
                  <button className="icon-btn icon-btn-sm" type="button" aria-label={`حذف ${e.name}`} onClick={() => removeEmp(e)}><Trash2 size={15} /></button>
                </>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : (
        <StateBox title={emps.length ? 'لا يوجد موظفون بهذه الفترة' : 'لا يوجد موظفون بعد'}>
          <p>{isOwner ? 'أضف كل موظف مع أجره وموعد قبضه، والنظام يذكّرك بموعده ويحسب الباقي له.' : 'يضيف المالك الموظفين وأجورهم من هنا.'}</p>
          {isOwner && !emps.length && <button className="btn btn-primary" type="button" onClick={() => setModal({ kind: 'emp', emp: null })}><Plus size={16} /> موظف</button>}
        </StateBox>
      )}

      <section className="section">
        <div className="page-head"><h3>{isOwner ? `دفعات ${monthName(data.month)}` : 'دفعاتك هذا الشهر'}</h3>
          {data.payments.length > 0 && isOwner && <button className="btn btn-sm" type="button" onClick={csv}><Download size={16} /> تنزيل Excel</button>}</div>
        {!data.payments.length ? <p className="empty">لا توجد دفعات بعد.</p> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>الموظف</th><th>النوع</th><th>المبلغ</th><th>الوقت</th><th>ملاحظة</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
            <tbody>{data.payments.map((p) => (
              <tr key={p.id} className={p.voided_at ? 'is-off' : ''}>
                <td className="cell-title"><b>{p.name}</b></td>
                <td data-l="النوع"><span className={`badge ${p.kind === 'deduction' ? 'is-bad' : p.kind === 'bonus' ? 'is-ok' : p.kind === 'advance' ? 'is-warn' : ''}`}>{KINDS[p.kind]}</span></td>
                <td className="money" data-l="المبلغ">{fmtPrice(p.amount)}{p.from_drawer && <><br /><small className="muted">من الدرج</small></>}</td>
                <td className="nowrap" data-l="الوقت">{fmtPaidAt(p.paid_at)}<br /><small className="muted">{p.by}</small></td>
                <td className="wrap" data-l="ملاحظة">{p.voided_at ? <><span className="badge is-bad">ملغاة</span> {p.void_reason}</> : p.note || '—'}</td>
                <td className="actions">{isOwner && !p.voided_at && <button className="btn btn-ghost btn-sm" type="button" onClick={() => voidPay(p)}>إلغاء</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      {modal?.kind === 'emp' && <EmpForm data={data} emp={modal.emp} jobs={jobs} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'pay' && <PayForm data={data} emp={modal.emp} isOwner={isOwner} isNow={isNow} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'pin' && <PinForm emp={modal.emp} has={pins.get(modal.emp.id)} onClose={() => setModal(null)} onDone={load} />}
    </div>
  );
}
