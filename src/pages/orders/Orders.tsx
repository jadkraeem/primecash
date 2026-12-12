// =========================================================
// «الطلبات والبيع» (الكاشير): الطلبات اللحظية من صفحة الزبائن ومن نقطة البيع، الدفع، الطباعة،
// التعديل والإلغاء (بموافقة عند الحاجة)، النقل والدمج، نداءات الطاولات، والعمل دون إنترنت.
// الصلاحيات والأسعار في القاعدة (pv_0006، pv_0013، pv_0015).
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bell, BellOff, ChefHat, Clock, FileText, Pencil, Plus, Printer, RefreshCw, Settings, Shuffle, Wallet, WifiOff, X } from 'lucide-react';
import { sb, errText } from '../../lib/supabase';
import { fmtNum, fmtPrice, fmtTime } from '../../lib/format';
import { autoPrintOn, kitchenTpl, printInvoice, printKitchen, printThermal, setAutoPrint } from '../../lib/print';
import { dropFromOutbox, markPrinted, retryItem, useOutbox, type OutItem } from '../../lib/offline';
import { flowOf } from '../../business/identity';
import { CALL, CALL_LATE, METHODS, STATUS, elapsed, lateClass, minutesSince, placeOf, setStatus, useCalls, useNow, useOrdersFeed, type Order } from '../../lib/orders';
import { toggleSound, useSound } from '../../lib/sound';
import { useBusiness } from '../../session/session';
import { useDialogs } from '../../ui/dialog';
import { ConnDot, PageHead, Seg } from '../../ui/kit';
import { Spinner, StateBox } from '../../ui/states';
import { useToast } from '../../ui/toast';
import Pos from './Pos';
import { EditDialog, MoveDialog, PayDialog, SettingsDialog, TableNamesDialog, isBoss, orderDirect, type Paid } from './dialogs';

type View = 'active' | 'new' | 'preparing' | 'ready' | 'unpaid' | 'today';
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

function OrderCard({ o, fresh, pending, canPay, boss, dineIn, kind, act }: {
  o: Order; fresh: boolean; pending?: Pending; canPay: boolean; boss: boolean; dineIn: boolean; kind: string;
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
        {canPay && o.status !== 'cancelled' && (o.paid ? <span className="badge is-ok">مدفوع {METHODS[o.pay_method || ''] || ''}</span> : <span className="badge is-bad">غير مدفوع</span>)}
        <b className="money order-total">{fmtPrice(o.total)}</b>
      </div>
      {(live || o.status === 'done') && (
        <div className="order-foot">
          {flow.stages && o.status === 'new' && <><button className="btn btn-sm" type="button" onClick={() => act('to', o, 'preparing')}><ChefHat size={14} /> {flow.accept}</button><button className="btn btn-sm" type="button" onClick={() => act('to', o, 'ready')}>{flow.readyBtn}</button></>}
          {flow.stages && o.status === 'preparing' && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'ready')}>{flow.readyBtn}</button>}
          {o.status === 'ready' && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'done')}>تم التسليم</button>}
          {!flow.stages && live && <button className="btn btn-sm" type="button" onClick={() => act('to', o, 'done')}>تم</button>}
          {canPay && unpaid && <button className="btn btn-primary btn-sm" type="button" onClick={() => act('pay', o)}><Wallet size={14} /> دفع</button>}
          {canPay && o.paid && boss && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('unpay', o)}>تراجع عن الدفع</button>}
          {!pending && <button className="btn btn-ghost btn-sm" type="button" onClick={() => act('cancel', o)}><X size={14} /> إلغاء</button>}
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

