// =========================================================
// «الطلبات والبيع» (الكاشير): الطلبات اللحظية من صفحة الزبائن ومن نقطة البيع، الدفع، الطباعة،
// التعديل والإلغاء (بموافقة عند الحاجة)، النقل والدمج، نداءات الطاولات، والعمل دون إنترنت.
// الصلاحيات والأسعار في القاعدة (pv_0006، pv_0013، pv_0015).
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bell, BellOff, ChefHat, Clock, FileText, Pencil, Plus, Printer, RefreshCw, Search, Settings, Shuffle, Wallet, WifiOff, X } from 'lucide-react';
import { addDays, today } from '../../lib/dates';
import { search } from '../../lib/search';
import { sb, errText } from '../../lib/supabase';
import { fmtNum, fmtPrice, fmtTime } from '../../lib/format';
import { autoPrintOn, kitchenTpl, printInvoice, printInvoiceLocal, printKitchen, printThermal, setAutoPrint } from '../../lib/print';
import { dropFromOutbox, markPrinted, dropAux, auxbox, retryItem, useOutbox, type AuxItem, type OutItem } from '../../lib/offline';
import { flowOf } from '../../business/identity';
import { CALL, CALL_LATE, METHODS, STATUS, elapsed, lateClass, minutesSince, placeOf, setStatus, useCalls, useNow, useOrdersFeed, type Order, type OrderKind, type OrderStatus } from '../../lib/orders';
import { toggleSound, useSound } from '../../lib/sound';
import { useBusiness } from '../../session/session';
import { useDialogs } from '../../ui/dialog';
import { ConnDot, PageHead, Seg } from '../../ui/kit';
import { Spinner, StateBox } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { AuxList } from '../../ui/AuxList';
import Pos from './Pos';
import { EditDialog, MoveDialog, PayDialog, SettingsDialog, orderDirect, type Paid } from './dialogs';
import { can } from '../../lib/perms';

type View = 'active' | 'new' | 'preparing' | 'ready' | 'unpaid' | 'today' | 'history';
type PayF = 'all' | 'paid' | 'unpaid' | 'cash' | 'card' | 'transfer';
const PAY_F: Array<[PayF, string]> = [['all', 'كل حالات الدفع'], ['paid', 'مدفوع'], ['unpaid', 'غير مدفوع'], ['cash', 'نقداً'], ['card', 'بطاقة'], ['transfer', 'تحويل']];
interface Pending { order_id: number | null; summary: string; by: string; status: string }

export function SoundBtn() {
  const s = useSound();
  return (
    <button className={`btn btn-sm${s === 'on' ? ' is-on' : ''}`} type="button" aria-pressed={s !== 'off'} onClick={toggleSound}>
      {s === 'off' ? <><BellOff size={15} /> الصوت متوقف</> : s === 'on' ? <><Bell size={15} /> الصوت مفعّل</> : <><Bell size={15} /> اضغط لتفعيل الصوت</>}
    </button>
  );
}
export function AutoPrintBtn() {
  const toast = useToast();
  const [on, setOn] = useState(autoPrintOn());
  return (
    <button className={`btn btn-sm${on ? ' is-on' : ''}`} type="button" aria-pressed={on} title="تُطبع ورقة المطبخ تلقائياً لكل طلب جديد (على هذا الجهاز فقط)"
      onClick={() => { setAutoPrint(!on); setOn(!on); toast(!on ? 'ستُطبع ورقة مطبخ تلقائياً لكل طلب جديد على هذا الجهاز' : 'أُوقفت الطباعة التلقائية على هذا الجهاز'); }}>
      <Printer size={15} /> الطباعة التلقائية: {on ? 'مفعّلة' : 'متوقفة'}
    </button>
  );
}
export function Timer({ since }: { since: string }) {
  useNow();
  return <span className="timer num">{elapsed(since)}</span>;
}

/** طلب محفوظ على الجهاز بشكل طلب عادي (لنافذة الدفع والفاتورة) */
const localOrder = (it: OutItem): Order => ({
  id: 0, no: 0, kind: it.view.kind as OrderKind, table: it.view.table, name: it.view.name, note: it.view.note, status: 'new', created_at: new Date(it.at).toISOString(),
  total: it.view.total, paid: false, pay_method: null, ticket_at: null, printed_at: null, lines: it.view.lines.map((l, i) => ({ id: i, ...l })),
});

