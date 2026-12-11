// =========================================================
// «شاشة المطبخ»: ثلاثة أعمدة (جديد ← قيد التحضير ← جاهز)، مع مؤقت لكل طلب وصوت تنبيه وطباعة ورقة المطبخ.
// =========================================================
import { useState } from 'react';
import { Check, ChefHat, Printer } from 'lucide-react';
import { errText } from '../../lib/supabase';
import { fmtNum, fmtTime } from '../../lib/format';
import { autoPrintOn, printKitchen } from '../../lib/print';
import { flowOf } from '../../business/identity';
import { lateClass, minutesSince, placeOf, setStatus, useNow, useOrdersFeed, type Order, type OrderStatus } from '../../lib/orders';
import { useBusiness } from '../../session/session';
import { ConnDot, PageHead } from '../../ui/kit';
import { Spinner } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { AutoPrintBtn, SoundBtn, Timer } from './Orders';

type Col = { key: OrderStatus; title: string; next?: { to: OrderStatus; label: string } };
const colsOf = (f: ReturnType<typeof flowOf>): Col[] => [
  { key: 'new', title: f.status.new, next: { to: 'preparing', label: f.accept } },
  { key: 'preparing', title: f.status.preparing, next: { to: 'ready', label: f.readyBtn } },
  { key: 'ready', title: f.readyCol },
];

export default function Kitchen() {
  const { business, profile } = useBusiness();
  const flow = flowOf(profile.kind);
  const COLS = colsOf(flow);
  const toast = useToast();
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  useNow(30000);   // ليختفي «الجاهز» بعد 20 دقيقة دون تحديث
  const { board, conn, replace } = useOrdersFeed(business.id, 'active', {
    onFresh: (b, ids) => {
      setFresh((s) => new Set([...s, ...ids]));
      setTimeout(() => setFresh((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; }), 6000);
      toast(ids.length > 1 ? `${fmtNum(ids.length)} طلبات جديدة` : `طلب جديد · ${placeOf(b.orders.find((o) => o.id === ids[0])!, flow)}`);
      if (autoPrintOn()) ids.map((id) => b.orders.find((o) => o.id === id)).filter((o): o is Order => !!o && !o.ticket_at)
        .forEach((o) => { printKitchen(business.id, o).then((d) => d && replace(d)).catch(() => {}); });
    },
    onError: (e) => toast(errText(e), true),
  });

  async function move(o: Order, to: OrderStatus) {
    setBusy(o.id);
    try {
      const d = await setStatus(business.id, o.id, to);
      replace(d);
      if (d.status === 'ready') toast(`الطلب #${d.no} جاهز`);
    } catch (e) { toast(errText(e), true); }
    setBusy(null);
  }
  async function ticket(o: Order) {
    try { const d = await printKitchen(business.id, o); if (d) replace(d); } catch (e) { toast(errText(e), true); }
  }

  return (
    <div>
      <PageHead title="شاشة المطبخ" sub={<><ConnDot conn={conn} /> تصل الطلبات لحظياً مع صوت. الطلب يحمرّ بعد ربع ساعة.</>} />
      <div className="row row-start order-toolbar"><SoundBtn /><AutoPrintBtn /></div>
      {!board ? <Spinner label="جارٍ تحميل الطلبات…" /> : (
        <div className="k-board">
          {COLS.map((c) => {
            // الجاهز يختفي من المطبخ بعد 20 دقيقة (التسليم عند الكاشير)
            const list = board.orders.filter((o) => o.status === c.key && (c.key !== 'ready' || minutesSince(o.ready_at || o.created_at) < 20));
            return (
              <section key={c.key} className={`k-col k-${c.key}`}>
                <header className="k-col-head"><h3>{c.title}</h3><span className="badge num">{fmtNum(list.length)}</span></header>
                <div className="k-col-body">
                  {!list.length ? <p className="empty">لا توجد طلبات</p> : list.map((o) => (
                    <article key={o.id} className={`card order-card ${lateClass(o)}${fresh.has(o.id) ? ' is-fresh' : ''}`}>
                      <header className="order-head"><b>{placeOf(o, flow)}</b><span className="muted small num">#{fmtNum(o.no)} · {fmtTime(o.created_at)}</span>
                        {c.key !== 'ready' ? <Timer since={o.created_at} /> : <Check size={16} className="tone-ok" />}</header>
                      <div className="order-body k-lines">
                        {o.lines.map((l) => <div key={l.id} className="order-line"><span className="q num">{fmtNum(l.qty)}×</span> {l.name}{l.note && <span className="order-note">{l.note}</span>}</div>)}
                        {o.note && <div className="order-line order-note">ملاحظة: {o.note}</div>}
                      </div>
                      <div className="order-foot">
                        {c.next && <button className="btn btn-primary btn-sm" type="button" disabled={busy === o.id} onClick={() => move(o, c.next!.to)}>{c.key === 'new' ? <ChefHat size={14} /> : <Check size={14} />} {c.next.label}</button>}
                        <button className="icon-btn icon-btn-sm" type="button" aria-label="اطبع ورقة المطبخ" title={o.ticket_at ? 'طُبعت ورقته · اطبع نسخة' : 'اطبع ورقة المطبخ'} onClick={() => ticket(o)}><Printer size={15} /></button>
                        {o.ticket_at && <small className="muted">طُبعت</small>}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
