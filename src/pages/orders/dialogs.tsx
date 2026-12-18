// =========================================================
// نوافذ شاشة الطلبات: الدفع (مع الباقي وبطاقة الولاء)، تعديل الطلب (مباشرة أو بطلب موافقة)،
// النقل والدمج، وإعدادات الطلبات (الطاولات نفسها في صفحة «الطاولات ورموز QR»).
// =========================================================
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Camera, Link2, Plus, Minus, Percent, Printer, Save, Send, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { sb, errText } from '../../lib/supabase';
import { PRIMEVIEW_SITE } from '../../lib/config';
import { cashSteps, fmtNum, fmtPrice, parseDecimal, parseNumber } from '../../lib/format';
import { qrCard, printCards } from '../../lib/qr';
import { isNetError, queueAux } from '../../lib/offline';
import { cutUp, useRoundStep } from '../../lib/round';
import { flowOf, loyaltyOf } from '../../business/identity';
import { CardScanner } from '../../ui/CardScanner';
import { LuckWheel, type WheelResult } from '../../ui/LuckWheel';
import { placeOf, tablesOf, METHODS, type Board, type BoardSettings, type CallsData, type Order, type OrderKind } from '../../lib/orders';
import { identityOf } from '../../business/identity';
import { useBusiness } from '../../session/session';
import { Modal } from '../../ui/dialog';
import { Seg } from '../../ui/kit';
import { Spinner } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { can } from '../../lib/perms';

const PRINT_KEY = 'pv-pay-print';
const printAfter = () => { try { return localStorage.getItem(PRINT_KEY) === '1'; } catch { return false; } };
export const isBoss = (role: string) => role === 'owner' || role === 'manager';
const MIN15 = 15 * 60 * 1000;
/** تعديل أو إلغاء مباشر: طلب غير مدفوع ولم تُطبع فاتورته، جديد أو قيد التحضير، وعمره أقل من ربع ساعة */
export const orderDirect = (o: Order) => !o.paid && !o.printed_at && ['new', 'preparing'].includes(o.status) && Date.now() - new Date(o.created_at).getTime() < MIN15;

