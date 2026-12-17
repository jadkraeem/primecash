// =========================================================
// «بطاقة الولاء»: البحث عن زبون برقم جواله، بطاقة جديدة، الأختام والمكافأة،
// إرسال البطاقة عبر واتساب أو برمز QR. وللإدارة: الزبائن، السجل، والإعدادات.
// الختم يُضاف تلقائياً عند دفع طلب مربوط ببطاقة (في القاعدة، pv_0009)؛ هنا الواجهة فقط.
// =========================================================
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, Camera, Coffee, Copy, Flower2, Gift, Pill, Tag, Utensils, Pencil, Plus, QrCode, Search, Send, SlidersHorizontal, Stamp, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { dayOf, fmtD, fmtWhen } from '../lib/dates';
import { qrMatrix, drawQr } from '../lib/qr';
import { useCafeChanges } from '../lib/live';
import { useBusiness } from '../session/session';
import { loyaltyOf } from '../business/identity';
import { CardScanner } from '../ui/CardScanner';
import { Modal, useDialogs } from '../ui/dialog';
import { ConnDot, Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { can } from '../lib/perms';

interface Card { id: number; name: string | null; phone: string; token: string; stamps: number; needed: number; reward: string; ready: boolean; rewards: number; earned: number; last_at: string; found?: boolean }
interface MoveRow { at: string; card: string | null; phone: string; kind: keyof typeof KIND; delta: number; note: string | null; by: string | null }
interface LoyData {
  role: string;
  settings: { needed: number; reward: string; min_total: number };
  stats: { cards: number; new_month: number; stamps_month: number; rewards_month: number; ready: number };
  cards: Card[]; moves: MoveRow[];
}
type Tab = 'customers' | 'moves' | 'settings';
const KIND = { stamp: ['ختم', 'is-ok'], unstamp: ['استرجاع ختم', ''], redeem: ['مكافأة', 'is-gold'], adjust: ['تعديل', 'is-warn'] } as const;
// كلمات بطاقة النشاط الحالي (ختم أو وردة…) تُضبط عند عرض الصفحة وتقرؤها المكوّنات أدناه
let LW = loyaltyOf('cafe');
const GLYPH = { bean: Coffee, fork: Utensils, tag: Tag, flower: Flower2, pill: Pill, book: BookOpen } as const;
const label = (c: Pick<Card, 'name' | 'phone'>) => c.name || c.phone;
const cardUrl = (slug: string, token: string) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(slug)}&card=${encodeURIComponent(token)}`;
const stampWord = (n: number) => (n === 1 ? LW.one : LW.many);

function Stamps({ c, small }: { c: Pick<Card, 'stamps' | 'needed'>; small?: boolean }) {
  const n = Number(c.needed), have = Math.min(Number(c.stamps), n);
  return (
    <div className={`stamps${small ? ' is-sm' : ''}`} role="img" aria-label={`${fmtNum(c.stamps)} من ${fmtNum(n)} ${LW.many}`}>
      {Array.from({ length: n }, (_, i) => { const G = GLYPH[LW.glyph]; return <span key={i} className={i < have ? 'is-on' : ''}>{i < have ? <G size={small ? 10 : 16} strokeWidth={small ? 3 : 2.2} /> : fmtNum(i + 1)}</span>; })}
    </div>
  );
}

function waLink(bizName: string, slug: string, c: Card) {
  const msg = `أهلاً${c.name ? ` ${c.name}` : ''}\nهذه بطاقة الولاء الخاصة بك في ${bizName}: ${LW.rule}، وعند اكتمال ${fmtNum(c.needed)} ${LW.many} تحصل على مكافأة.\nافتحها من هنا واحفظها:\n${cardUrl(slug, c.token)}`;
  return `https://wa.me/963${String(c.phone).replace(/^0/, '')}?text=${encodeURIComponent(msg)}`;
}

