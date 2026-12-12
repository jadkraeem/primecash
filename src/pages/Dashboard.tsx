// =========================================================
// «نظرة عامة»: لوحة المالك والمدير لليوم.
// المبيعات مقارنة بأمس حتى الساعة نفسها، والوردية، وآخر العمليات، والأكثر مبيعاً، والمواد القليلة.
// الأرقام كلها من القاعدة (الدالة dashboard)، وتتحدث وحدها عند كل عملية جديدة.
// =========================================================
import { Link } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, CircleAlert, ReceiptText, Share2, Trophy, Wallet, Plus } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { change, fmtDate, fmtNum, fmtPrice, fmtTime, short } from '../lib/format';
import { identityOf } from '../business/identity';
import { useBusiness } from '../session/session';
import { flowOf, type Flow } from '../business/identity';
import type { BusinessProfile } from '../business/profiles';
import { Bars, ColChart } from '../ui/charts';
import { Spinner, StateBox } from '../ui/states';

interface Order { no: number; kind: string; table: number | null; table_label: string | null; name: string | null; created_at: string; status: string; paid: boolean; total: number }
interface Dash {
  day: string; sales: number; orders: number; paid_orders: number; expenses: number; cancelled: number; live: number; approvals: number;
  unpaid: number; unpaid_total: number;
  yesterday: { sales: number; orders: number };
  by_method: Record<'cash' | 'card' | 'transfer', number>;
  by_hour: Array<{ h: number; orders: number; sales: number }>;
  shift: { opened_at: string; opened_by: string | null; expected_cash: number } | null;
  latest: Order[];
  top_items: Array<{ name: string; qty: number; revenue: number }>;
  low_stock: Array<{ name: string; stock: number; min_stock: number; unit: string }>;
}

const METHODS = { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' } as const;
const STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: 'جديد', tone: 'gold' }, preparing: { label: 'قيد التحضير', tone: 'warn' }, ready: { label: 'جاهز', tone: 'ok' },
  done: { label: 'تم التسليم', tone: '' }, cancelled: { label: 'ملغى', tone: 'bad' },
};
const UNIT: Record<string, [string, string | null]> = { g: ['غ', 'كغ'], ml: ['مل', 'لتر'], pc: ['قطعة', null] };
const qtyText = (n: number, u: string) => {
  const v = Number(n); const [small, big] = UNIT[u] || [u, null];
  return big && Math.abs(v) >= 1000 ? `${fmtNum(+(v / 1000).toFixed(2))} ${big}` : `${fmtNum(+v.toFixed(1))} ${small}`;
};
const place = (o: Order, f: Flow) =>
  o.kind === 'table' ? `طاولة ${o.table}${o.table_label ? ` — ${o.table_label}` : ''}${o.name ? ` · ${o.name}` : ''}`
  : o.kind === 'takeaway' ? `${f.take}${o.name ? ` · ${o.name}` : ''}` : `${f.counter}${o.name ? ` · ${o.name}` : ''}`;

function Vs({ now, prev, fmt }: { now: number; prev: number; fmt: (n: number) => string }) {
  const c = change(now, prev);
  return <span className={`kpi-vs ${c?.tone || ''}`}>{c ? `${c.text} · ` : ''}أمس حتى الآن: {fmt(prev)}</span>;
}

function summary(d: Dash, name: string, p: BusinessProfile) {
  return [
    `ملخّص ${name} — ${fmtDate(d.day)}`, '',
    `المبيعات المقبوضة: ${fmtPrice(d.sales)} (${Object.entries(METHODS).map(([k, l]) => `${l} ${fmtPrice(d.by_method[k as keyof typeof METHODS])}`).join(' · ')})`,
    `${p.sales}: ${fmtNum(d.orders)}${d.cancelled ? ` · الملغاة: ${fmtNum(d.cancelled)}` : ''}`,
    `المصاريف: ${fmtPrice(d.expenses)}`,
    `الصافي: ${fmtPrice(d.sales - d.expenses)}`,
    d.unpaid ? `لم يُقبض بعد: ${fmtPrice(d.unpaid_total)} (${fmtNum(d.unpaid)})` : null,
    d.top_items.length ? `الأكثر مبيعاً: ${d.top_items.slice(0, 3).map((t) => `${t.name} (${fmtNum(t.qty)})`).join('، ')}` : null,
    d.low_stock.length ? `مواد قاربت على النفاد: ${d.low_stock.map((m) => m.name).join('، ')}` : null,
    '', 'من برايم كاش · PrimeCash',
  ].filter((x) => x !== null).join('\n');
}