// ---------- بطاقة الولاء داخل نافذة الدفع (مع عجلة الحظ) ----------
interface Card { id: number; name: string | null; phone: string; token: string; stamps: number; needed: number; reward: string; ready?: boolean; found?: boolean; free_spins?: number | null }
interface WheelCfg { on: boolean; spin_on: boolean; w_spin: number }
const cardUrl = (slug: string, token: string) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(slug)}&card=${encodeURIComponent(token)}`;
function LoyaltyBox({ o, onWheel }: { o: Order; onWheel: (pct: number) => void }) {
  const { business, profile } = useBusiness();
  const LW = loyaltyOf(profile.kind);
  const [phone, setPhone] = useState(o.phone || '');
  const [newName, setNewName] = useState('');
  const [state, setState] = useState<'idle' | 'ask' | Card>('idle');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [wheel, setWheel] = useState<WheelCfg | null>(null);
  const [showWheel, setShowWheel] = useState(false);
  const linkedPhone = o.card?.phone;
  // إعدادات العجلة، وبيانات البطاقة المربوطة مسبقاً بالطلب (لمعرفة هل لديها مكافأة أو لفّة مجانية)
  useEffect(() => {
    sb.rpc('wheel_get', { p_cafe: business.id }).then(({ data }) => { if (data) setWheel(data as WheelCfg); });
  }, [business.id]);
  useEffect(() => {
    if (!linkedPhone) return;
    sb.rpc('loyalty_find', { p_cafe: business.id, p_phone: linkedPhone }).then(({ data }) => { if (data && (data as Card).found !== false) setState(data as Card); });
  }, [business.id, linkedPhone]);

  async function attach(c: Card) {
    const { error } = await sb.rpc('loyalty_attach', { p_cafe: business.id, p_order: o.id, p_card: c.id });
    if (error) { setErr(errText(error)); return; }
    setState(c);
  }
  async function find(ph = phone) {
    setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('loyalty_find', { p_cafe: business.id, p_phone: ph });
    if (error) setErr(errText(error));
    else if ((data as Card).found === false) setState('ask');
    else await attach(data as Card);
    setBusy(false);
  }
  async function create() {
    setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('loyalty_card_create', { p_cafe: business.id, p_phone: phone, p_name: newName });
    if (error) setErr(errText(error)); else await attach(data as Card);
    setBusy(false);
  }
  async function spin(card: Card): Promise<WheelResult | null> {
    setErr('');
    const { data, error } = await sb.rpc('wheel_spin', { p_cafe: business.id, p_card: card.id, p_order: o.id });
    if (error) { setErr(errText(error)); return null; }
    const r = data as WheelResult & { card: Card };
    setState((s) => (typeof s === 'object' ? { ...s, ...r.card } : s));
    return r;
  }

  if (typeof state === 'object') {
    const card = state;
    const canSpin = !!wheel?.on && (!!card.ready || (card.free_spins ?? 0) > 0);
    const msg = `أهلاً${card.name ? ` ${card.name}` : ''}\nهذه بطاقة الولاء الخاصة بك في ${business.name}: ${LW.rule}، وعند اكتمال ${fmtNum(card.needed)} ${LW.many} تحصل على مكافأة.\nافتحها من هنا واحفظها:\n${cardUrl(business.slug, card.token)}`;
    return (
      <div className="loy-box">
        <p className="loy-linked"><b>{card.name || card.phone}</b> · {fmtNum(card.stamps)}/{fmtNum(card.needed)} {LW.one}
          {o.card ? (o.card.stamped ? '' : `، ويُضاف له ${LW.one === 'ختم' ? 'ختم' : 'وردة'} عند الدفع`) : `، ويُضاف له ${LW.one === 'ختم' ? 'ختم' : 'وردة'} عند الدفع`}
          {card.ready ? ' · لديه مكافأة جاهزة' : ''}{(card.free_spins ?? 0) > 0 ? ` · لديه ${fmtNum(card.free_spins!)} ${card.free_spins === 1 ? 'لفّة مجانية' : 'لفّات مجانية'}` : ''}</p>
        {canSpin && !showWheel && <button className="btn btn-sm btn-primary" type="button" onClick={() => setShowWheel(true)}><Sparkles size={14} /> لفّ عجلة الحظ</button>}
        {showWheel && wheel && <LuckWheel spinOn={wheel.spin_on && wheel.w_spin > 0} onSpin={() => spin(card)} onDone={(r) => { if (r.kind === 'pct' && r.pct) onWheel(r.pct); }} />}
        {!o.card && <a className="btn btn-sm" href={`https://wa.me/963${String(card.phone).slice(1)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener"><Send size={14} /> أرسل له بطاقته عبر واتساب</a>}
        {err && <p className="form-error">{err}</p>}
      </div>
    );
  }
  if (o.card) return <p className="loy-linked">مربوط ببطاقة <b>{o.card.name || o.card.phone}</b> · {LW.one === 'ختم' ? 'يحصل على ختم' : 'تُضاف له وردة'} عند الدفع</p>;
  return (
    <div className="loy-box">
      <label className="field"><span>بطاقة الولاء (رقم جوال {'الزبون'}، اختياري)</span>
        <span className="row qty-row"><input className="input num" inputMode="tel" dir="ltr" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxx" />
          <button className="btn btn-sm" type="button" disabled={busy || !phone.trim()} onClick={() => find()}><Link2 size={14} /> ربط</button>
          <button className="btn btn-sm" type="button" disabled={busy} onClick={() => setScan(true)}><Camera size={14} /> مسح</button></span></label>
      {scan && <CardScanner onClose={() => setScan(false)} onCard={(c) => { setPhone(c.phone); attach(c as Card); }} />}
      {state === 'ask' && <>
        <p className="muted small">ليست لديه بطاقة. هل ننشئ له واحدة؟</p>
        <span className="row qty-row"><input className="input" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="اسم الزبون (اختياري)" aria-label="اسم الزبون" />
          <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={create}><Plus size={14} /> بطاقة جديدة</button></span>
      </>}
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}