function OutboxPanel({ list, online, flush }: { list: OutItem[]; online: boolean; flush: () => void }) {
  const { business, profile } = useBusiness();
  const flow = flowOf(profile.kind);
  const toast = useToast();
  const dialogs = useDialogs();
  const waiting = list.filter((x) => !x.error).length, failed = list.length - waiting;
  if (online && !list.length) return null;
  return (
    <>
      <p className={`banner ${online ? 'is-warn' : 'is-bad'} net-bar`} role="status">
        {!online ? <><WifiOff size={16} /> لا يوجد اتصال بالإنترنت. الطلبات الجديدة تُحفظ على هذا الجهاز وتُرسل تلقائياً عند عودته.{list.length > 0 && <span className="badge num">{fmtNum(list.length)} محفوظ</span>}</>
          : waiting ? <><RefreshCw size={16} /> جارٍ إرسال {fmtNum(waiting)} طلب محفوظ… <button className="btn btn-sm" type="button" onClick={flush}>إرسال الآن</button></>
            : failed ? <>{fmtNum(failed)} طلب محفوظ لم يُقبل. راجعه في الأسفل.</> : null}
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
                <div className="order-foot"><b className="money order-total">{fmtPrice(it.view.total)}</b></div>
                <div className="order-foot order-tools">
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => { printThermal(kitchenTpl({ ...it.view, no: 'مؤقت', created_at: new Date(it.at).toISOString() })); markPrinted(business.id, it.ref); }}><ChefHat size={14} /> {it.printed ? 'نسخة ورقة المطبخ' : 'ورقة المطبخ'}</button>
                  {it.error && <>
                    <button className="btn btn-sm" type="button" onClick={() => { retryItem(business.id, it.ref); flush(); }}>إعادة المحاولة</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={async () => { if (await dialogs.confirm('حذف هذا الطلب من الجهاز؟ لن يصل ولن يُسجَّل.', { ok: 'حذف' })) { dropFromOutbox(business.id, it.ref); toast('حُذف الطلب المحفوظ'); } }}>حذف من الجهاز</button>
                  </>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function Orders() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [params, setParams] = useSearchParams();
  const boss = isBoss(business.role);
  const canPay = !!business.modules?.accounting && business.role !== 'kitchen';
  const dineIn = profile.dineIn;
  const flow = flowOf(profile.kind);
  const [view, setView] = useState<View>(params.get('view') === 'unpaid' && canPay ? 'unpaid' : 'active');
  const [pos, setPos] = useState(params.get('new') === '1');
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<Map<number, Pending>>(new Map());
  const [modal, setModal] = useState<null | { k: 'pay' | 'edit' | 'move'; o: Order } | { k: 'settings' | 'names' }>(null);
  // الرابط من صفحة الإعدادات (?settings=1) يفتح النافذة مرة واحدة بعد وصول البيانات
  const wantSettings = useRef(params.get('settings') === '1' && boss);
  const allDay = view === 'today' || view === 'unpaid';

  const markFresh = useCallback((ids: number[]) => {
    setFresh((s) => new Set([...s, ...ids]));
    setTimeout(() => setFresh((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; }), 6000);
  }, []);
  const { calls, setCalls, reloadCalls, callsReady } = useCalls(business.id, dineIn, (d, ids) => {
    const c = d.calls.find((x) => x.id === ids[0])!;
    toast(ids.length > 1 ? `${fmtNum(ids.length)} نداءات جديدة من الطاولات` : `طاولة ${fmtNum(c.table)}${c.table_label ? ` — ${c.table_label}` : ''}: ${CALL[c.kind].label}`);
  });
  const { board, setBoard, conn, reload, replace } = useOrdersFeed(business.id, allDay ? 'today' : 'active', {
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
  });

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
    replace(d);
    toast(`دُفع الطلب #${d.no}`);
    if (d.print) printInvoice(business.id, d).then(replace).catch((e) => toast(errText(e), true));
  }
  const closePos = () => { setPos(false); if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } };

  const head = (
    <PageHead title={`${profile.sales} والبيع`} sub={<><ConnDot conn={conn} /> {dineIn ? 'تصل الطلبات من صفحة الزبائن ومن نقطة البيع لحظياً، مع صوت تنبيه.' : 'كل عملية بيع تُسجَّل هنا لحظياً.'}</>}>
      <button className="btn btn-primary" type="button" onClick={() => { setPos(true); window.scrollTo(0, 0); }}><Plus size={16} /> {profile.sale} جديد</button>
      {boss && <button className="btn" type="button" disabled={!callsReady} onClick={() => setModal({ k: 'settings' })}><Settings size={16} /> {dineIn ? 'الطاولات والإعدادات' : 'الإعدادات'}</button>}
    </PageHead>
  );
  const tools = <div className="row row-start order-toolbar"><SoundBtn />{dineIn && <AutoPrintBtn />}</div>;

  if (pos) {
    return (
      <div>
        {board ? <Pos settings={board.settings} canPay={canPay} onBack={closePos} onSent={afterSent}
          onQueued={(it) => { if (autoPrintOn()) { printThermal(kitchenTpl({ ...it.view, no: 'مؤقت', created_at: new Date(it.at).toISOString() })); markPrinted(business.id, it.ref); } }} /> : <Spinner />}
        {modal?.k === 'pay' && <PayDialog o={modal.o} onClose={() => setModal(null)} onPaid={paid} />}
      </div>
    );
  }
  if (!board) return <>{head}{tools}<OutboxPanel list={ob.list} online={ob.online} flush={ob.flush} /><Spinner label="جارٍ تحميل الطلبات…" /></>;

  const live = board.orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status));
  const isUnpaid = (o: Order) => !o.paid && o.status !== 'cancelled';
  const count = (k: View) => (k === 'active' ? live.length : k === 'today' ? 0 : k === 'unpaid' ? (allDay ? board.orders : live).filter(isUnpaid).length : live.filter((o) => o.status === k).length);
  const views: Array<[View, string]> = ([['active', 'الجارية'], ...(flow.stages ? [['new', flow.status.new], ['preparing', flow.status.preparing], ['ready', flow.status.ready]] : []), ['unpaid', 'غير مدفوع'], ['today', 'كل اليوم']] as Array<[View, string]>)
    .filter(([k]) => k !== 'unpaid' || canPay);
  const list = view === 'today' ? [...board.orders].reverse() : view === 'unpaid' ? board.orders.filter(isUnpaid) : view === 'active' ? live : live.filter((o) => o.status === view);
  const openCalls = calls.calls.filter((c) => !c.done_at);
  const sum = board.orders.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + Number(o.total), 0);
  const paidSum = board.orders.filter((o) => o.paid && o.status !== 'cancelled').reduce((a, o) => a + Number(o.total), 0);

  return (
    <div>
      {head}{tools}
      <OutboxPanel list={ob.list} online={ob.online} flush={ob.flush} />
      {openCalls.length > 0 && (
        <section className="calls-bar" aria-live="polite">
          <h3>نداءات الطاولات <span className="badge is-gold num">{fmtNum(openCalls.length)}</span></h3>
          <div className="calls-list">
            {openCalls.map((c) => (
              <article key={c.id} className={`call-card${minutesSince(c.at) >= CALL_LATE ? ' is-late' : ''}`}>
                <div><b>طاولة <span className="num">{fmtNum(c.table)}</span>{c.table_label ? ` — ${c.table_label}` : ''}</b><small className="muted">{CALL[c.kind].label}</small></div>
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
      {view === 'today' && <p className="muted small" style={{ marginBottom: 12 }}>{fmtNum(board.orders.length)} طلب اليوم · مجموع غير الملغى: <b className="money">{fmtPrice(sum)}</b>{canPay && <> · المقبوض: <b className="money">{fmtPrice(paidSum)}</b></>}</p>}
      {!list.length ? (
        view === 'unpaid' ? <StateBox title="كل طلبات اليوم مدفوعة"><p>تظهر هنا الطلبات التي لم تُدفع بعد.</p></StateBox>
          : <StateBox title={view === 'today' ? 'لا توجد طلبات اليوم بعد' : 'لا توجد طلبات حالياً'}><p>{dineIn ? 'تظهر هنا طلبات صفحة الزبائن تلقائياً مع صوت تنبيه.' : `اضغط «${profile.sale} جديد» لتسجيل عملية بيع.`}</p></StateBox>
      ) : (
        <div className="orders-grid">
          {list.map((o) => <OrderCard key={o.id} o={o} fresh={fresh.has(o.id)} pending={pending.get(o.id)} canPay={canPay} boss={boss} dineIn={dineIn} kind={profile.kind} act={act} />)}
        </div>
      )}

      {modal?.k === 'pay' && <PayDialog o={modal.o} onClose={() => setModal(null)} onPaid={paid} />}
      {modal?.k === 'edit' && <EditDialog o={modal.o} onClose={() => setModal(null)} onDone={(d) => { setModal(null); if (typeof d === 'object') replace(d); reload(); loadPending(); }} />}
      {modal?.k === 'move' && <MoveDialog o={modal.o} settings={board.settings} onClose={() => setModal(null)} onDone={(msg, d) => { setModal(null); if (d) replace(d); reload(); toast(msg); }} />}
      {modal?.k === 'settings' && <SettingsDialog settings={board.settings} calls={calls.settings} onClose={() => setModal(null)} onNames={() => setModal({ k: 'names' })}
        onSaved={(s, c) => { setModal(null); setBoard({ ...board, settings: s }); setCalls({ ...calls, settings: c }); }} />}
      {modal?.k === 'names' && <TableNamesDialog settings={board.settings} onClose={() => setModal(null)} onSaved={(s) => { setModal(null); setBoard({ ...board, settings: s }); reload(); }} />}
    </div>
  );
}