function OrderCard({ o, fresh, pending, payWait = false, canPay, boss, dineIn, kind, act }: {
  o: Order; fresh: boolean; pending?: Pending; payWait?: boolean; canPay: boolean; boss: boolean; dineIn: boolean; kind: string;
  act: (k: 'to' | 'pay' | 'unpay' | 'cancel' | 'ticket' | 'invoice' | 'edit' | 'move', o: Order, to?: Order['status']) => void;
}) {
  useNow(5000);
  const flow = flowOf(kind);
  const live = ['new', 'preparing', 'ready'].includes(o.status);
  const timing = o.status === 'new' || o.status === 'preparing';
  const unpaid = !o.paid && o.status !== 'cancelled';
  return (
    <article className={`card order-card ${lateClass(o)}${fresh ? ' is-fresh' : ''}${live ? '' : ' is-off'}`}>
      <header className="order-head">
        <b>{placeOf(o, flow)}</b>
        <span className="muted small num">#{fmtNum(o.no)} · {fmtTime(o.created_at)}</span>
        {timing ? <Timer since={o.created_at} /> : null}
      </header>
      <div className="order-body">
        {o.lines.map((l) => (
          <div key={l.id} className="order-line"><span className="q num">{fmtNum(l.qty)}×</span> {l.name}
            {l.manual && <span className="badge">يدوي</span>}
            {!l.manual && l.menu_price != null && l.price !== l.menu_price && <span className="badge is-warn">سعر خاص <span className="num">{fmtNum(l.price)}</span></span>}
            {l.note && <span className="order-note">{l.note}</span>}
          </div>
        ))}
        {o.note && <div className="order-line order-note">ملاحظة: {o.note}</div>}
        {o.card && <div className="order-line muted small">بطاقة الولاء: {o.card.name || o.card.phone}{o.card.stamped ? ' · خُتمت' : ''}</div>}
        {o.phone && <div className="order-line muted small">الجوال: <a href={`tel:${o.phone}`} dir="ltr">{o.phone}</a></div>}
        {o.location && (o.location.lat != null || o.location.note) && <div className="order-line muted small">
          الموقع: {o.location.lat != null && o.location.lng != null && <a href={`https://maps.google.com/?q=${o.location.lat},${o.location.lng}`} target="_blank" rel="noopener noreferrer">الموقع على الخريطة</a>}
          {o.location.note && <span>{o.location.lat != null ? ' · ' : ''}{o.location.note}</span>}
        </div>}
        {o.status === 'cancelled' && o.cancel_reason && <div className="order-line muted small">سبب الإلغاء: {o.cancel_reason}</div>}
        {o.status === 'cancelled' && o.merged_into && <div className="order-line muted small">ضُمّ إلى الطلب #{fmtNum(o.merged_into)}</div>}
        {pending && <div className="order-line pending-req"><Clock size={14} /> بانتظار الموافقة: {pending.summary} <small className="muted">· {pending.by}</small></div>}
      </div>
      <div className="order-foot">
        {flow.stages || o.status === 'cancelled' ? <span className={`badge ${STATUS[o.status].badge}`}>{o.status === 'cancelled' ? STATUS[o.status].label : flow.status[o.status as 'new' | 'preparing' | 'ready' | 'done']}</span> : null}
        {canPay && o.status !== 'cancelled' && (o.paid ? <span className="badge is-ok">مدفوع {METHODS[o.pay_method || ''] || ''}{payWait ? ' · بانتظار الاتصال' : ''}</span> : <span className="badge is-bad">غير مدفوع</span>)}
        <b className="money order-total">{fmtPrice(o.total)}{Number(o.discount) > 0 && <small className="muted order-disc" title={o.discount_reason || undefined}> بعد خصم {fmtNum(Number(o.discount_pct ?? 0))}%</small>}</b>
      </div>
      {(live || o.status === 'done') && (
        <div className="order-foot">
          {flow.stages && o.status === 'new' && <><button className="btn btn-sm" type="button" onClick={() => act('to', o, 'preparing')}><ChefHat size={14} /> {flow.accept}</button><button className="btn btn-sm" type="button" onClick={() => act('to', o, 'ready')}>{flow.readyBtn}</button></>}
          {flow.stages && o.status === 'preparing' && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'ready')}>{flow.readyBtn}</button>}
          {o.status === 'ready' && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'done')}>تم التسليم</button>}
          {!flow.stages && live && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'done')}>تم</button>}
          {canPay && unpaid && <button className="btn btn-primary btn-sm" type="button" onClick={() => act('pay', o)}><Wallet size={14} /> دفع</button>}
          {canPay && o.paid && boss && !payWait && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('unpay', o)}>تراجع عن الدفع</button>}
          {!pending && !payWait && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('cancel', o)}><X size={14} /> إلغاء</button>}
        </div>
      )}
      {o.status !== 'cancelled' && (
        <div className="order-foot order-tools">
          {dineIn && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('ticket', o)}><ChefHat size={14} /> {o.ticket_at ? 'نسخة ورقة المطبخ' : 'ورقة المطبخ'}</button>}
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('invoice', o)}><FileText size={14} /> {o.printed_at ? 'نسخة الفاتورة' : 'الفاتورة'}</button>
          {!o.paid && !pending && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('edit', o)}><Pencil size={14} /> تعديل</button>}
          {dineIn && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('move', o)}><Shuffle size={14} /> {o.paid ? 'نقل' : 'نقل / دمج'}</button>}
        </div>
      )}
    </article>
  );
}