/** queued: حُفظ الدفع على الجهاز دون إنترنت */
export interface Paid extends Order { got: number | null; change: number | null; print: boolean; queued?: boolean }
const DISC_STEPS = [5, 10, 15, 20, 25, 50];
/** localRef: طلب محفوظ على الجهاز لم يصل بعد، فيُحفظ دفعه معه ويُرسل بعده */
export function PayDialog({ o, localRef, onClose, onPaid }: { o: Order; localRef?: string; onClose: () => void; onPaid: (d: Paid) => void }) {
  const { business } = useBusiness();
  // خصم محفوظ من «تعديل الطلب»: يظهر جاهزاً، والمبلغ الأساسي قبل الخصم
  const had = Number(o.discount_pct) > 0;
  const base = Number(o.total) + (had ? Number(o.discount || 0) : 0);
  const [method, setMethod] = useState<'cash' | 'card' | 'transfer'>('cash');
  const [got, setGot] = useState('');
  const [print, setPrint] = useState(printAfter());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // خصم بنسبة مع سبب. جائزة عجلة الحظ تملؤه وحدها
  const [wheelPct, setWheelPct] = useState<number | null>(o.wheel_pct ?? null);
  // جائزة العجلة لا تُطبَّق وحدها أبداً: الكاشير يطبّقها بنفسه إن أراد
  const [disc, setDisc] = useState(had ? { on: true, pct: String(Number(o.discount_pct)), reason: o.discount_reason || '' } : { on: false, pct: '', reason: '' });
  const pct = disc.on ? parseDecimal(disc.pct) : null;
  const pctOk = pct != null && !Number.isNaN(pct) && pct > 0 && pct <= 100;
  const step = useRoundStep(business.id);
  const cut = pctOk ? cutUp(base, pct!, step) : 0;   // الإجمالي بعد الخصم مقرَّب للأعلى (pv_0097)
  const total = base - cut;
  const quick = cashSteps(total);
  const g = parseNumber(got);
  async function pay() {
    if (disc.on && disc.pct.trim()) {
      if (!pctOk) { setErr('نسبة الخصم من 1 إلى 100.'); return; }
      if (pct !== wheelPct && disc.reason.trim().length < 3) { setErr('اكتب سبب الخصم (3 أحرف على الأقل).'); return; }
    }
    if (method === 'cash' && g !== null && g < total) { setErr('المبلغ المستلم أقل من المطلوب.'); return; }
    setBusy(true);
    // بلا نسبة = يبقى المحفوظ، 0 = إلغاء خصم كان محفوظاً
    const sendPct = pctOk ? pct : had ? 0 : null;
    const cash = method === 'cash' && g !== null;
    const offline = !!localRef || !navigator.onLine;
    const { data, error } = offline ? { data: null, error: null }
      : await sb.rpc('order_pay', { p_cafe: business.id, p_id: o.id, p_method: method, p_pct: sendPct, p_reason: pctOk ? disc.reason.trim() : null });
    setBusy(false);
    if (error && !isNetError(error)) { setErr(errText(error)); return; }
    try { localStorage.setItem(PRINT_KEY, print ? '1' : '0'); } catch { /* تجاهل */ }
    if (offline || error) {
      // الخصم يُحسب ويُتحقق منه في الخادم: لا يُحفظ دون اتصال إلا الخصم المسجَّل على الطلب كما هو
      if (pctOk ? !had || pct !== Number(o.discount_pct) : had) { setErr('الخصم الجديد يحتاج إلى الإنترنت. أكّد الدفع دون خصم، أو انتظر عودة الاتصال.'); return; }
      try {
        queueAux(business.id, { op: 'pay', title: localRef ? `دفع ${placeOf(o)}` : `دفع الطلب #${fmtNum(o.no)}`, sub: localRef ? '' : placeOf(o), total, method, orderId: localRef ? null : o.id, orderRef: localRef ?? null, args: {} });
      } catch (e) { setErr(errText(e)); return; }
      onPaid({ ...o, paid: true, pay_method: method, total, got: cash ? g : null, change: cash ? g! - total : null, print, queued: true });
      return;
    }
    const paidTotal = Number((data as Order).total);
    onPaid({ ...(data as Order), got: cash ? g : null, change: cash ? g! - paidTotal : null, print });
  }
  return (
    <Modal title={localRef ? `دفع ${placeOf(o)}` : `دفع #${o.no}`} onClose={onClose}>
      <div className="form">
        <p className="pay-total money">{cut > 0 && <span className="pay-was">{fmtPrice(base)}</span>}{fmtPrice(total)}</p>
        {wheelPct && !disc.on ? <p className="banner">جائزة عجلة الحظ لهذا الطلب: خصم {wheelPct}%. تُطبَّق فقط إن ضغطت «إضافة خصم» واخترتها.</p> : null}
        {localRef ? <p className="banner is-warn">الطلب محفوظ على هذا الجهاز. يُحفظ دفعه معه ويُرسلان عند عودة الإنترنت.</p> : !disc.on
          ? <button className="link-btn" type="button" onClick={() => setDisc({ ...disc, on: true })}><Percent size={14} /> إضافة خصم</button>
          : (
            <div className="pay-disc">
              <div className="row"><b>خصم على الفاتورة</b><span className="spacer" />
                <button className="link-btn" type="button" onClick={() => setDisc({ on: false, pct: '', reason: '' })}><X size={14} /> إلغاء الخصم</button></div>
              <div className="chips">{DISC_STEPS.map((p) => <button key={p} type="button" className={`chip num${pct === p ? ' is-on' : ''}`} onClick={() => setDisc({ ...disc, pct: String(p) })}>{p}%</button>)}</div>
              <div className="form-2">
                <label className="field"><span>النسبة %</span><input className="input num" inputMode="decimal" dir="ltr" value={disc.pct} onChange={(e) => setDisc({ ...disc, pct: e.target.value })} placeholder="10" /></label>
                <label className="field"><span>سبب الخصم</span><input className="input" maxLength={120} value={disc.reason} onChange={(e) => setDisc({ ...disc, reason: e.target.value })} placeholder="مثلاً: زبون دائم" /></label>
              </div>
              {cut > 0 && <p className="pay-net"><span>الخصم</span><span className="money">−{fmtPrice(cut)}</span></p>}
              {wheelPct ? <small className="muted">جائزة عجلة الحظ لهذا الطلب: خصم {wheelPct}%.</small> : <small className="muted">يُسجَّل الخصم وسببه في سجل التتبع.</small>}
            </div>
          )}
        <Seg label="طريقة الدفع" value={method} onChange={setMethod} options={Object.entries(METHODS) as Array<['cash' | 'card' | 'transfer', string]>} />
        {method === 'cash' && <>
          <label className="field"><span>المبلغ المستلم (اختياري، لحساب الباقي)</span><input className="input num" inputMode="numeric" dir="ltr" value={got} onChange={(e) => setGot(e.target.value)} placeholder={fmtNum(total)} autoFocus /></label>
          <div className="chips">{quick.map((x) => <button key={x} className="chip num" type="button" onClick={() => setGot(fmtNum(x))}>{fmtNum(x)}</button>)}</div>
          {g !== null && <p className={`diff-box ${g < total ? 'is-bad' : 'is-ok'}`}>{g < total ? `ينقص ${fmtPrice(total - g)}` : `الباقي: ${fmtPrice(g - total)}`}</p>}
        </>}
        {business.modules?.loyalty && !localRef && <LoyaltyBox o={o} onWheel={(p) => setWheelPct(p)} />}
        <label className="check"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> اطبع الفاتورة بعد الدفع</label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={pay}>{busy ? 'جارٍ التسجيل…' : 'تأكيد الدفع'}</button>
      </div>
    </Modal>
  );
}