// ---------- نوافذ ----------
function CardForm({ card, phone0, onClose, onDone }: { card: Card | null; phone0?: string; onClose: () => void; onDone: (c: Card) => void }) {
  const { business } = useBusiness();
  const [phone, setPhone] = useState(card?.phone ?? phone0 ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { data, error } = card
      ? await sb.rpc('loyalty_card_update', { p_cafe: business.id, p_card: card.id, p_name: name, p_phone: phone })
      : await sb.rpc('loyalty_card_create', { p_cafe: business.id, p_phone: phone, p_name: name });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(data as Card);
  }
  return (
    <Modal title={card ? `تعديل بطاقة ${label(card)}` : 'بطاقة جديدة'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {!card && phone0 && <p className="banner">لا توجد بطاقة لهذا الرقم بعد.</p>}
        <label className="field"><span>رقم الجوال</span><input className="input num" inputMode="tel" dir="ltr" maxLength={16} placeholder="09xxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus={!phone0} /></label>
        <label className="field"><span>{card ? 'الاسم' : 'الاسم (اختياري)'}</span><input className="input" maxLength={40} placeholder="مثلاً: أحمد" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!!phone0} /></label>
        {!card && <p className="muted small">بعد إنشائها، أرسل إليه رابط بطاقته عبر واتساب أو اطلب منه مسح الرمز، ليرى أختامه من جواله.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : card ? 'حفظ' : 'إنشاء البطاقة'}</button>
      </form>
    </Modal>
  );
}

