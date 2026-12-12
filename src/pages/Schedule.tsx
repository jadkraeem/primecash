// =========================================================
// «المواعيد»: ساعات الفتح والإغلاق الأسبوعية + دفتر «مشغول / موعد محجوز» (pv_0049).
// خارج الدوام أو في الفترات المسجلة يصل طلب الزبون من المنيو أيضاً، لكن بعلامة «خارج الدوام»،
// ويختار الزبون موعد حجز ضمن الأوقات المتاحة. المالك والمدير يعدّلان، وغيرهما يرى فقط.
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Clock, Plus, Save, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { addDays, today } from '../lib/dates';
import { useBusiness } from '../session/session';
import { useDialogs } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Day = { open: string; close: string } | null;
type Weekly = Record<string, Day>;
interface Block { id: number; kind: 'busy' | 'booked'; starts_at: string; ends_at: string; note: string }
interface State { enabled: boolean; open: boolean; reason: 'closed' | 'busy' | 'booked' | null; message: string | null }
interface Res { id: number; name: string; phone: string; party: number; starts_at: string; ends_at: string; status: 'pending' | 'confirmed' | 'cancelled' }
interface ResData { enabled: boolean; minutes: number; tables: number; phone?: string | null; items: Res[] }
interface Booking { id: number; no: number; name: string; phone: string; book_at: string; total: number }
interface Data { enabled: boolean; weekly: Weekly; state: State; can_edit: boolean; blocks: Block[]; bookings: Booking[]; prep: number; capacity: number; always_book: boolean }

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const KIND: Record<Block['kind'], string> = { busy: 'مشغول', booked: 'موعد محجوز' };
const TZ = 'Asia/Damascus';
const dayKey = (ts: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
const dayName = (k: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${k}T12:00:00Z`));
const hm = (ts: string) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
const iso = (d: string, t: string) => new Date(`${d}T${t}:00+03:00`).toISOString();

export default function Schedule() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [weekly, setWeekly] = useState<Weekly>({});
  const [busy, setBusy] = useState(false);
  const [prep, setPrep] = useState('30');
  const [cap, setCap] = useState('1');
  const [always, setAlways] = useState(false);
  const [f, setF] = useState({ kind: 'booked' as Block['kind'], date: today(), from: '12:00', to: '13:00', note: '' });
  const [err, setErr] = useState('');
  const [res, setRes] = useState<ResData | null>(null);
  const [resOn, setResOn] = useState(false);
  const [resMin, setResMin] = useState('90');
  const [resPhone, setResPhone] = useState('');

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('schedule_get', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    if (profile.dineIn) {
      const { data: rd } = await sb.rpc('table_res_list', { p_cafe: business.id });
      if (rd) { const y = rd as ResData; setRes(y); setResOn(y.enabled); setResMin(String(y.minutes)); setResPhone(y.phone ?? ''); }
    }
    const x = d as Data; setError(''); setData(x); setEnabled(x.enabled); setWeekly(x.weekly || {}); setPrep(String(x.prep)); setCap(String(x.capacity)); setAlways(x.always_book);
  }, [business.id, profile.dineIn]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const edit = data.can_edit;
  const st = data.state;

  const setDay = (i: number, v: Day) => setWeekly((w) => ({ ...w, [i]: v }));

  async function saveHours() {
    setBusy(true);
    const clean: Weekly = {};
    for (let i = 0; i < 7; i++) { const d = weekly[i]; if (d && d.open && d.close) clean[i] = d; }
    if (enabled && !Object.keys(clean).length) { setBusy(false); toast('فعّل يوماً واحداً على الأقل أو أوقف الدوام المحدد.', true); return; }
    const { error: e } = await sb.rpc('schedule_save', { p_cafe: business.id, p_enabled: enabled, p_weekly: clean });
    setBusy(false);
    if (e) { toast(errText(e), true); return; }
    toast('حُفظت ساعات الدوام'); load();
  }
  async function saveSettings() {
    const p = Number(prep), c = Number(cap);
    if (!Number.isInteger(p) || p < 0 || p > 480) { toast('وقت التجهيز من 0 إلى 480 دقيقة.', true); return; }
    if (!Number.isInteger(c) || c < 1 || c > 20) { toast('عدد الطلبات معاً من 1 إلى 20.', true); return; }
    setBusy(true);
    const { error: e } = await sb.rpc('schedule_settings_save', { p_cafe: business.id, p_prep: p, p_capacity: c, p_always: always });
    setBusy(false);
    if (e) { toast(errText(e), true); return; }
    toast('حُفظت إعدادات الحجز'); load();
  }
  async function saveRes() {
    const m = Number(resMin);
    if (!Number.isInteger(m) || m < 30 || m > 300) { toast('مدة الحجز من 30 إلى 300 دقيقة.', true); return; }
    const ph = resPhone.replace(/[\s-]/g, '');
    if (ph && !/^\+?[0-9]{7,15}$/.test(ph)) { toast('رقم تثبيت الحجز غير صحيح: أرقام فقط (7 إلى 15 رقمًا).', true); return; }
    setBusy(true);
    const { error: e } = await sb.rpc('schedule_reserve_save', { p_cafe: business.id, p_enabled: resOn, p_minutes: m });
    const { error: e2 } = e ? { error: null } : await sb.rpc('schedule_reserve_phone_save', { p_cafe: business.id, p_phone: ph });
    setBusy(false);
    if (e2) { toast(errText(e2), true); return; }
    if (e) { toast(errText(e), true); return; }
    toast(resOn ? 'حجز الطاولات مفعّل في صفحة الزبون' : 'حجز الطاولات متوقف'); load();
  }
  async function setResStatus(x: Res, st: Res['status']) {
    if (st === 'cancelled' && !await dialogs.confirm(`إلغاء حجز ${x.name} (${x.party} أشخاص) الساعة ${hm(x.starts_at)}؟`)) return;
    const { error: e } = await sb.rpc('table_res_set', { p_cafe: business.id, p_id: x.id, p_status: st });
    if (e) { toast(errText(e), true); return; }
    toast(st === 'confirmed' ? 'أُكّد الحجز' : 'أُلغي الحجز'); load();
  }
  async function addBlock(kind: Block['kind'], starts: string, ends: string, note: string) {
    const { error: e } = await sb.rpc('schedule_block_add', { p_cafe: business.id, p_kind: kind, p_starts: starts, p_ends: ends, p_note: note });
    if (e) { toast(errText(e), true); return false; }
    return true;
  }
  async function quickBusy(min: number) {
    const now = new Date();
    if (await addBlock('busy', now.toISOString(), new Date(now.getTime() + min * 60000).toISOString(), '')) { toast(`أصبح ${profile.place} «مشغول» لمدة ${min >= 60 ? `${min / 60} ساعة` : `${min} دقيقة`}`); load(); }
  }
  async function endBusy() {
    const now = Date.now();
    const act = data!.blocks.filter((b) => new Date(b.starts_at).getTime() <= now && new Date(b.ends_at).getTime() > now);
    for (const b of act) await sb.rpc('schedule_block_delete', { p_cafe: business.id, p_id: b.id });
    toast('عاد استقبال الطلبات'); load();
  }
  async function submitBlock(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (!f.date || !f.from || !f.to) { setErr('حدّد اليوم ووقتي البداية والنهاية.'); return; }
    let to = f.to, toDate = f.date;
    if (to <= f.from) toDate = addDays(f.date, 1);
    setBusy(true);
    const ok = await addBlock(f.kind, iso(f.date, f.from), iso(toDate, to), f.note);
    setBusy(false);
    if (ok) { toast('أُضيفت إلى الدفتر'); setF({ ...f, note: '' }); load(); }
  }
  async function cancel(b: Block) {
    if (!await dialogs.confirm(`إلغاء «${KIND[b.kind]}» ${b.note ? `(${b.note}) ` : ''}من ${hm(b.starts_at)} إلى ${hm(b.ends_at)}؟`)) return;
    const { error: e } = await sb.rpc('schedule_block_delete', { p_cafe: business.id, p_id: b.id });
    if (e) { toast(errText(e), true); return; }
    toast('أُلغيت'); load();
  }

  const groups = new Map<string, Block[]>();
  data.blocks.filter((b) => new Date(b.ends_at).getTime() > Date.now() - 3600000).forEach((b) => { const k = dayKey(b.starts_at); groups.set(k, [...(groups.get(k) || []), b]); });
  const dayRows = Array.from(groups.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1));

  return (
    <div className="narrow">
      <PageHead title="المواعيد" sub={`ساعات فتح وإغلاق ${profile.place}، ودفتر لأوقات الانشغال والمواعيد المحجوزة.`}>
        {st.open ? <span className="badge is-ok"><Clock size={12} /> مفتوح الآن</span> : <span className="badge is-warn"><Clock size={12} /> {st.reason === 'closed' ? 'مغلق' : st.reason === 'busy' ? 'مشغول' : 'محجوز'}</span>}
      </PageHead>

      {!st.open && st.message && <p className="card panel tone-warn">{st.message}. تصل طلبات الزبائن من {profile.catalog} مع علامة «خارج الدوام»، ويختار الزبون موعد حجز.</p>}

      {edit && <section className="card panel form section">
        <h3><CalendarClock size={18} /> أنا مشغول الآن</h3>
        <p className="muted small">اضغط مدة الانشغال. يصل الطلب للزبائن خلالها بعلامة «خارج الدوام» ويحجزون موعداً لاحقاً.</p>
        <div className="chips">
          {[30, 60, 120].map((m) => <button key={m} type="button" className="btn btn-ghost" onClick={() => quickBusy(m)}>{m >= 60 ? `${m / 60} ساعة` : `${m} دقيقة`}</button>)}
          {st.reason === 'busy' || st.reason === 'booked' ? <button type="button" className="btn" onClick={endBusy}>أنا متفرغ الآن</button> : null}
        </div>
      </section>}

      <section className="card panel form section">
        <h3><Clock size={18} /> ساعات الدوام الأسبوعية</h3>
        <label className="check check-wide"><input type="checkbox" checked={enabled} disabled={!edit} onChange={(e) => setEnabled(e.target.checked)} /> <span>تحديد ساعات دوام (إن أُوقف يبقى {profile.place} مفتوحاً دائماً)</span></label>
        {enabled && <div className="sched-days">
          {DAYS.map((n, i) => {
            const d = weekly[i];
            return (
              <div key={i} className="sched-day">
                <label className="check"><input type="checkbox" checked={!!d} disabled={!edit} onChange={(e) => setDay(i, e.target.checked ? { open: '09:00', close: '23:00' } : null)} /> <b>{n}</b></label>
                {d ? <span className="sched-times">
                  <input className="input" type="time" aria-label={`فتح ${n}`} value={d.open} disabled={!edit} onChange={(e) => setDay(i, { ...d, open: e.target.value })} />
                  <span>إلى</span>
                  <input className="input" type="time" aria-label={`إغلاق ${n}`} value={d.close} disabled={!edit} onChange={(e) => setDay(i, { ...d, close: e.target.value })} />
                </span> : <span className="muted small">مغلق</span>}
              </div>
            );
          })}
          <p className="muted small">إذا كان وقت الإغلاق قبل وقت الفتح فهو يعني بعد منتصف الليل (مثل 18:00 إلى 02:00).</p>
        </div>}
        {edit && <button className="btn" type="button" disabled={busy} onClick={saveHours}><Save size={16} /> حفظ الساعات</button>}
      </section>

      <section className="card panel form section">
        <h3><CalendarClock size={18} /> إعدادات الحجز</h3>
        <p className="muted small">عند الحجز يرى الزبون دفتراً فيه الأوقات المتاحة والأوقات المتحجرة (المحجوزة)، ويختار موعده بالدقيقة.</p>
        <div className="grid2">
          <label className="field"><span>وقت التجهيز (دقيقة)</span><input className="input num" inputMode="numeric" disabled={!edit} value={prep} onChange={(e) => setPrep(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="field"><span>عدد الطلبات معاً في الموعد</span><input className="input num" inputMode="numeric" disabled={!edit} value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <p className="muted small">مثال: وقت التجهيز 60 دقيقة وطلب واحد: من حجز الساعة 11:30 لا يتاح موعد آخر قبل 12:30. وإن جعلت العدد 2 يُقبل طلبان في الوقت نفسه.</p>
        <label className="check check-wide"><input type="checkbox" checked={always} disabled={!edit} onChange={(e) => setAlways(e.target.checked)} /> <span>اطلب من كل زبون (الطلب الخارجي) اختيار موعد حتى أثناء الدوام</span></label>
        {edit && <button className="btn" type="button" disabled={busy} onClick={saveSettings}><Save size={16} /> حفظ إعدادات الحجز</button>}
      </section>

      {edit && <form className="card panel form section" onSubmit={submitBlock}>
        <h3><Plus size={18} /> إضافة إلى الدفتر</h3>
        <div className="grid2">
          <label className="field"><span>النوع</span>
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Block['kind'] })}>
              <option value="booked">موعد محجوز</option><option value="busy">مشغول</option>
            </select></label>
          <label className="field"><span>اليوم</span><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label className="field"><span>من</span><input className="input" type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label className="field"><span>إلى</span><input className="input" type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        </div>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={120} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="مثلاً: حجز الآنسة سارة، أو اجتماع مع مورّد" /></label>
        {err && <p className="tone-bad">{err}</p>}
        <button className="btn" type="submit" disabled={busy}>إضافة</button>
      </form>}

      {profile.dineIn && res && <section className="card panel form section">
        <h3><CalendarClock size={18} /> حجز الطاولات</h3>
        <p className="muted small">يحجز الزبون طاولة من صفحة {profile.place}: يختار عدد الأشخاص والموعد من دفتر يُظهر الأوقات الشاغرة والمحجوزة. عدد الطاولات المتاحة للحجز: <b className="num">{res.tables}</b> (من إعدادات الطلبات).</p>
        <label className="check check-wide"><input type="checkbox" checked={resOn} disabled={!edit} onChange={(e) => setResOn(e.target.checked)} /> <span>تفعيل حجز الطاولات في صفحة الزبون</span></label>
        <label className="field"><span>مدة الحجز الواحد (دقيقة)</span><input className="input num" inputMode="numeric" disabled={!edit} value={resMin} onChange={(e) => setResMin(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="field"><span>رقم تثبيت الحجز (اختياري)</span><input className="input num" type="tel" dir="ltr" inputMode="tel" placeholder="09xxxxxxxx" disabled={!edit} value={resPhone} onChange={(e) => setResPhone(e.target.value.replace(/[^\d+\s-]/g, ''))} /><small className="muted">يظهر للزبون بعد طلب الحجز ليتواصل مع الإدارة اتصالًا أو عبر واتساب لتثبيت الحجز.</small></label>
        {edit && <button className="btn" type="button" disabled={busy} onClick={saveRes}><Save size={16} /> حفظ حجز الطاولات</button>}
        <h3 className="section">الحجوزات القادمة</h3>
        {res.items.length ? res.items.map((x) => (
          <div key={x.id} className="sched-row">
            <span className={`badge ${x.status === 'confirmed' ? 'is-ok' : 'is-warn'}`}>{x.status === 'confirmed' ? 'مؤكد' : 'جديد'}</span>
            <span className="num" dir="ltr">{dayKey(x.starts_at)} {hm(x.starts_at)}</span>
            <span className="muted">{x.name} · {x.party} أشخاص · <span dir="ltr">{x.phone}</span></span>
            {x.status === 'pending' && <button className="btn btn-sm" type="button" onClick={() => setResStatus(x, 'confirmed')}>تأكيد</button>}
            <button className="btn btn-ghost btn-sm" type="button" aria-label="إلغاء الحجز" onClick={() => setResStatus(x, 'cancelled')}><X size={14} /></button>
          </div>
        )) : <p className="muted">لا توجد حجوزات طاولات.</p>}
      </section>}

      <section className="card panel section">
        <h3>حجوزات الزبائن</h3>
        {data.bookings.length ? data.bookings.map((b) => (
          <div key={b.id} className="sched-row">
            <span className="badge is-gold">طلب #{b.no}</span>
            <span className="num" dir="ltr">{dayKey(b.book_at)} {hm(b.book_at)}</span>
            <span className="muted">{b.name} {b.phone}</span>
          </div>
        )) : <p className="muted">لا توجد حجوزات من الزبائن.</p>}
      </section>

      <section className="card panel section">
        <h3>الدفتر القادم</h3>
        {dayRows.length ? dayRows.map(([k, list]) => (
          <div key={k} className="sched-book">
            <b>{dayName(k)}</b>
            {list.map((b) => (
              <div key={b.id} className="sched-row">
                <span className={`badge ${b.kind === 'busy' ? 'is-warn' : 'is-gold'}`}>{KIND[b.kind]}</span>
                <span className="num" dir="ltr">{hm(b.starts_at)} – {hm(b.ends_at)}</span>
                <span className="muted">{b.note}</span>
                {edit && <button className="btn btn-ghost btn-sm" type="button" aria-label="إلغاء" onClick={() => cancel(b)}><X size={14} /></button>}
              </div>
            ))}
          </div>
        )) : <p className="muted">لا توجد فترات مسجلة.</p>}
      </section>
    </div>
  );
}