// ---------- تعديل الطلب ----------
interface MenuItem { id: number; name: string; price: number; offer_price: number | null; available: boolean; price_out?: number | null; offer_out?: number | null }
// سعر الصنف حسب نوع الطلب (نفس منطق الخادم): السفري والكاونتر بسعرهما الخاص إن وُجد
const kindPrice = (it: MenuItem, kind: string) => (kind !== 'table' && it.price_out != null ? (it.offer_out ?? it.price_out) : (it.offer_price ?? it.price));
export function EditDialog({ o, canPrice = false, onClose, onDone }: { o: Order; canPrice?: boolean; onClose: () => void; onDone: (d: Order | true) => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const origPct = Number(o.discount_pct) || 0;
  const [disc, setDisc] = useState({ pct: origPct ? String(origPct) : '', reason: o.discount_reason || '' });
  const dPct = disc.pct.trim() ? parseDecimal(disc.pct) : 0;
  const dOk = dPct != null && !Number.isNaN(dPct) && dPct >= 0 && dPct <= 100;
  const discChanged = dOk && (dPct !== origPct || (dPct > 0 && disc.reason.trim() !== (o.discount_reason || '')));
  // الخصم الجديد للمالك والمدير، أو للكاشير المسموح له بالأسعار؛ وإلا يُرسل للموافقة
  const discNeedsOk = discChanged && dPct! > 0 && !isBoss(business.role) && !canPrice;
  const direct = (can(business, 'orders') || orderDirect(o)) && !discNeedsOk;
  const [lines, setLines] = useState(o.lines.map((l) => ({ ...l, note: l.note || '', orig: { qty: l.qty, note: l.note || '' } })));
  const [added, setAdded] = useState<Array<{ item: number; name: string; price: number; qty: number }>>([]);
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [q, setQ] = useState('');
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const step = useRoundStep(business.id);
  useEffect(() => { sb.rpc('menu_admin', { p_cafe: business.id }).then(({ data, error }) => { if (error) setErr(errText(error)); else setMenu((data as { items: MenuItem[] }).items); }); }, [business.id]);
  const gross = lines.reduce((a, l) => a + l.price * l.qty, 0) + added.reduce((a, x) => a + x.price * x.qty, 0);
  const cut = dOk && dPct! > 0 ? cutUp(gross, dPct!, step) : 0;   // مقرَّب للأعلى كما في القاعدة
  const total = gross - cut;
  const tiles = (menu || []).filter((it) => it.available && (!q.trim() || it.name.toLowerCase().includes(q.trim().toLowerCase())));
  async function save() {
    setErr('');
    const ops: { lines: Array<Record<string, unknown>>; add: Array<Record<string, unknown>>; discount?: { pct: number; reason: string } } = { lines: [], add: added.map((x) => ({ item: x.item, qty: x.qty, note: '' })) };
    if (!dOk) { setErr('نسبة الخصم من 0 إلى 100.'); return; }
    if (discChanged) {
      if (dPct! > 0 && disc.reason.trim().length < 3) { setErr('اكتب سبب الخصم (3 أحرف على الأقل).'); return; }
      ops.discount = { pct: dPct!, reason: disc.reason.trim() };
    }
    lines.forEach((l) => {
      const ch: Record<string, unknown> = {};
      if (l.qty !== l.orig.qty) ch.qty = l.qty;
      if (l.qty && l.note.trim() !== l.orig.note) ch.note = l.note.trim();
      if (Object.keys(ch).length) ops.lines.push({ id: l.id, ...ch });
    });
    if (!ops.lines.length && !ops.add.length && !ops.discount) { setErr('لم تغيّر شيئاً.'); return; }
    if (!lines.some((l) => l.qty) && !added.length) { setErr('لا يمكن أن يبقى الطلب فارغاً. لإلغائه استخدم «إلغاء».'); return; }
    if (!direct && why.trim().length < 3) { setErr('اكتب سبب التعديل (3 أحرف على الأقل).'); return; }
    setBusy(true);
    if (direct) {
      const { data, error } = await sb.rpc('order_edit', { p_cafe: business.id, p_id: o.id, p_ops: ops, p_reason: why.trim() });
      setBusy(false);
      if (error) { setErr(errText(error)); return; }
      toast(`عُدّل الطلب #${o.no}${(data as Order).ticket_at ? '' : ' · اطبع ورقة مطبخ جديدة'}`);
      onDone(data as Order);
    } else {
      const { error } = await sb.rpc('request_create', { p_cafe: business.id, p_kind: 'order_edit', p_target: o.id, p_payload: ops, p_reason: why.trim() });
      setBusy(false);
      if (error) { setErr(errText(error)); return; }
      toast('أُرسل التعديل إلى المالك والمدير، ولن يتغير شيء حتى يوافق أحدهما');
      onDone(true);
    }
  }
  return (
    <Modal title={`تعديل الطلب #${o.no}`} onClose={onClose} wide>
      <div className="form">
        {!direct && <p className="banner is-warn">مضى على هذا الطلب أكثر من ربع ساعة، أو طُبعت فاتورته، أو أصبح جاهزاً: يُرسل التعديل إلى المالك أو المدير، ولا يتغير شيء حتى يوافق أحدهما.</p>}
        <div className="edit-lines">
          {lines.map((l, i) => (
            <div key={l.id} className={`edit-line${l.qty ? '' : ' is-removed'}`}>
              <div className="row edit-line-head"><b>{l.name}</b><span className="money muted">{l.qty ? fmtPrice(l.price * l.qty) : 'محذوف'}</span></div>
              <div className="row edit-line-ctrl">
                <span className="stepper">
                  <button className="icon-btn icon-btn-sm" type="button" aria-label="أنقص" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(0, x.qty - 1) } : x)))}><Minus size={14} /></button>
                  <b className="num">{fmtNum(l.qty)}</b>
                  <button className="icon-btn icon-btn-sm" type="button" aria-label="زد" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.min(50, x.qty + 1) } : x)))}><Plus size={14} /></button>
                </span>
                {l.qty ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: 0 } : x)))}><Trash2 size={14} /> احذف</button>
                  : <button className="btn btn-sm" type="button" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: x.orig.qty } : x)))}><Undo2 size={14} /> استرجاع</button>}
              </div>
              {l.qty > 0 && <input className="input input-sm" maxLength={200} value={l.note} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} placeholder="ملاحظة (اختياري)" aria-label={`ملاحظة ${l.name}`} />}
            </div>
          ))}
          {added.map((x, i) => (
            <div key={x.item} className="edit-line is-added">
              <div className="row edit-line-head"><b>+ {x.name}</b><span className="money muted">{fmtPrice(x.price * x.qty)}</span></div>
              <span className="stepper">
                <button className="icon-btn icon-btn-sm" type="button" aria-label="أنقص" onClick={() => setAdded(x.qty <= 1 ? added.filter((_, j) => j !== i) : added.map((y, j) => (j === i ? { ...y, qty: y.qty - 1 } : y)))}><Minus size={14} /></button>
                <b className="num">{fmtNum(x.qty)}</b>
                <button className="icon-btn icon-btn-sm" type="button" aria-label="زد" onClick={() => setAdded(added.map((y, j) => (j === i ? { ...y, qty: Math.min(50, y.qty + 1) } : y)))}><Plus size={14} /></button>
              </span>
            </div>
          ))}
        </div>
        <details className="edit-add"><summary className="btn btn-sm"><Plus size={14} /> أضف {identityOf(business.kind).item}</summary>
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ابحث عن ${identityOf(business.kind).item}…`} aria-label={`ابحث عن ${identityOf(business.kind).item}`} />
          {!menu ? <Spinner /> : <div className="pos-tiles pos-tiles-sm">{tiles.map((it) => (
            <button key={it.id} className="pos-tile" type="button" onClick={() => {
              const ex = added.find((x) => x.item === it.id);
              setAdded(ex ? added.map((x) => (x === ex ? { ...x, qty: Math.min(50, x.qty + 1) } : x)) : [...added, { item: it.id, name: it.name, price: kindPrice(it, o.kind), qty: 1 }]);
            }}><b>{it.name}</b><small className="money">{fmtPrice(kindPrice(it, o.kind))}</small></button>
          ))}</div>}
        </details>
        <div className="pay-disc edit-disc">
          <div className="row"><b><Percent size={14} aria-hidden /> خصم على الفاتورة</b><span className="spacer" />
            {disc.pct.trim() !== '' && <button className="link-btn" type="button" onClick={() => setDisc({ pct: '', reason: '' })}><X size={14} /> إلغاء الخصم</button>}</div>
          <div className="chips">{DISC_STEPS.map((p) => <button key={p} type="button" className={`chip num${dPct === p ? ' is-on' : ''}`} onClick={() => setDisc({ ...disc, pct: String(p) })}>{p}%</button>)}</div>
          <div className="form-2">
            <label className="field"><span>النسبة %</span><input className="input num" inputMode="decimal" dir="ltr" value={disc.pct} onChange={(e) => setDisc({ ...disc, pct: e.target.value })} placeholder="0" /></label>
            <label className="field"><span>سبب الخصم</span><input className="input" maxLength={120} value={disc.reason} onChange={(e) => setDisc({ ...disc, reason: e.target.value })} placeholder="مثلاً: زبون دائم" /></label>
          </div>
          {cut > 0 && <p className="pay-net"><span>الخصم</span><span className="money">−{fmtPrice(cut)}</span></p>}
          {discNeedsOk && <small className="muted">الخصم يحتاج إلى موافقة المالك أو المدير، فيُرسل التعديل إليهما.</small>}
        </div>
        <div className="row edit-total"><span>الإجمالي</span><span className="money">{fmtPrice(o.total)} ← <b>{fmtPrice(total)}</b></span></div>
        <label className="field"><span>سبب التعديل{direct ? ' (اختياري)' : ''}</span><input className="input" maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="مثلاً: طلب الزبون إضافة" /></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={save}>{direct ? <><Save size={16} /> حفظ التعديل</> : <><Send size={16} /> إرسال للموافقة</>}</button>
      </div>
    </Modal>
  );
}

// ---------- النقل والدمج ----------
export function MoveDialog({ o, settings, onClose, onDone }: { o: Order; settings: BoardSettings; onClose: () => void; onDone: (msg: string, d?: Order) => void }) {
  const { business, profile } = useBusiness();
  const [today, setToday] = useState<Order[] | null>(null);
  const [kind, setKind] = useState<OrderKind>(o.kind);
  const [table, setTable] = useState('');
  const [into, setInto] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const T = tablesOf(settings);
  useEffect(() => { sb.rpc('orders_board', { p_cafe: business.id, p_scope: 'today' }).then(({ data, error }) => { if (error) setErr(errText(error)); else setToday((data as Board).orders); }); }, [business.id]);
  const open = (today || []).filter((x) => (x.status !== 'cancelled' && x.status !== 'done') || (x.status === 'done' && !x.paid));
  const busyTables = new Set(open.filter((x) => x.kind === 'table' && x.id !== o.id).map((x) => x.table));
  const others = open.filter((x) => x.id !== o.id && !x.paid);
  const fl = flowOf(profile.kind);
  const kinds: Array<[OrderKind, string]> = profile.dineIn ? [['table', 'طاولة'], ['counter', fl.kinds.counter], ['takeaway', fl.kinds.takeaway]] : [['counter', fl.kinds.counter], ['takeaway', fl.kinds.takeaway]];
  async function move() {
    if (kind === 'table' && !table) { setErr('اختر الطاولة الجديدة.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('order_move', { p_cafe: business.id, p_id: o.id, p_kind: kind, p_table: kind === 'table' ? Number(table) : null });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(`نُقل الطلب #${o.no} إلى ${placeOf(data as Order)}`, data as Order);
  }
  async function merge() {
    if (!into) return;
    setBusy(true);
    const { data, error } = await sb.rpc('order_merge', { p_cafe: business.id, p_from: o.id, p_into: into });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const d = data as Order;
    onDone(`ضُمّ الطلب #${o.no} إلى الطلب #${d.no} · الإجمالي ${fmtPrice(d.total)}`);
  }
  return (
    <Modal title={`${o.paid ? 'نقل' : 'نقل أو دمج'} الطلب #${o.no}`} onClose={onClose}>
      {!today && !err ? <Spinner /> : (
        <div className="form">
          <h4>نقل إلى مكان آخر <small className="muted">(حالياً: {placeOf(o)})</small></h4>
          <Seg label="المكان" value={kind} onChange={setKind} options={kinds} />
          {kind === 'table' && (
            <select className="input" value={table} onChange={(e) => setTable(e.target.value)} aria-label="الطاولة الجديدة">
              <option value="">اختر الطاولة</option>
              {Array.from({ length: Math.max(settings.tables, 1) }, (_, i) => i + 1).filter((t) => !(o.kind === 'table' && o.table === t))
                .map((t) => <option key={t} value={t}>{T.text(t)}{T.off(t) ? ' (موقوفة)' : ''}{busyTables.has(t) ? ' (عليها طلب)' : ''}</option>)}
            </select>
          )}
          <button className="btn" type="button" disabled={busy} onClick={move}>نقل</button>
          {!o.paid && <>
            <hr className="sep" />
            <h4>دمج مع طلب آخر (فاتورة واحدة)</h4>
            <p className="muted small">تُضاف بنود هذا الطلب إلى الطلب الذي تختاره، ويُغلق هذا الطلب. مفيد عندما تريد طاولتان الدفع معاً.</p>
            {others.length ? <>
              <div className="mv-list" role="radiogroup" aria-label="الطلب الذي سيُضم إليه">
                {others.map((x) => (
                  <label key={x.id} className={`mv-pick${into === x.id ? ' is-on' : ''}`}>
                    <input type="radio" name="into" checked={into === x.id} onChange={() => setInto(x.id)} />
                    <span><b>{placeOf(x)}</b> <span className="muted num">#{fmtNum(x.no)}</span><br /><small className="muted">{x.lines.map((l) => `${l.qty}× ${l.name}`).join('، ').slice(0, 70)}</small></span>
                    <b className="money">{fmtPrice(x.total)}</b>
                  </label>
                ))}
              </div>
              <button className="btn btn-primary btn-block" type="button" disabled={!into || busy} onClick={merge}>دمج</button>
            </> : <p className="muted">لا توجد اليوم طلبات أخرى مفتوحة وغير مدفوعة.</p>}
          </>}
          {err && <p className="form-error" role="alert">{err}</p>}
        </div>
      )}
    </Modal>
  );
}