function AdjustForm({ card, onClose, onDone }: { card: Card; onClose: () => void; onDone: (c: Card) => void }) {
  const { business } = useBusiness();
  const [delta, setDelta] = useState('1');
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('loyalty_adjust', { p_cafe: business.id, p_card: card.id, p_delta: Number(delta), p_note: why });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(data as Card);
  }
  return (
    <Modal title={`تعديل ${LW.many} ${label(card)}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">لديه الآن <b className="num">{fmtNum(card.stamps)}</b> {stampWord(card.stamps)}. للتصحيح أو الهدايا فقط: تُضاف {LW.many} العادية تلقائياً مع الدفع.</p>
        <Seg label={`عدد ${LW.many}`} value={delta} onChange={setDelta} options={['-2', '-1', '1', '2', '3'].map((d) => [d, Number(d) > 0 ? `+${d}` : `−${d.slice(1)}`])} />
        <label className="field"><span>السبب</span><input className="input" maxLength={200} placeholder="مثلاً: نسينا ربط طلبه، هدية افتتاح" value={why} onChange={(e) => setWhy(e.target.value)} /></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

function QrDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const { business } = useBusiness();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 280, 280);
    drawQr(ctx, qrMatrix(cardUrl(business.slug, card.token)), 10, 10, 260);
  }, [business.slug, card.token]);
  return (
    <Modal title={`بطاقة ${label(card)}`} onClose={onClose}>
      <div className="loy-qr">
        <p className="muted">اطلب من الزبون مسح الرمز بكاميرا جواله، فتُفتح بطاقته وتُحفظ لديه.</p>
        <canvas ref={ref} width={280} height={280} role="img" aria-label="رمز QR لبطاقة الزبون" />
      </div>
    </Modal>
  );
}

// ---------- الإعدادات ----------
function Settings({ s, onSaved }: { s: LoyData['settings']; onSaved: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const [needed, setNeeded] = useState(String(s.needed));
  const [reward, setReward] = useState(s.reward);
  const [min, setMin] = useState(String(s.min_total || 0));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    const n = parseNumber(needed), m = parseNumber(min || '0');
    if (n === null || n < 3 || n > 20) { setErr(`عدد ${LW.many} من 3 إلى 20.`); return; }
    if (m === null) { setErr('يجب أن تكون أقل قيمة رقماً.'); return; }
    if (!reward.trim()) { setErr('اكتب المكافأة.'); return; }
    setBusy(true);
    const { error } = await sb.rpc('loyalty_settings_save', { p_cafe: business.id, p_needed: n, p_reward: reward.trim(), p_min_total: m });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    toast('حُفظت الإعدادات'); onSaved();
  }
  return (
    <form className="card panel form narrow" onSubmit={submit} noValidate>
      <div className="field"><span>كم {LW.acc} للمكافأة؟</span>
        <Seg label={`عدد ${LW.many}`} value={['5', '6', '8', '10', '12'].includes(needed) ? needed : ''} onChange={setNeeded} options={['5', '6', '8', '10', '12'].map((n) => [n, n])} />
        <input className="input num" inputMode="numeric" dir="ltr" value={needed} onChange={(e) => setNeeded(e.target.value)} aria-label={`عدد ${LW.many}`} style={{ maxWidth: 120 }} />
      </div>
      <div className="field"><span>ما المكافأة؟ <small className="muted">(للإدارة فقط، لا تظهر للزبون ولا في أي بطاقة)</small></span>
        <input className="input" maxLength={60} value={reward} onChange={(e) => setReward(e.target.value)} aria-label="المكافأة" />
        <div className="chips">{LW.rewards.map((r) => <button key={r} className={`chip${reward === r ? ' is-on' : ''}`} type="button" onClick={() => setReward(r)}>{r}</button>)}</div>
      </div>
      <label className="field"><span>أقل قيمة للطلب ليستحق {LW.acc} (0 = أي طلب)</span><input className="input num" inputMode="numeric" dir="ltr" value={min} onChange={(e) => setMin(e.target.value)} style={{ maxWidth: 200 }} /></label>
      <p className="muted small">{LW.one === 'ختم' ? 'يُضاف الختم' : 'تُضاف الوردة'} تلقائياً عند دفع طلب مربوط ببطاقة: من نافذة الدفع، أو إذا طلب الزبون من الصفحة وبطاقته مفتوحة، أو طلب برقم جوال له بطاقة. إذا أُلغي الطلب أو أُلغي الدفع، {LW.one === 'ختم' ? 'يُسترجع الختم' : 'تُسترجع الوردة'}.</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}</button>
    </form>
  );
}

// ---------- عجلة الحظ: بدل المكافأة الثابتة، يلفّ الزبون العجلة عند اكتمال البطاقة ----------
interface Wheel { on: boolean; w10: number; w20: number; w_item: number; spin_on: boolean; w_spin: number; item_max: number | null }
function WheelSettings() {
  const { business } = useBusiness();
  const toast = useToast();
  const [w, setW] = useState<Wheel | null>(null);
  const [max, setMax] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    sb.rpc('wheel_get', { p_cafe: business.id }).then(({ data, error }) => {
      if (error) { setErr(errText(error)); return; }
      const v = data as Wheel; setW(v); setMax(v.item_max ? String(v.item_max) : '');
    });
  }, [business.id]);
  if (!w) return err ? <p className="banner is-warn">{err}</p> : <Spinner />;
  const total = w.w10 + w.w20 + w.w_item + (w.spin_on ? w.w_spin : 0);
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const num = (k: 'w10' | 'w20' | 'w_item' | 'w_spin', label: string, hint: string) => (
    <label className="field wheel-w"><span>{label} <small className="muted">· الاحتمال الآن {share(w[k])}%</small></span>
      <input type="range" min={0} max={100} step={5} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} aria-label={label} />
      <small className="muted">{hint}</small></label>
  );
  async function save(e: FormEvent) {
    e.preventDefault(); setErr('');
    const m = max.trim() ? parseNumber(max) : null;
    if (max.trim() && (m === null || m < 1)) { setErr('أعلى سعر للهدية: رقم صحيح أو اتركه فارغاً.'); return; }
    if (!total) { setErr('اجعل نسبة واحدة على الأقل أكبر من صفر.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('wheel_save', { p_cafe: business.id, p_cfg: { ...w, item_max: m } });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setW(data as Wheel); toast('حُفظت إعدادات عجلة الحظ');
  }
  return (
    <form className="card panel form narrow wheel-set" onSubmit={save} noValidate>
      <h3>عجلة الحظ</h3>
      <label className="check"><input type="checkbox" checked={w.on} onChange={(e) => setW({ ...w, on: e.target.checked })} /> تفعيل عجلة الحظ عند اكتمال البطاقة</label>
      <p className="muted small">عند اكتمال البطاقة يضغط الكاشير «لفّ عجلة الحظ» في نافذة الدفع، فتدور العجلة أمام الزبون وتقف على جائزة يختارها الخادم عشوائياً حسب الاحتمالات أدناه. الخصم يُطبَّق على الفاتورة نفسها تلقائياً. لا يظهر شيء من هذا للزبون قبل اكتمال بطاقته.</p>
      {num('w10', 'خصم 10%', 'الأكثر احتمالاً عادةً.')}
      {num('w20', 'خصم 20%', '')}
      {num('w_item', 'هدية من المنيو', 'صنف عشوائي من كل المنيو: الأرخص أرجح، والغالي احتماله أقل بكثير.')}
      <label className="field"><span>أعلى سعر للهدية (اختياري)</span><input className="input num" inputMode="numeric" dir="ltr" value={max} onChange={(e) => setMax(e.target.value)} placeholder="دون حد" style={{ maxWidth: 200 }} /></label>
      <label className="check"><input type="checkbox" checked={w.spin_on} onChange={(e) => setW({ ...w, spin_on: e.target.checked })} /> إضافة «لفّة مجانية أخرى» إلى العجلة</label>
      {w.spin_on && num('w_spin', 'لفّة مجانية أخرى', 'يلفّ الزبون مرة ثانية فوراً، أو في زيارته القادمة.')}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ عجلة الحظ'}</button>
    </form>
  );
}

// ---------- الصفحة ----------
export default function Loyalty() {
  const { business, profile } = useBusiness();
  LW = loyaltyOf(profile.kind);
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<LoyData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('customers');
  const [found, setFound] = useState<Card | null>(null);
  const [phone, setPhone] = useState('');
  const [findErr, setFindErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<null | { k: 'new'; phone?: string } | { k: 'edit' | 'adjust' | 'qr' }>(null);
  const foundRef = useRef<HTMLDivElement>(null);
  const [scan, setScan] = useState(false);
  const boss = can(business, 'loyalty');

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('loyalty_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as LoyData);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  // تحديث البطاقة المفتوحة مع التحديث اللحظي
  const refreshFound = useCallback(async () => {
    if (!found) return;
    const { data: c } = await sb.rpc('loyalty_find', { p_cafe: business.id, p_phone: found.phone });
    if (c && (c as Card).found !== false) setFound(c as Card);
  }, [business.id, found]);
  const conn = useCafeChanges(business.id, useCallback(() => { if (!modal) { load(); refreshFound(); } }, [modal, load, refreshFound]));

  const show = (c: Card) => { setFound(c); requestAnimationFrame(() => foundRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); };
  const saved = (c: Card) => { setModal(null); show(c); toast('حُفظ'); load(); };

  async function find(e: FormEvent | null, ph = phone) {
    e?.preventDefault(); setFindErr('');
    if (!ph.trim()) { setFindErr('اكتب رقم جوال الزبون.'); return; }
    setBusy(true);
    const { data: c, error: er } = await sb.rpc('loyalty_find', { p_cafe: business.id, p_phone: ph });
    setBusy(false);
    if (er) { setFindErr(errText(er)); return; }
    if ((c as Card).found === false) { setFound(null); setModal({ k: 'new', phone: ph }); return; }
    show(c as Card);
  }
  async function redeem() {
    if (!found) return;
    if (!await dialogs.confirm(`تسليم المكافأة إلى ${label(found)}؟ سيُخصم من بطاقته ${fmtNum(found.needed)} ${LW.many}.`, { ok: 'تسليم المكافأة', danger: false })) return;
    const { data: c, error: er } = await sb.rpc('loyalty_redeem', { p_cafe: business.id, p_card: found.id });
    if (er) { toast(errText(er), true); return; }
    setFound(c as Card); toast('سُلّمت المكافأة'); load();
  }
  // ختم يدوي من الكاشير (مثلاً طلب دُفع دون ربط البطاقة). الحد للكاشير في القاعدة
  async function stamp() {
    if (!found) return;
    if (!await dialogs.confirm(`إضافة ${LW.one} واحد إلى بطاقة ${label(found)}؟ يظهر عنده فوراً، ويُسجَّل باسمك في سجل التتبع.`, { ok: `إضافة ${LW.one}`, danger: false })) return;
    const { data: c, error: er } = await sb.rpc('loyalty_stamp', { p_cafe: business.id, p_card: found.id, p_note: '' });
    if (er) { toast(errText(er), true); return; }
    setFound(c as Card); toast(`أُضيف ${LW.one} ✓`); load();
  }
  async function copy() {
    if (!found) return;
    try { await navigator.clipboard.writeText(cardUrl(business.slug, found.token)); toast('نُسخ الرابط'); } catch { toast('تعذّر النسخ. استخدم زر واتساب.', true); }
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const s = data.settings, st = data.stats;
  const tabs: Array<[Tab, string]> = boss ? [['customers', 'الزبائن'], ['moves', 'السجل'], ['settings', 'الإعدادات']] : [['moves', 'حركات اليوم']];
  const curTab = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
  const list = data.cards.filter((c) => !q.trim() || (c.name || '').toLowerCase().includes(q.trim().toLowerCase()) || c.phone.includes(q.trim()));
  const left = found ? found.needed - found.stamps : 0;

  return (
    <div>
      <PageHead title="بطاقة الولاء" sub={<>{LW.rule}{s.min_total ? ` (للطلب بقيمة ${fmtPrice(s.min_total)} فما فوق)` : ''} · <b>{fmtNum(s.needed)} {LW.many}</b> <ConnDot conn={conn} /></>}>
        <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'new' })}><Plus size={16} /> بطاقة جديدة</button>
      </PageHead>

      <form className="card panel loy-search" onSubmit={(e) => find(e)} noValidate>
        <input className="input num" inputMode="tel" dir="ltr" maxLength={16} placeholder="09xxxxxxxx" aria-label="رقم جوال الزبون" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={busy}><Search size={16} /> بحث</button>
        <button className="btn" type="button" onClick={() => setScan(true)}><Camera size={16} /> مسح البطاقة</button>
        {findErr && <p className="form-error" role="alert">{findErr}</p>}
      </form>

      <div ref={foundRef}>
        {found && (
          <section className="card panel loy-card">
            <header>
              <div><b>{found.name || 'زبون'}</b><div className="muted num" dir="ltr">{found.phone}</div></div>
              <div className="row row-start">
                {boss && <>
                  <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'edit' })}><Pencil size={14} /> تعديل</button>
                  <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'adjust' })}><SlidersHorizontal size={14} /> {LW.many}</button>
                </>}
                <button className="icon-btn icon-btn-sm" type="button" aria-label="إغلاق البطاقة" title="إغلاق" onClick={() => setFound(null)}><X size={15} /></button>
              </div>
            </header>
            <Stamps c={found} />
            {found.ready ? (
              <div className="loy-reward"><Gift size={18} /> <span>لديه مكافأة جاهزة</span>
                <button className="btn btn-primary btn-sm" type="button" onClick={redeem}>تسليم المكافأة</button></div>
            ) : <p><b className="num">{fmtNum(found.stamps)}</b> من <b className="num">{fmtNum(found.needed)}</b> · يحتاج إلى <b className="num">{fmtNum(left)}</b> {stampWord(left)}</p>}
            {!found.ready && <button className="btn btn-primary loy-stamp-btn" type="button" onClick={stamp}><Stamp size={18} /> إضافة {LW.one}</button>}
            <p className="muted small">حصل على {fmtNum(found.rewards)} {found.rewards === 1 ? 'مكافأة' : 'مكافآت'} · مجموع ما جمعه {fmtNum(found.earned)} · آخر حركة {fmtD(dayOf(found.last_at))}</p>
            <div className="row row-start">
              <a className="btn btn-sm btn-primary" href={waLink(business.name, business.slug, found)} target="_blank" rel="noopener"><Send size={14} /> إرسال البطاقة عبر واتساب</a>
              <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'qr' })}><QrCode size={14} /> رمز QR للزبون</button>
              <button className="btn btn-sm" type="button" onClick={copy}><Copy size={14} /> نسخ الرابط</button>
            </div>
          </section>
        )}
      </div>

      <div className="kpis">
        <Kpi label="بطاقات الزبائن" value={fmtNum(st.cards)} tone="brand" />
        <Kpi label="بطاقات جديدة هذا الشهر" value={fmtNum(st.new_month)} />
        <Kpi label={`${LW.many} هذا الشهر`} value={fmtNum(st.stamps_month)} />
        <Kpi label="مكافآت هذا الشهر" value={fmtNum(st.rewards_month)} />
        <Kpi label="مستحقون لمكافأة" value={fmtNum(st.ready)} tone={st.ready ? 'ok' : undefined} />
      </div>

      <div className="filters"><Seg label="القسم" value={curTab} onChange={setTab} options={tabs} /></div>

      {curTab === 'customers' && (!data.cards.length ? (
        <StateBox title="لا توجد بطاقات بعد"><p>أنشئ بطاقة لأول زبون من «بطاقة جديدة»، أو من نافذة الدفع في الطلبات: اكتب رقمه واضغط «ربط».</p></StateBox>
      ) : (
        <>
          <div className="filters"><label className="search"><Search size={16} aria-hidden /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الرقم…" aria-label="ابحث عن زبون" /></label></div>
          {!list.length ? <p className="empty">لا يوجد زبون بهذا الاسم أو الرقم.</p> : (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>الزبون</th><th>{LW.many}</th><th>مكافآت</th><th>آخر حركة</th><th /></tr></thead>
              <tbody>{list.map((c) => (
                <tr key={c.id}>
                  <td className="cell-title"><b>{c.name || 'زبون'}</b><br /><small className="muted num" dir="ltr">{c.phone}</small></td>
                  <td data-l={LW.many}><span className="row row-start loy-row"><Stamps c={c} small /><span className="num">{fmtNum(c.stamps)}/{fmtNum(c.needed)}</span>{c.ready && <span className="badge is-ok">جاهز</span>}</span></td>
                  <td className="num" data-l="مكافآت">{fmtNum(c.rewards)}</td>
                  <td className="num muted" data-l="آخر حركة">{fmtD(dayOf(c.last_at))}</td>
                  <td className="actions"><button className="btn btn-sm" type="button" onClick={() => show(c)}>فتح</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      ))}

      {curTab === 'moves' && (!data.moves.length ? (
        <StateBox title={`لا توجد حركات${boss ? '' : ' اليوم'}`}><p>تظهر هنا الأختام والمكافآت.</p></StateBox>
      ) : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الوقت</th><th>الزبون</th><th>الحركة</th><th>{LW.many}</th><th>ملاحظة</th><th>الموظف</th></tr></thead>
          <tbody>{data.moves.map((m, i) => {
            const [kl, kc] = KIND[m.kind] || [m.kind, ''];
            return (
              <tr key={i}>
                <td className="num muted">{fmtWhen(m.at)}</td>
                <td className="cell-title"><b>{m.card || 'زبون'}</b><br /><small className="muted num" dir="ltr">{m.phone}</small></td>
                <td data-l="الحركة"><span className={`badge ${kc}`}>{kl}</span></td>
                <td className={`num ${m.delta >= 0 ? 'tone-ok' : 'tone-bad'}`} data-l={LW.many} dir="ltr">{m.delta > 0 ? '+' : '−'}{fmtNum(Math.abs(m.delta))}</td>
                <td className="wrap muted" data-l="ملاحظة">{m.note || '—'}</td>
                <td className="muted" data-l="الموظف">{m.by || '—'}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ))}

      {curTab === 'settings' && <><Settings key={`${s.needed}-${s.reward}-${s.min_total}`} s={s} onSaved={load} /><WheelSettings /></>}

      {scan && <CardScanner onClose={() => setScan(false)} onCard={(c) => { setPhone(c.phone); show(c as Card); }} />}
      {modal?.k === 'new' && <CardForm card={null} phone0={modal.phone} onClose={() => setModal(null)} onDone={saved} />}
      {modal?.k === 'edit' && found && <CardForm card={found} onClose={() => setModal(null)} onDone={saved} />}
      {modal?.k === 'adjust' && found && <AdjustForm card={found} onClose={() => setModal(null)} onDone={saved} />}
      {modal?.k === 'qr' && found && <QrDialog card={found} onClose={() => setModal(null)} />}
    </div>
  );
}