function OutboxPanel({ list, aux, online, flush, onPay }: { list: OutItem[]; aux: AuxItem[]; online: boolean; flush: () => void; onPay?: (it: OutItem) => void }) {
  const { business, profile } = useBusiness();
  const flow = flowOf(profile.kind);
  const toast = useToast();
  const dialogs = useDialogs();
  const all = [...list, ...aux];
  const waiting = all.filter((x) => !x.error).length, failed = all.length - waiting;
  const pays = aux.filter((x) => x.op === 'pay');
  const shown = pays.filter((x) => x.error || !list.some((o) => o.ref === x.orderRef));   // دفع الطلب المحفوظ يظهر على بطاقته
  if (online && !all.length) return null;
  return (
    <>
      <p className={`banner ${online ? 'is-warn' : 'is-bad'} net-bar`} role="status">
        {!online ? <><WifiOff size={16} /> لا يوجد اتصال بالإنترنت. الطلبات والدفع والمصاريف تُحفظ على هذا الجهاز وتُرسل تلقائياً عند عودته.{all.length > 0 && <span className="badge num">{fmtNum(all.length)} محفوظ</span>}</>
          : waiting ? <><RefreshCw size={16} /> جارٍ إرسال المحفوظ على الجهاز ({fmtNum(waiting)})… <button className="btn btn-sm" type="button" onClick={flush}>إرسال الآن</button></>
            : failed ? <>لم يُقبل بعض المحفوظ على الجهاز ({fmtNum(failed)}). راجعه في الأسفل{aux.some((x) => x.op === 'expense' && x.error) ? ' وفي «الصندوق»' : ''}.</> : null}
      </p>
      {list.length > 0 && (
        <section className="section">
          <h3>محفوظة على هذا الجهاز (لم تصل بعد)</h3>
          <div className="orders-grid">
            {list.map((it) => (
              <article key={it.ref} className={`card order-card is-pending${it.error ? ' is-failed' : ''}`}>
                <header className="order-head"><b>{placeOf({ kind: it.view.kind as Order['kind'], table: it.view.table, name: it.view.name }, flow)}</b>
                  <span className="muted small num">{fmtTime(new Date(it.at).toISOString())}</span>
                  <span className={`badge ${it.error ? 'is-bad' : 'is-warn'}`}>{it.error ? 'لم يُقبل' : 'بانتظار الاتصال'}</span></header>
                <div className="order-body">
                  {it.view.lines.map((l, i) => <div key={i} className="order-line"><span className="q num">{fmtNum(l.qty)}×</span> {l.name}{l.note && <span className="order-note">{l.note}</span>}</div>)}
                  {it.view.note && <div className="order-line order-note">ملاحظة: {it.view.note}</div>}
                  {it.error && <div className="order-line pending-req">السبب: {it.error}</div>}
                </div>
                <div className="order-foot">{pays.some((p) => p.orderRef === it.ref) && <span className="badge is-ok">مدفوع {METHODS[pays.find((p) => p.orderRef === it.ref)!.method || '']}</span>}<b className="money order-total">{fmtPrice(it.view.total)}</b></div>
                <div className="order-foot order-tools">
                  {onPay && !it.error && !pays.some((p) => p.orderRef === it.ref) && <button className="btn btn-primary btn-sm" type="button" onClick={() => onPay(it)}><Wallet size={14} /> دفع</button>}
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => { printThermal(kitchenTpl({ ...it.view, no: 'مؤقت', created_at: new Date(it.at).toISOString() })); markPrinted(business.id, it.ref); }}><ChefHat size={14} /> {it.printed ? 'نسخة ورقة المطبخ' : 'ورقة المطبخ'}</button>
                  {it.error && <>
                    <button className="btn btn-sm" type="button" onClick={() => { retryItem(business.id, it.ref); flush(); }}>إعادة المحاولة</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={async () => { if (await dialogs.confirm('حذف هذا الطلب ودفعه من الجهاز؟ لن يصلا ولن يُسجَّلا.', { ok: 'حذف' })) { auxbox(business.id).filter((p) => p.orderRef === it.ref).forEach((p) => dropAux(business.id, p.ref)); dropFromOutbox(business.id, it.ref); toast('حُذف الطلب المحفوظ'); } }}>حذف من الجهاز</button>
                  </>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {shown.length > 0 && <section className="section"><h3>دفعات محفوظة على هذا الجهاز</h3><AuxList list={shown} flush={flush} /></section>}
    </>
  );
}

export default function Orders() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [params, setParams] = useSearchParams();
  const boss = can(business, 'orders');
  const tablesBoss = can(business, 'tables');
  const canPay = !!business.modules?.accounting && business.role !== 'kitchen';
  const dineIn = profile.dineIn;
  const flow = flowOf(profile.kind);
  const [view, setView] = useState<View>(params.get('view') === 'unpaid' && canPay ? 'unpaid' : 'active');
  const [pos, setPos] = useState(params.get('new') === '1');
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<Map<number, Pending>>(new Map());
  const [modal, setModal] = useState<null | { k: 'pay' | 'edit' | 'move'; o: Order; ref?: string } | { k: 'settings' }>(null);
  // الرابط من صفحة الإعدادات (?settings=1) يفتح النافذة مرة واحدة بعد وصول البيانات
  const wantSettings = useRef(params.get('settings') === '1' && tablesBoss);
  const allDay = view === 'today' || view === 'unpaid';
  // تصفية موسّعة: بحث، نوع الطلب، الحالة، الدفع، الطاولة، وأيام سابقة
  const [q, setQ] = useState('');
  const [fKind, setFKind] = useState<'all' | OrderKind>('all');
  const [fStatus, setFStatus] = useState<'all' | OrderStatus>('all');
  const [fPay, setFPay] = useState<PayF>('all');
  const [fTable, setFTable] = useState('');
  const [hFrom, setHFrom] = useState(() => addDays(today(), -1));
  const [hTo, setHTo] = useState(() => addDays(today(), -1));
  // أيام سابقة: حسب وقت الطلب أو وقت التحصيل (الدفع)
  const [hBy, setHBy] = useState<'created' | 'paid'>('created');
  const [hist, setHist] = useState<{ orders: Order[]; more: boolean } | null>(null);
  const [histErr, setHistErr] = useState('');
  const loadHist = useCallback(async () => {
    setHist(null); setHistErr('');
    const { data, error } = await sb.rpc('orders_history', { p_cafe: business.id, p_from: hFrom, p_to: hTo, p_by: hBy });
    if (error) setHistErr(errText(error)); else setHist(data as { orders: Order[]; more: boolean });
  }, [business.id, hFrom, hTo, hBy]);
  useEffect(() => { if (view === 'history') loadHist(); }, [view, loadHist]);

  const markFresh = useCallback((ids: number[]) => {
    setFresh((s) => new Set([...s, ...ids]));
    setTimeout(() => setFresh((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; }), 6000);
  }, []);
  const { calls, setCalls, reloadCalls, callsReady } = useCalls(business.id, dineIn, (d, ids) => {
    const c = d.calls.find((x) => x.id === ids[0])!;
    toast(ids.length > 1 ? `${fmtNum(ids.length)} نداءات جديدة من الطاولات` : `طاولة ${c.table_label || fmtNum(c.table)}: ${CALL[c.kind].label}`);
  });
  const { board, setBoard, conn, reload, replace: replaceBoard } = useOrdersFeed(business.id, allDay ? 'today' : 'active', {
    onFresh: (b, ids) => {
      markFresh(ids);
      const o = b.orders.find((x) => x.id === ids[0])!;
      toast(ids.length > 1 ? `${fmtNum(ids.length)} طلبات جديدة` : `طلب جديد #${o.no} · ${placeOf(o, flow)}`);
      if (autoPrintOn() && dineIn) ids.map((id) => b.orders.find((x) => x.id === id)).filter((x): x is Order => !!x && !x.ticket_at)
        .forEach((x) => { printKitchen(business.id, x).then((d) => d && replace(d)).catch(() => {}); });
    },
    onCall: reloadCalls,
    onError: (e) => toast(errText(e), true),
  });
  /** تحديث طلب محلياً: طلب يوم سابق يتحدّث في قائمة الأيام السابقة فقط، ولا يدخل لوحة اليوم */
  const replace = useCallback((d: Order) => {
    if (view === 'history' && hist?.orders.some((x) => x.id === d.id)) setHist((h) => (h ? { ...h, orders: h.orders.map((x) => (x.id === d.id ? d : x)) } : h));
    else replaceBoard(d);
  }, [view, hist, replaceBoard]);
  const settingsReady = !!board && callsReady;
  useEffect(() => {
    if (!settingsReady || !wantSettings.current) return;
    wantSettings.current = false;
    setModal({ k: 'settings' });
    params.delete('settings'); setParams(params, { replace: true });
  }, [settingsReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const ob = useOutbox<Order>(business.id, {
    onSent: (o) => { toast(`وصل الطلب المحفوظ: #${o.no}`); replace(o); reload(); },
    onFailed: (_it, msg) => toast(`لم يُقبل طلب محفوظ: ${msg}`, true),
    onAuxSent: (it, d) => {
      const o = it.op === 'pay' ? (d as Order) : null;
      toast(o && Number(o.total) !== it.total ? `سُجّل دفع الطلب #${o.no}. إجماليه في النظام ${fmtPrice(o.total)}، وكان على الجهاز ${fmtPrice(it.total)}` : `وصل إلى النظام: ${it.title}`, !!o && Number(o.total) !== it.total);
      if (o) replace(o);
      reload();
    },
    onAuxFailed: (it, msg) => toast(`لم يُقبل «${it.title}»: ${msg}`, true),
  });
  const payLocal = (it: OutItem) => setModal({ k: 'pay', o: localOrder(it), ref: it.ref });

  const loadPending = useCallback(async () => {
    if (business.role === 'kitchen') return;
    const { data, error } = await sb.rpc('requests_list', { p_cafe: business.id, p_pending_only: true });
    if (error) return;
    const rows = ((data as { rows: Pending[] }).rows || []).filter((r) => r.status === 'pending' && r.order_id);
    setPending(new Map(rows.map((r) => [r.order_id!, r])));
  }, [business.id, business.role]);
  useEffect(() => { loadPending(); }, [loadPending, board]);

  async function act(k: 'to' | 'pay' | 'unpay' | 'cancel' | 'ticket' | 'invoice' | 'edit' | 'move', o: Order, to?: Order['status']) {
    try {
      if (k === 'to' && to) {
        const d = await setStatus(business.id, o.id, to);
        replace(d);
        if (to === 'done') toast(`سُلّم الطلب #${d.no}${canPay && !d.paid ? ' · لم يُدفع بعد' : ''}`);
      } else if (k === 'pay' || k === 'edit' || k === 'move') setModal({ k, o });
      else if (k === 'unpay') {
        const { data, error } = await sb.rpc('order_unpay', { p_cafe: business.id, p_id: o.id });
        if (error) throw error;
        replace(data as Order); toast(`أُلغي دفع الطلب #${o.no}`);
      } else if (k === 'ticket') { const d = await printKitchen(business.id, o); if (d) replace(d); }
      else if (k === 'invoice') replace(await printInvoice(business.id, o));
      else if (k === 'cancel') {
        const paidNote = o.paid ? `الطلب مدفوع (${fmtPrice(o.total)}). الإلغاء يعني أنك أعدت المبلغ، ويُحذف من مبيعات الوردية.` : '';
        if (!boss && !orderDirect(o)) {
          const why = await dialogs.reason(`طلب إلغاء الطلب #${o.no}`, { label: 'سبب الإلغاء', note: `إلغاء هذا الطلب يحتاج إلى موافقة المالك أو المدير.${paidNote ? ` ${paidNote}` : ''}` });
          if (!why) return;
          const { error } = await sb.rpc('request_create', { p_cafe: business.id, p_kind: 'order_cancel', p_target: o.id, p_payload: {}, p_reason: why });
          if (error) throw error;
          toast('أُرسل طلب الإلغاء إلى المالك والمدير'); loadPending();
          return;
        }
        const why = await dialogs.reason(`إلغاء الطلب #${o.no}`, { label: 'سبب الإلغاء', ok: 'إلغاء الطلب', danger: true, note: paidNote || undefined, optional: orderDirect(o) });
        if (why === null) return;
        replace(await setStatus(business.id, o.id, 'cancelled', why));
        toast(`أُلغي الطلب #${o.no}`);
      }
    } catch (e) { toast(errText(e), true); }
  }

  async function afterSent(o: Order, andPay: boolean) {
    // البيع في المحل ينتهي فوراً: لا مطبخ ولا تسليم
    let d = o;
    if (!dineIn) { try { d = await setStatus(business.id, o.id, 'done'); } catch { /* يبقى جارياً */ } }
    replace(d); reload();
    if (andPay) setModal({ k: 'pay', o: d });
  }
  function paid(d: Paid) {
    setModal(null);
    if (d.queued) {
      toast('حُفظ الدفع على هذا الجهاز، وسيُرسل عند عودة الإنترنت.');
      if (d.print) printInvoiceLocal(business.id, { ...d, no: d.id ? d.no : 'مؤقت' });
      ob.flush();
      return;
    }
    replace(d);
    toast(`دُفع الطلب #${d.no}`);
    if (d.print) printInvoice(business.id, d).then(replace).catch((e) => toast(errText(e), true));
  }
  const closePos = () => { setPos(false); if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } };

  const head = (
    <PageHead title={`${profile.sales} والبيع`} sub={<><ConnDot conn={conn} /> {dineIn ? 'تصل الطلبات من صفحة الزبائن ومن نقطة البيع لحظياً، مع صوت تنبيه.' : 'كل عملية بيع تُسجَّل هنا لحظياً.'}</>}>
      <button className="btn btn-primary" type="button" onClick={() => { setPos(true); window.scrollTo(0, 0); }}><Plus size={16} /> {profile.sale} جديد</button>
      {tablesBoss && <button className="btn" type="button" disabled={!callsReady} onClick={() => setModal({ k: 'settings' })}><Settings size={16} /> {dineIn ? 'الطاولات والإعدادات' : 'الإعدادات'}</button>}
    </PageHead>
  );
  const tools = <div className="row row-start order-toolbar"><SoundBtn />{dineIn && <AutoPrintBtn />}</div>;

  if (pos) {
    return (
      <div>
        {board ? <Pos settings={board.settings} canPay={canPay} onBack={closePos} onSent={afterSent}
          onQueued={(it, andPay) => { if (andPay) payLocal(it); if (autoPrintOn()) { printThermal(kitchenTpl({ ...it.view, no: 'مؤقت', created_at: new Date(it.at).toISOString() })); markPrinted(business.id, it.ref); } }} /> : <Spinner />}
        {modal?.k === 'pay' && <PayDialog o={modal.o} localRef={modal.ref} onClose={() => setModal(null)} onPaid={paid} />}
      </div>
    );
  }
  if (!board) return <>{head}{tools}<OutboxPanel list={ob.list} aux={ob.aux} online={ob.online} flush={ob.flush} onPay={canPay ? payLocal : undefined} />{modal?.k === 'pay' && <PayDialog o={modal.o} localRef={modal.ref} onClose={() => setModal(null)} onPaid={paid} />}<Spinner label="جارٍ تحميل الطلبات…" /></>;

  // دفع محفوظ على الجهاز: يظهر الطلب مدفوعاً كي لا يُقبض مرتين
  const waitPay = new Map(ob.aux.filter((x) => x.op === 'pay' && !x.error && x.orderId).map((x) => [x.orderId!, x.method || null]));
  const orders = board.orders.map((o) => (waitPay.has(o.id) && !o.paid ? { ...o, paid: true, pay_method: waitPay.get(o.id)! } : o));
  const live = orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status));
  const isUnpaid = (o: Order) => !o.paid && o.status !== 'cancelled';
  const count = (k: View) => (k === 'active' ? live.length : k === 'today' ? 0 : k === 'unpaid' ? (allDay ? orders : live).filter(isUnpaid).length : live.filter((o) => o.status === k).length);
  const views: Array<[View, string]> = ([['active', 'الجارية'], ...(flow.stages ? [['new', flow.status.new], ['preparing', flow.status.preparing], ['ready', flow.status.ready]] : []), ['unpaid', 'غير مدفوع'], ['today', 'كل اليوم'], ['history', 'أيام سابقة']] as Array<[View, string]>)
    .filter(([k]) => (k !== 'unpaid' || canPay) && (k !== 'history' || business.role !== 'kitchen'));
  const base = view === 'history' ? [...(hist?.orders || [])].reverse() : view === 'today' ? [...orders].reverse() : view === 'unpaid' ? orders.filter(isUnpaid) : view === 'active' ? live : live.filter((o) => o.status === view);
  const wide = view === 'today' || view === 'history';   // حالة الطلب تُختار من القائمة في «كل اليوم» و«أيام سابقة»
  const filtering = !!q.trim() || fKind !== 'all' || (wide && fStatus !== 'all') || fPay !== 'all' || !!fTable;
  const qOk = new Set(q.trim() ? search(base, q, (o) => [String(o.no), o.name, o.phone, o.note, o.table_label, o.table != null ? String(o.table) : '', ...o.lines.map((l) => l.name)]).map((o) => o.id) : []);
  const list = base.filter((o) => (!q.trim() || qOk.has(o.id))
    && (fKind === 'all' || o.kind === fKind)
    && (!wide || fStatus === 'all' || o.status === fStatus)
    && (fPay === 'all' || (fPay === 'paid' ? o.paid : fPay === 'unpaid' ? !o.paid && o.status !== 'cancelled' : o.paid && o.pay_method === fPay))
    && (!fTable || (o.kind === 'table' && String(o.table) === fTable)));
  const clearF = () => { setQ(''); setFKind('all'); setFStatus('all'); setFPay('all'); setFTable(''); };
  const openCalls = calls.calls.filter((c) => !c.done_at);
  const shownAll = wide ? list : [];
  const sum = shownAll.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + Number(o.total), 0);
  const paidSum = shownAll.filter((o) => o.paid && o.status !== 'cancelled').reduce((a, o) => a + Number(o.total), 0);
  const kindsF: Array<['all' | OrderKind, string]> = [['all', 'كل الأنواع'], ['counter', flow.kinds.counter], ...(dineIn ? [['table', 'طاولة'] as ['table', string]] : []), ['takeaway', flow.kinds.takeaway]];
  const tablesF = (board.settings.table_list || []).filter((t) => t.no <= board.settings.tables);

  return (
    <div>
      {head}{tools}
      <OutboxPanel list={ob.list} aux={ob.aux} online={ob.online} flush={ob.flush} onPay={canPay ? payLocal : undefined} />
      {openCalls.length > 0 && (
        <section className="calls-bar" aria-live="polite">
          <h3>نداءات الطاولات <span className="badge is-gold num">{fmtNum(openCalls.length)}</span></h3>
          <div className="calls-list">
            {openCalls.map((c) => (
              <article key={c.id} className={`call-card${minutesSince(c.at) >= CALL_LATE ? ' is-late' : ''}`}>
                <div><b>طاولة <span className="num">{c.table_label || fmtNum(c.table)}</span></b><small className="muted">{CALL[c.kind].label}</small></div>
                <Timer since={c.at} />
                <button className="btn btn-sm" type="button" onClick={async () => {
                  const { error } = await sb.rpc('call_done', { p_cafe: business.id, p_id: c.id });
                  if (error) toast(errText(error), true);
                  else setCalls({ ...calls, calls: calls.calls.map((x) => (x.id === c.id ? { ...x, done_at: new Date().toISOString() } : x)) });
                }}>تم</button>
              </article>
            ))}
          </div>
        </section>
      )}
      {!board.settings.accepting && <p className="banner is-warn">استقبال الطلبات من صفحة الزبائن متوقف حالياً، و{profile.customer} يرى {profile.catalog} فقط. فعّله من الإعدادات.</p>}
      <div className="filters">
        <Seg label="تصفية الطلبات" value={view} onChange={setView} options={views.map(([k, l]) => [k, count(k) ? `${l} (${fmtNum(count(k))})` : l])} />
      </div>
      <div className="filters order-filters">
        <label className="search"><Search size={16} aria-hidden />
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث برقم الطلب أو الاسم أو الجوال أو الصنف…" aria-label="ابحث في الطلبات" /></label>
        <select className="input" value={fKind} onChange={(e) => setFKind(e.target.value as 'all' | OrderKind)} aria-label="نوع الطلب">
          {kindsF.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {wide && <select className="input" value={fStatus} onChange={(e) => setFStatus(e.target.value as 'all' | OrderStatus)} aria-label="حالة الطلب">
          <option value="all">كل الحالات</option>
          {(Object.keys(STATUS) as OrderStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</select>}
        {canPay && <select className="input" value={fPay} onChange={(e) => setFPay(e.target.value as PayF)} aria-label="الدفع">
          {PAY_F.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        {dineIn && tablesF.length > 0 && <select className="input" value={fTable} onChange={(e) => setFTable(e.target.value)} aria-label="الطاولة">
          <option value="">كل الطاولات</option>
          {tablesF.map((t) => <option key={t.no} value={String(t.no)}>طاولة {t.label || t.no}</option>)}</select>}
        {filtering && <button className="btn btn-ghost btn-sm" type="button" onClick={clearF}><X size={14} /> مسح التصفية</button>}
      </div>
      {view === 'history' && (
        <div className="filters order-days">
          <Seg label="الفترة" value={hFrom === hTo && hTo === addDays(today(), -1) ? 'y' : hFrom === addDays(today(), -6) && hTo === today() ? 'w' : 'c'}
            onChange={(k) => { if (k === 'y') { setHFrom(addDays(today(), -1)); setHTo(addDays(today(), -1)); } else if (k === 'w') { setHFrom(addDays(today(), -6)); setHTo(today()); } }}
            options={[['y', 'أمس'], ['w', 'آخر 7 أيام'], ['c', 'فترة مخصّصة']]} />
          <Seg label="حسب" value={hBy} onChange={(k) => setHBy(k as 'created' | 'paid')} options={[['created', 'وقت الطلب'], ['paid', 'وقت التحصيل']]} />
          <label className="order-day">من <input className="input" type="date" dir="ltr" value={hFrom} max={today()} onChange={(e) => e.target.value && setHFrom(e.target.value)} /></label>
          <label className="order-day">إلى <input className="input" type="date" dir="ltr" value={hTo} max={today()} onChange={(e) => e.target.value && setHTo(e.target.value)} /></label>
          <button className="btn btn-sm" type="button" onClick={loadHist}><RefreshCw size={14} /> تحديث</button>
        </div>
      )}
      {wide && (view === 'today' || hist) && <p className="muted small" style={{ marginBottom: 12 }}>{fmtNum(list.length)} طلب{filtering ? ' مطابق' : view === 'today' ? ' اليوم' : ''} · مجموع غير الملغى: <b className="money">{fmtPrice(sum)}</b>{canPay && <> · المقبوض: <b className="money">{fmtPrice(paidSum)}</b></>}{hist?.more && view === 'history' && <> · تظهر آخر 500 طلب فقط، فاختر فترة أقصر</>}</p>}
      {view === 'history' && !hist ? (histErr ? <p className="banner is-warn">{histErr}</p> : <Spinner label="جارٍ تحميل الطلبات…" />) : !list.length ? (
        filtering ? <StateBox title="لا توجد طلبات مطابقة"><p>غيّر التصفية أو <button className="link-btn" type="button" onClick={clearF}>امسحها</button>.</p></StateBox>
        : view === 'history' ? <StateBox title="لا توجد طلبات في هذه الفترة"><p>اختر أياماً أخرى.</p></StateBox>
        : view === 'unpaid' ? <StateBox title="كل طلبات اليوم مدفوعة"><p>تظهر هنا الطلبات التي لم تُدفع بعد.</p></StateBox>
          : <StateBox title={view === 'today' ? 'لا توجد طلبات اليوم بعد' : 'لا توجد طلبات حالياً'}><p>{dineIn ? 'تظهر هنا طلبات صفحة الزبائن تلقائياً مع صوت تنبيه.' : `اضغط «${profile.sale} جديد» لتسجيل عملية بيع.`}</p></StateBox>
      ) : (
        <div className="orders-grid">
          {list.map((o) => <OrderCard key={o.id} o={o} fresh={fresh.has(o.id)} pending={pending.get(o.id)} payWait={waitPay.has(o.id)} canPay={canPay} boss={boss} dineIn={dineIn} kind={profile.kind} act={act} />)}
        </div>
      )}

      {modal?.k === 'pay' && <PayDialog o={modal.o} localRef={modal.ref} onClose={() => setModal(null)} onPaid={paid} />}
      {modal?.k === 'edit' && <EditDialog o={modal.o} canPrice={!!board?.settings.can_price} onClose={() => setModal(null)} onDone={(d) => { setModal(null); if (typeof d === 'object') replace(d); reload(); if (view === 'history') loadHist(); loadPending(); }} />}
      {modal?.k === 'move' && <MoveDialog o={modal.o} settings={board.settings} onClose={() => setModal(null)} onDone={(msg, d) => { setModal(null); if (d) replace(d); reload(); toast(msg); }} />}
      {modal?.k === 'settings' && <SettingsDialog settings={board.settings} calls={calls.settings} onClose={() => setModal(null)}
        onSaved={(s, c) => { setModal(null); setBoard({ ...board, settings: s }); setCalls({ ...calls, settings: c }); }} />}
    </div>
  );
}
