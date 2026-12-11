// =========================================================
// «الطلبات المسبقة والتوصيل» (إضافة preorders): لمحل الورود والمطاعم والمحلات.
// طلب بموعد تسليم، واستلام من المحل أو توصيل بعنوان ومستلِم، ورسالة بطاقة الإهداء، والعربون.
// تُعرض حسب اليوم: اليوم، غداً، الأسبوع. الحالة: جديد ← جاهز ← سُلِّم (والإلغاء للمالك أو المدير).
// =========================================================
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Gift, MapPin, Pencil, Phone, Plus, Printer, Store, Truck, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { addDays, dayOf, fmtD, today } from '../lib/dates';
import { printReceipt } from '../lib/print';
import { useLatest } from '../lib/live';
import { useBusiness } from '../session/session';
import { profileOf } from '../business/profiles';
import { Modal, useDialogs } from '../ui/dialog';
import { Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Status = 'new' | 'ready' | 'done' | 'cancelled';
interface Pre {
  id: number; customer_name: string; phone: string; due_at: string; delivery: boolean; address: string; recipient: string;
  card_message: string; details: string; total: number; deposit: number; status: Status; note: string; created_at: string; created_by_name: string;
}
type View = 'today' | 'tomorrow' | 'week' | 'month';
const VIEWS: Array<[View, string]> = [['today', 'اليوم'], ['tomorrow', 'غداً'], ['week', '7 أيام'], ['month', '30 يوماً']];
const STATUS: Record<Status, string> = { new: 'جديد', ready: 'جاهز', done: 'سُلِّم', cancelled: 'ملغى' };
const TONE: Record<Status, string> = { new: 'is-warn', ready: 'is-gold', done: 'is-ok', cancelled: 'is-bad' };
const TZ_OFFSET = '+03:00';   // دمشق
const timeOf = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const localParts = (ts: string) => {
  const d = new Date(ts);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value || '';
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
};

function PreForm({ pre, flowers, onClose, onDone }: { pre: Pre | null; flowers: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const init = pre ? localParts(pre.due_at) : { date: addDays(today(), 1), time: '12:00' };
  const [f, setF] = useState({
    customer_name: pre?.customer_name || '', phone: pre?.phone || '', date: init.date, time: init.time, delivery: pre?.delivery ?? false,
    address: pre?.address || '', recipient: pre?.recipient || '', card_message: pre?.card_message || '', details: pre?.details || '',
    total: pre ? String(pre.total) : '', deposit: pre ? String(pre.deposit) : '', note: pre?.note || '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // العربون النقدي يدخل درج الوردية المفتوحة (الفرق فقط عند التعديل)
  const [shiftOpen, setShiftOpen] = useState(false);
  const [cashIn, setCashIn] = useState(true);
  useEffect(() => { sb.rpc('shift_current', { p_cafe: business.id }).then(({ data }) => setShiftOpen(!!(data as { shift?: unknown } | null)?.shift)); }, [business.id]);
  const set =<K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.customer_name.trim().length < 2) { setErr('اكتب اسم الزبون.'); return; }
    if (f.details.trim().length < 2) { setErr('اكتب تفاصيل الطلب.'); return; }
    if (!f.date || !f.time) { setErr('حدّد موعد التسليم.'); return; }
    if (f.delivery && f.address.trim().length < 3) { setErr('اكتب عنوان التوصيل.'); return; }
    const total = f.total.trim() ? parseNumber(f.total) : 0;
    const deposit = f.deposit.trim() ? parseNumber(f.deposit) : 0;
    if (total === null || deposit === null) { setErr('اكتب المبالغ أرقاماً.'); return; }
    if (total > 0 && deposit > total) { setErr('العربون أكبر من المجموع.'); return; }
    setBusy(true);
    const { error } = await sb.rpc('preorder_save', { p_cafe: business.id, p_id: pre?.id ?? null, p: {
      customer_name: f.customer_name.trim(), phone: f.phone.trim(), due_at: `${f.date}T${f.time}:00${TZ_OFFSET}`, delivery: f.delivery,
      address: f.address.trim(), recipient: f.recipient.trim(), card_message: f.card_message.trim(), details: f.details.trim(),
      total, deposit, deposit_cash: cashIn && shiftOpen, note: f.note.trim() } });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(pre ? 'حُفظ الطلب ✓' : `سُجّل طلب ${f.customer_name.trim()} ليوم ${fmtD(f.date, { weekday: 'long', day: 'numeric', month: 'long' })} ✓`);
  }
  return (
    <Modal title={pre ? `تعديل طلب — ${pre.customer_name}` : 'طلب مسبق جديد'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate autoComplete="off">
        <div className="form-2">
          <label className="field"><span>اسم الزبون</span><input className="input" maxLength={80} value={f.customer_name} onChange={(e) => set('customer_name', e.target.value)} /></label>
          <label className="field"><span>جوال الزبون</span><input className="input" maxLength={30} inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        </div>
        <label className="field"><span>تفاصيل الطلب</span><textarea className="input textarea" maxLength={1000} rows={3} value={f.details} onChange={(e) => set('details', e.target.value)}
          placeholder={flowers ? 'مثلاً: باقة 25 وردة حمراء مع تغليف ذهبي' : 'مثلاً: قالب كاتو 2 كغ + 20 قطعة معجنات'} /></label>
        <div className="form-2">
          <label className="field"><span>يوم التسليم</span><input className="input" type="date" value={f.date} min={pre ? undefined : today()} onChange={(e) => set('date', e.target.value)} /></label>
          <label className="field"><span>الساعة</span><input className="input" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} /></label>
        </div>
        <div className="field"><span>طريقة التسليم</span>
          <Seg label="طريقة التسليم" value={f.delivery ? 'd' : 'p'} options={[['p', 'استلام من المحل'], ['d', 'توصيل']]} onChange={(v) => set('delivery', v === 'd')} /></div>
        {f.delivery && <>
          <label className="field"><span>عنوان التوصيل</span><input className="input" maxLength={300} value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="المنطقة، الشارع، البناء، الطابق" /></label>
          <label className="field"><span>اسم المستلِم (إن كان غير الزبون)</span><input className="input" maxLength={80} value={f.recipient} onChange={(e) => set('recipient', e.target.value)} /></label>
        </>}
        {flowers && <label className="field"><span>رسالة بطاقة الإهداء (اختياري)</span><textarea className="input textarea" maxLength={400} rows={2} value={f.card_message} onChange={(e) => set('card_message', e.target.value)} placeholder="تُكتب على البطاقة كما هي" /></label>}
        <div className="form-2">
          <label className="field"><span>المجموع (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.total} onChange={(e) => set('total', e.target.value)} /></label>
          <label className="field"><span>العربون المقبوض (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.deposit} onChange={(e) => set('deposit', e.target.value)} placeholder="0" /></label>
        </div>
        {(f.deposit.trim() !== '' && f.deposit.trim() !== '0' || (pre?.deposit ?? 0) > 0) && (
          <label className="switch-row"><input type="checkbox" checked={cashIn && shiftOpen} disabled={!shiftOpen} onChange={(e) => setCashIn(e.target.checked)} />
            <span><b>العربون قُبض نقداً في الدرج</b><small className="muted">{shiftOpen ? (pre ? 'إذا غيّرت المبلغ، يدخل الفرق فقط إلى الدرج أو يخرج منه.' : 'يُضاف إلى المتوقع في الدرج لهذه الوردية. أزل العلامة إذا دُفع بتحويل.') : 'لا توجد وردية مفتوحة، لذا يُسجَّل خارج الدرج.'}</small></span></label>
        )}
        <label className="field"><span>ملاحظة داخلية (اختياري)</span><input className="input" maxLength={300} value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
        <p className="muted small">عند التسليم سجّل الفاتورة الكاملة من شاشة البيع كالمعتاد، ويُخصم العربون النقدي من المتوقع في الدرج تلقائياً لأنه قُبض سابقاً.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

/** إلغاء طلب له عربون: هل أُعيد نقداً من الدرج؟ */
function CancelForm({ pre, onClose, onPick }: { pre: Pre; onClose: () => void; onPick: (refund: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const pick = async (refund: boolean) => { setBusy(true); await onPick(refund); setBusy(false); };
  return (
    <Modal title={`إلغاء طلب ${pre.customer_name}`} onClose={onClose}>
      <div className="form">
        <p className="modal-text">قبضتَ عربوناً <b className="money">{fmtPrice(pre.deposit)}</b>. هل أعدته إلى الزبون؟</p>
        <div className="role-pick">
          <button type="button" className="role-opt" disabled={busy} onClick={() => pick(true)}><b>نعم، أعدته نقداً من الدرج</b><small className="muted">يُخصم من المتوقع في الدرج للوردية المفتوحة.</small></button>
          <button type="button" className="role-opt" disabled={busy} onClick={() => pick(false)}><b>لا، أو أعدته بطريقة أخرى</b><small className="muted">لا يتغيّر حساب الدرج.</small></button>
        </div>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={onClose}>رجوع دون إلغاء الطلب</button>
      </div>
    </Modal>
  );
}

export default function Preorders() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const flowers = profileOf(business.kind).kind === 'flowers';
  const [view, setView] = useState<View>('week');
  const [list, setList] = useState<Pre[] | null>(null);
  const [error, setError] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [modal, setModal] = useState<null | { pre: Pre | null }>(null);
  const [cancelling, setCancelling] = useState<Pre | null>(null);
  const boss = business.role === 'owner' || business.role === 'manager';

  const range = useMemo(() => {
    const t = today();
    if (view === 'today') return [t, t];
    if (view === 'tomorrow') return [addDays(t, 1), addDays(t, 1)];
    if (view === 'week') return [addDays(t, -1), addDays(t, 7)];
    return [addDays(t, -1), addDays(t, 30)];
  }, [view]);
  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    const { data, error: e } = await sb.rpc('preorders_list', { p_cafe: business.id, p_from: range[0], p_to: range[1] });
    if (!fresh()) return;
    if (e) { setError(errText(e)); return; }
    setError(''); setList(data as Pre[]);
  }, [business.id, range, begin]);
  useEffect(() => { load(); }, [load]);

  async function setStatus(p: Pre, s: Status, refund = false) {
    const { data, error: e } = await sb.rpc('preorder_status', { p_cafe: business.id, p_id: p.id, p_status: s, p_refund: refund });
    if (e) { toast(errText(e), true); return; }
    setCancelling(null);
    const missed = Math.abs((data as { missed?: number } | null)?.missed || 0);
    if (missed) toast(`${p.customer_name}: ${STATUS[s]}. لا توجد وردية مفتوحة، فلم يُخصم العربون ${fmtPrice(missed)} من الدرج.`, true);
    else toast(`${p.customer_name}: ${STATUS[s]} ✓`);
    load();
  }
  async function cancel(p: Pre) {
    if (p.deposit > 0) { setCancelling(p); return; }
    if (await dialogs.confirm(`إلغاء طلب ${p.customer_name}؟`, { ok: 'إلغاء الطلب' })) setStatus(p, 'cancelled');
  }
  const printTicket = (p: Pre) => printReceipt(business.id, {
    title: p.delivery ? 'طلب توصيل' : 'طلب مسبق', no: String(p.id), at: p.due_at,
    lines: [['الزبون', p.customer_name], ...(p.phone ? [['الجوال', p.phone] as [string, string]] : []), ['التفاصيل', p.details],
      ...(p.delivery ? [['العنوان', p.address] as [string, string], ...(p.recipient ? [['المستلِم', p.recipient] as [string, string]] : [])] : []),
      ...(p.card_message ? [['بطاقة الإهداء', p.card_message] as [string, string]] : [])],
    total: ['المجموع', p.total], after: [['العربون', fmtPrice(p.deposit)], ['الباقي عند التسليم', fmtPrice(Math.max(p.total - p.deposit, 0))]],
    note: p.note || undefined, by: p.created_by_name,
  });

  if (!list) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;

  const open = list.filter((p) => p.status === 'new' || p.status === 'ready');
  const shown = list.filter((p) => showClosed || p.status === 'new' || p.status === 'ready');
  const t = today();
  const todayOpen = open.filter((p) => dayOf(p.due_at) === t);
  const late = open.filter((p) => new Date(p.due_at).getTime() < Date.now());
  const days = [...new Set(shown.map((p) => dayOf(p.due_at)))];
  const dayTitle = (d: string) => (d === t ? 'اليوم' : d === addDays(t, 1) ? 'غداً' : d === addDays(t, -1) ? 'أمس' : fmtD(d, { weekday: 'long', day: 'numeric', month: 'long' }));

  return (
    <div>
      <PageHead title="الطلبات المسبقة والتوصيل" sub={flowers ? 'باقات المناسبات بموعد تسليم، مع التوصيل ورسالة بطاقة الإهداء والعربون.' : 'الطلبات بموعد تسليم، مع التوصيل والعربون.'}>
        <button className="btn btn-primary" type="button" onClick={() => setModal({ pre: null })}><Plus size={16} /> طلب مسبق</button>
      </PageHead>
      <div className="kpis">
        <Kpi label="للتسليم اليوم" value={fmtNum(todayOpen.length)} tone="brand" wide />
        <Kpi label="متأخرة عن موعدها" value={fmtNum(late.length)} tone={late.length ? 'bad' : 'ok'} />
        <Kpi label="عربون مقبوض (المفتوحة)" value={fmtPrice(open.reduce((a, p) => a + p.deposit, 0))} />
        <Kpi label="الباقي عند التسليم" value={fmtPrice(open.reduce((a, p) => a + Math.max(p.total - p.deposit, 0), 0))} tone="warn" />
      </div>
      <div className="filters">
        <div className="chips">{VIEWS.map(([k, l]) => <button key={k} type="button" className={`chip${view === k ? ' is-on' : ''}`} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
        <label className="check"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> أظهر المُسلَّمة والملغاة</label>
      </div>
      {!shown.length ? (
        <StateBox title="لا توجد طلبات في هذه الفترة"><p>سجّل الطلب عند الاتصال أو الحجز، وسيظهر هنا في يومه مع تنبيه إن تأخر.</p>
          <button className="btn btn-primary" type="button" onClick={() => setModal({ pre: null })}><Plus size={16} /> طلب مسبق</button></StateBox>
      ) : days.map((d) => (
        <section key={d} className="section">
          <h3>{dayTitle(d)} <small className="muted">({fmtNum(shown.filter((p) => dayOf(p.due_at) === d).length)})</small></h3>
          <div className="pre-grid">
            {shown.filter((p) => dayOf(p.due_at) === d).map((p) => {
              const isLate = (p.status === 'new' || p.status === 'ready') && new Date(p.due_at).getTime() < Date.now();
              return (
                <article key={p.id} className={`card pre-card${isLate ? ' is-late' : ''}${p.status === 'done' || p.status === 'cancelled' ? ' is-closed' : ''}`}>
                  <header className="pre-head">
                    <b className="pre-time money">{timeOf(p.due_at)}</b>
                    <span className={`badge ${TONE[p.status]}`}>{isLate ? 'متأخر' : STATUS[p.status]}</span>
                    <span className="badge">{p.delivery ? <><Truck size={12} /> توصيل</> : <><Store size={12} /> استلام</>}</span>
                  </header>
                  <h4>{p.customer_name}</h4>
                  <p className="pre-details">{p.details}</p>
                  {p.phone && <a className="pre-line" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}><Phone size={14} /> <span className="num">{p.phone}</span></a>}
                  {p.delivery && <p className="pre-line"><MapPin size={14} /> <span>{p.address}{p.recipient ? ` · المستلِم: ${p.recipient}` : ''}</span></p>}
                  {p.card_message && <p className="pre-line pre-card-msg"><Gift size={14} /> <span>«{p.card_message}»</span></p>}
                  {p.total > 0 && <p className="pre-money">المجموع <b className="money">{fmtPrice(p.total)}</b> · العربون <b className="money">{fmtPrice(p.deposit)}</b> · الباقي <b className="money tone-warn">{fmtPrice(Math.max(p.total - p.deposit, 0))}</b></p>}
                  {p.note && <p className="muted small">{p.note}</p>}
                  <footer className="row row-start">
                    {p.status === 'new' && <button className="btn btn-sm" type="button" onClick={() => setStatus(p, 'ready')}><Check size={14} /> جاهز</button>}
                    {(p.status === 'new' || p.status === 'ready') && <button className="btn btn-primary btn-sm" type="button" onClick={() => setStatus(p, 'done')}><Check size={14} /> سُلِّم</button>}
                    <button className="icon-btn icon-btn-sm" type="button" aria-label="طباعة الطلب" onClick={() => printTicket(p)}><Printer size={15} /></button>
                    {(p.status === 'new' || p.status === 'ready') && <button className="icon-btn icon-btn-sm" type="button" aria-label="تعديل الطلب" onClick={() => setModal({ pre: p })}><Pencil size={15} /></button>}
                    {boss && (p.status === 'new' || p.status === 'ready') && <button className="icon-btn icon-btn-sm" type="button" aria-label="إلغاء الطلب" onClick={() => cancel(p)}><X size={15} /></button>}
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {cancelling && <CancelForm pre={cancelling} onClose={() => setCancelling(null)} onPick={(r) => setStatus(cancelling, 'cancelled', r)} />}
      {modal && <PreForm pre={modal.pre} flowers={flowers} onClose={() => setModal(null)} onDone={(m) => { setModal(null); toast(m); load(); }} />}
    </div>
  );
}