// ---------- الإعدادات ورموز الطاولات ----------
const tableUrl = (slug: string, n: number) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(slug)}${n ? `&t=${n}` : ''}`;
export function SettingsDialog({ settings, calls, onClose, onSaved }: {
  settings: BoardSettings; calls: CallsData['settings']; onClose: () => void;
  onSaved: (s: BoardSettings, c: CallsData['settings']) => void;
}) {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dineIn = profile.dineIn;
  const [accepting, setAccepting] = useState(settings.accepting);
  const [takeaway, setTakeaway] = useState(settings.takeaway);
  const [cashierPrice, setCashierPrice] = useState(!!settings.cashier_price);
  const [cs, setCs] = useState(calls);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    const n = settings.tables;   // الطاولات تُدار من صفحة «الطاولات ورموز QR»
    setBusy(true);
    let { error } = await sb.rpc('order_settings_save', { p_cafe: business.id, p_tables: n, p_accepting: accepting, p_takeaway: takeaway });
    if (!error && cashierPrice !== !!settings.cashier_price) ({ error } = await sb.rpc('order_price_setting', { p_cafe: business.id, p_allow: cashierPrice }));
    if (!error && dineIn && (['waiter', 'charcoal', 'bill'] as const).some((k) => cs[k] !== !!calls[k])) {
      ({ error } = await sb.rpc('calls_settings_save', { p_cafe: business.id, p_waiter: cs.waiter, p_charcoal: cs.charcoal, p_bill: cs.bill }));
    }
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    toast('حُفظت الإعدادات');
    onSaved({ ...settings, tables: n, accepting, takeaway, cashier_price: cashierPrice }, cs);
  }
  async function printGeneral() {
    const cv = await qrCard({ name: business.name, brand_color: business.brand_color }, tableUrl(business.slug, 0), { line: takeaway ? (dineIn ? 'امسح الرمز واطلب سفري' : 'امسح الرمز واطلب') : `امسح الرمز لعرض ${profile.catalog}` });
    await printCards([cv, cv, cv, cv]);
  }
  return (
    <Modal title={dineIn ? 'الطاولات والإعدادات' : 'إعدادات الطلبات'} onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        {dineIn && <p className="banner is-info small">الطاولات وأسماؤها ورموزها في صفحة مستقلة: <Link to="/tables" onClick={onClose}>الطاولات ورموز QR</Link>.</p>}
        <label className="switch-row"><input type="checkbox" checked={accepting} onChange={(e) => setAccepting(e.target.checked)} /><span><b>استقبال الطلبات من صفحة الزبائن</b><small className="muted">يطلب {profile.customer} من جواله، ويصلك الطلب هنا مع صوت.</small></span></label>
        <label className="switch-row"><input type="checkbox" checked={takeaway} onChange={(e) => setTakeaway(e.target.checked)} /><span><b>{dineIn ? 'الطلب السفري' : 'الطلب للاستلام أو التوصيل'} من صفحة الزبائن</b><small className="muted">بالاسم ورقم الجوال.</small></span></label>
        <label className="switch-row"><input type="checkbox" checked={cashierPrice} onChange={(e) => setCashierPrice(e.target.checked)} /><span><b>يستطيع الكاشير تغيير سعر البيع وإضافة سطر يدوي</b><small className="muted">يُسجَّل كل تغيير في سجل التتبع.</small></span></label>
        {dineIn && (
          <fieldset className="field-set"><legend>أزرار النداء في صفحة الطاولة</legend>
            <label className="check"><input type="checkbox" checked={cs.waiter} onChange={(e) => setCs({ ...cs, waiter: e.target.checked })} /> نداء الكرسون</label>
            <label className="check"><input type="checkbox" checked={cs.bill} onChange={(e) => setCs({ ...cs, bill: e.target.checked })} /> طلب الحساب</label>
            <label className="check"><input type="checkbox" checked={cs.charcoal} onChange={(e) => setCs({ ...cs, charcoal: e.target.checked })} /> تغيير الفحم (للأماكن التي تقدّم الأراكيل)</label>
          </fieldset>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
        <hr className="sep" />
        <h4>رموز QR</h4>
        <p className="muted small">{dineIn ? 'رمز عام للسفري أو الباب. رموز الطاولات في صفحة «الطاولات ورموز QR».' : 'رمز عام يفتح صفحة الزبائن.'}</p>
        <div className="row row-start">
          <button className="btn btn-sm" type="button" onClick={printGeneral}><Printer size={14} /> {dineIn ? 'رمز السفري / المنيو العام' : 'طباعة الرمز العام'}</button>
        </div>
      </form>
    </Modal>
  );
}