export default function Dashboard() {
  const { business, profile } = useBusiness();
  const [data, setData] = useState<Dash | null>(null);
  const [error, setError] = useState('');
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const { data: d, error: e } = await sb.rpc('dashboard', { p_cafe: business.id });
    busy.current = false;
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as Dash);
  }, [business.id]);

  useEffect(() => {
    setData(null); load();
    let t = 0;
    const soon = () => { clearTimeout(t); t = window.setTimeout(load, 800); };
    // نفس إشارة شاشة الطلبات: أي تغيير في العمليات يحدّث اللوحة
    const ch = sb.channel(`orders:${business.id}`).on('broadcast', { event: 'changed' }, soon).subscribe();
    const iv = window.setInterval(load, 60000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', vis); sb.removeChannel(ch); };
  }, [business.id, load]);

  async function share() {
    if (!data) return;
    const text = summary(data, business.name, profile);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if ((e as Error)?.name === 'AbortError') return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  if (!data) {
    return error
      ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox>
      : <Spinner label="جارٍ تجهيز لمحة اليوم…" />;
  }

  const d = data;
  const net = d.sales - d.expenses;
  const avg = d.paid_orders ? Math.round(d.sales / d.paid_orders) : 0;
  const hours = d.by_hour.filter((h, i) => h.orders || h.sales || (i >= 8 && i <= 23));
  const s = d.shift;

  return (
    <div className="dash">
      <div className="page-head">
        <div>
          <h2>نظرة عامة</h2>
          <p className="muted">{fmtDate(d.day)} · تتحدث تلقائياً</p>
        </div>
        <button className="btn btn-sm" type="button" onClick={share}><Share2 size={16} /> مشاركة ملخّص اليوم</button>
      </div>

      <div className="quick">
        <Link className="quick-item is-main" to="/orders?new=1"><Plus size={20} />{profile.sale} جديد</Link>
        <Link className="quick-item" to="/orders"><ReceiptText size={20} />{profile.sales} الجارية ({fmtNum(d.live)})</Link>
        <Link className="quick-item" to="/cash"><Wallet size={20} />{s ? 'الوردية والصندوق' : 'فتح وردية'}</Link>
        {d.approvals > 0 && <Link className="quick-item is-warn" to="/approvals"><BellRing size={20} />طلبات موافقة ({fmtNum(d.approvals)})</Link>}
        <Link className="quick-item" to="/items"><Trophy size={20} />تقرير ال{identityOf(business.kind).items}</Link>
      </div>

      {d.unpaid > 0 && (
        <p className="banner is-warn"><CircleAlert size={18} /> {fmtNum(d.unpaid)} من {profile.sales} اليوم لم يُقبض ثمنها بعد، بقيمة <b className="money">{fmtPrice(d.unpaid_total)}</b>.</p>
      )}

      <div className="kpis">
        <div className="kpi is-brand"><small>المبيعات اليوم (المقبوض)</small><b className="money">{fmtPrice(d.sales)}</b><Vs now={d.sales} prev={d.yesterday.sales} fmt={fmtPrice} /></div>
        <div className="kpi"><small>{profile.sales} اليوم</small><b className="num">{fmtNum(d.orders)}</b><Vs now={d.orders} prev={d.yesterday.orders} fmt={fmtNum} /></div>
        <div className="kpi"><small>متوسط {profile.sale === 'طلب' ? 'الطلب' : 'الفاتورة'}</small><b className="money">{fmtPrice(avg)}</b></div>
        {(Object.keys(METHODS) as Array<keyof typeof METHODS>).map((k) => (
          <div className="kpi" key={k}><small>{METHODS[k]}</small><b className="money">{fmtPrice(d.by_method[k])}</b></div>
        ))}
        <div className="kpi is-bad"><small>مصاريف اليوم</small><b className="money">{fmtPrice(d.expenses)}</b></div>
        <div className={`kpi ${net >= 0 ? 'is-ok' : 'is-bad'}`}><small>صافي اليوم (المبيعات − المصاريف)</small><b className="money">{fmtPrice(net)}</b></div>
        <div className={`kpi ${s ? 'is-ok' : 'is-warn'}`}>
          <small>الوردية</small>
          {s ? <b className="kpi-text"><span>مفتوحة منذ <span className="money">{fmtTime(s.opened_at)}</span>{s.opened_by ? ` · ${s.opened_by}` : ''}</span><span className="muted">المتوقع في الدرج: <span className="money">{fmtPrice(s.expected_cash)}</span></span></b>
            : <b className="kpi-text">لا توجد وردية مفتوحة</b>}
        </div>
      </div>
      {d.cancelled > 0 && <p className="muted dash-note">الملغاة اليوم: {fmtNum(d.cancelled)}</p>}

      <div className="grid-2">
        <section className="card chart-card is-wide">
          <h3>المبيعات حسب الساعة</h3>
          {d.sales ? <ColChart label="المبيعات حسب الساعة" points={hours.map((h) => ({ value: h.sales, label: String(h.h), top: h.sales ? short(h.sales) : '', title: `الساعة ${h.h}:00: ${fmtPrice(h.sales)} · ${fmtNum(h.orders)}` }))} />
            : <p className="empty">لا توجد مبيعات مقبوضة اليوم بعد.</p>}
        </section>
        <section className="card chart-card">
          <h3>آخر {profile.sales}</h3>
          {d.latest.length ? (
            <ul className="mini-list">
              {d.latest.map((o) => (
                <li key={o.no}>
                  <span><b className="num">#{fmtNum(o.no)}</b> · {place(o, flowOf(profile.kind))} · <span className="muted num">{fmtTime(o.created_at)}</span></span>
                  <span className="mini-tags">
                    <span className={`badge ${STATUS[o.status]?.tone ? `is-${STATUS[o.status].tone}` : ''}`}>{(['new', 'preparing', 'ready', 'done'].includes(o.status) ? flowOf(profile.kind).status[o.status as 'new'] : STATUS[o.status]?.label) || o.status}</span>
                    {o.status !== 'cancelled' && <span className={`badge ${o.paid ? 'is-ok' : 'is-warn'}`}>{o.paid ? 'مدفوع' : 'غير مدفوع'}</span>}
                    <b className="money">{fmtPrice(o.total)}</b>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="empty">لا توجد {profile.sales} اليوم بعد.</p>}
        </section>
        <section className="card chart-card">
          <h3>الأكثر مبيعاً اليوم</h3>
          {d.top_items.length ? <Bars items={d.top_items.map((t) => ({ label: t.name, value: t.qty, text: `${fmtNum(t.qty)} · ${short(t.revenue)}` }))} />
            : <p className="empty">لا توجد {identityOf(business.kind).items} مبيعة اليوم بعد.</p>}
        </section>
        {d.low_stock.length > 0 && (
          <section className="card chart-card">
            <h3>مواد قاربت على النفاد</h3>
            <ul className="mini-list">
              {d.low_stock.map((m) => (
                <li key={m.name}><span>{m.name}</span>
                  <span className={`badge ${Number(m.stock) <= 0 ? 'is-bad' : 'is-warn'}`}>{qtyText(m.stock, m.unit)} <small>(الحدّ {qtyText(m.min_stock, m.unit)})</small></span></li>
              ))}
            </ul>
            <Link className="btn btn-ghost btn-sm" to="/inventory">فتح المخزون</Link>
          </section>
        )}
      </div>
    </div>
  );
}
