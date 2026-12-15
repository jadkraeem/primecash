// =========================================================
// «تقرير الأصناف» (المالك والمدير): كم بيع كل صنف، وكم أدخل، ونسبته من الإيراد،
// والتغيّر عن الفترة السابقة بالطول نفسه، والأصناف التي لم تُبع. الأرقام من report_items.
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { change, fmtNum, fmtPrice, fmtTime } from '../lib/format';
import { dayOf, downloadCSV, fmtD, rangeDates, rangeTitle, type RangeKey } from '../lib/dates';
import { useLatest } from '../lib/live';
import { identityOf, the } from '../business/identity';
import { useBusiness } from '../session/session';
import { Kpi, PageHead, RangeBar } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Item {
  name: string; category: string; price: number | null; available?: boolean; manual?: boolean; removed?: boolean;
  qty: number; qty_prev: number; revenue: number; revenue_prev: number; discount: number; orders: number; last_sold: string | null;
}
interface Data { from: string; to: string; prev_from: string; prev_to: string; total_revenue: number; total_revenue_prev: number; total_qty: number; items: Item[] }
type Sort = 'qty' | 'revenue' | 'least' | 'change' | 'menu';
const SORTS: Array<[Sort, string]> = [['qty', 'الأكثر كمية'], ['revenue', 'الأعلى إيراداً'], ['least', 'الأقل مبيعاً'], ['change', 'الأكبر تغيّراً'], ['menu', 'ترتيب القائمة']];
const lastSold = (t: string | null) => (t ? `${fmtD(dayOf(t))} ${fmtTime(t)}` : '—');

export default function Items() {
  const { business, profile } = useBusiness();
  const idn = identityOf(business.kind);
  const toast = useToast();
  const init = rangeDates('month')!;
  const [range, setRange] = useState<RangeKey>('month');
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState<Sort>('qty');
  const [q, setQ] = useState('');
  const [onlyUnsold, setOnlyUnsold] = useState(false);

  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    setData(null); setError('');
    const { data: d, error: e } = await sb.rpc('report_items', { p_cafe: business.id, p_from: from, p_to: to });
    if (!fresh()) return;
    if (e) setError(errText(e)); else setData(d as Data);
  }, [business.id, from, to, begin]);
  useEffect(() => { load(); }, [load]);

  const share = useCallback((i: Item) => (data?.total_revenue ? (i.revenue / data.total_revenue) * 100 : 0), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim();
    const list = data.items.filter((i) => (!cat || i.category === cat) && (!onlyUnsold || !i.qty) && (!s || i.name.includes(s)));
    const by: Record<Sort, ((a: Item, b: Item) => number) | null> = {
      qty: (a, b) => b.qty - a.qty || b.revenue - a.revenue,
      revenue: (a, b) => b.revenue - a.revenue || b.qty - a.qty,
      least: (a, b) => a.qty - b.qty || a.revenue - b.revenue,
      change: (a, b) => Math.abs(b.qty - b.qty_prev) - Math.abs(a.qty - a.qty_prev),
      menu: null,
    };
    const f = by[sort];
    return f ? list.slice().sort(f) : list;
  }, [data, cat, sort, q, onlyUnsold]);

  function csv() {
    if (!data || !rows.length) { toast('لا يوجد ما يُنزَّل.'); return; }
    downloadCSV(`تقرير-${idn.items}-${data.from}-${data.to}`, [
      [the(idn.item), the(idn.section), 'السعر', 'الكمية', 'الإيراد', 'النسبة من الإيراد ٪', 'خصومات', 'عدد العمليات', 'كمية الفترة السابقة', 'إيراد الفترة السابقة', 'آخر بيع'],
      ...rows.map((i) => [i.name, i.category, i.price ?? '', i.qty, i.revenue, share(i).toFixed(1), i.discount, i.orders, i.qty_prev, i.revenue_prev, i.last_sold ? lastSold(i.last_sold) : '']),
    ]);
  }

  const head = (
    <PageHead title={`تقرير ${the(idn.items)}`} sub={data ? `${rangeTitle(data.from, data.to)} · المقارنة مع: ${rangeTitle(data.prev_from, data.prev_to)}` : undefined}>
      <button className="btn btn-sm" type="button" onClick={csv} disabled={!data}><Download size={16} /> تنزيل Excel</button>
    </PageHead>
  );
  const bar = <RangeBar range={range} from={from} to={to} onChange={(k, f, t) => { setRange(k); setFrom(f); setTo(t); }} />;
  if (error) return <>{head}{bar}<StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox></>;
  if (!data) return <>{head}{bar}<Spinner label="جارٍ تجهيز التقرير…" /></>;

  const menuItems = data.items.filter((i) => !i.manual && !i.removed);
  const sold = menuItems.filter((i) => i.qty > 0).length, unsold = menuItems.length - sold;
  const discount = data.items.reduce((a, i) => a + Number(i.discount), 0);
  const ch = change(data.total_revenue, data.total_revenue_prev);
  const cats = [...new Set(data.items.map((i) => i.category))];
  const top = [...menuItems].sort((a, b) => b.qty - a.qty)[0];
  // مجموع البيع لكل قسم مع أصنافه المبيعة وعدد كل صنف، ونسبته والتغيّر عن الفترة السابقة
  const secs = cats.map((c) => {
    const l = data.items.filter((i) => i.category === c);
    const revenue = l.reduce((a, i) => a + Number(i.revenue), 0), prev = l.reduce((a, i) => a + Number(i.revenue_prev), 0);
    const list = l.filter((i) => Number(i.qty) > 0).map((i) => ({ name: i.name, qty: Number(i.qty), revenue: Number(i.revenue) })).sort((p, q2) => q2.qty - p.qty || q2.revenue - p.revenue);
    return { name: c, list, qty: l.reduce((a, i) => a + Number(i.qty), 0), revenue, prev, orders: l.reduce((a, i) => a + Number(i.orders), 0), share: data.total_revenue ? (revenue / data.total_revenue) * 100 : 0 };
  }).sort((a, b) => b.revenue - a.revenue);

  return (
    <div>
      {head}{bar}
      <div className="kpis">
        <Kpi label={`إيراد ${idn.items}`} value={fmtPrice(data.total_revenue)} tone="brand" wide>
          <span className="kpi-vs">{ch ? `${ch.text} · ` : ''}قبلها: {fmtPrice(data.total_revenue_prev)}</span>
        </Kpi>
        <Kpi label="القطع المبيعة" value={fmtNum(data.total_qty)} />
        <Kpi label={`${idn.items} بيعت`} value={fmtNum(sold)} tone="ok">{top?.qty ? <span className="kpi-vs">الأول: {top.name}</span> : null}</Kpi>
        <Kpi label={`${idn.items} لم تُبع أبداً`} value={fmtNum(unsold)} tone={unsold ? 'warn' : undefined}>
          {unsold > 0 && <button className="kpi-link" type="button" onClick={() => { setOnlyUnsold(true); setSort('menu'); }}>اعرضها</button>}
        </Kpi>
        {discount > 0 && <Kpi label="خصومات الأسعار الخاصة" value={fmtPrice(discount)} tone="bad" />}
      </div>
      {secs.length > 0 && (
        <section className="sec-sum">
          <h3>مجموع البيع لكل {idn.section}</h3>
          <div className="sec-grid">{secs.map((x) => {
            const c = change(x.revenue, x.prev);
            return (
              <article key={x.name} className={`card sec-card${cat === x.name ? ' is-on' : ''}${x.revenue ? '' : ' is-off'}`}>
                <header className="sec-head">
                  <button className="link-btn sec-name" type="button" onClick={() => setCat(cat === x.name ? '' : x.name)} aria-pressed={cat === x.name}><b>{x.name}</b></button>
                  <b className="money">{fmtPrice(x.revenue)}</b>
                </header>
                <p className="sec-meta muted small">
                  <span><span className="num">{fmtNum(x.qty)}</span> قطعة</span>
                  <span><span className="num">{fmtNum(+x.share.toFixed(1))}٪</span> من الإيراد</span>
                  {c ? <span className={`kpi-vs ${c.tone}`}>{c.text}</span> : null}
                </p>
                {x.list.length ? (
                  <ul className="sec-items">{x.list.map((i) => (
                    <li key={i.name}><span className="sec-item">{i.name}</span><span className="num sec-qty">× {fmtNum(i.qty)}</span><span className="money">{fmtPrice(i.revenue)}</span></li>
                  ))}</ul>
                ) : <p className="muted small">لم يُبع شيء في هذه الفترة.</p>}
              </article>
            );
          })}</div>
          <p className="muted small">اضغط اسم {idn.section} لتصفية الجدول أدناه به، واضغطه مرة أخرى لإلغاء التصفية.</p>
        </section>
      )}
      <div className="filters">
        <select className="input input-sm" aria-label={idn.section} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">كل الأقسام</option>{cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="input input-sm" aria-label="الترتيب" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <label className="search"><Search size={16} aria-hidden /><input className="input input-sm" type="search" placeholder={`ابحث في ${profile.catalog}…`} aria-label={`ابحث عن ${idn.item}`} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={onlyUnsold} onChange={(e) => setOnlyUnsold(e.target.checked)} /> غير المبيعة فقط</label>
      </div>
      {!rows.length ? <StateBox title={`لا توجد ${idn.items}`}><p>جرّب فترة أخرى، أو ألغِ التصفية.</p></StateBox> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{the(idn.item)}</th><th>الكمية</th><th>الإيراد</th><th>النسبة</th><th>عن الفترة السابقة</th><th>العمليات</th><th>آخر بيع</th></tr></thead>
          <tbody>{rows.map((i) => {
            const c = change(i.qty, i.qty_prev);
            const pct = share(i);
            return (
              <tr key={`${i.category}/${i.name}`} className={i.qty ? '' : 'is-off'}>
                <td className="wrap cell-title"><b>{i.name}</b><br /><small className="muted">{i.category}{i.price != null ? ` · ${fmtPrice(i.price)}` : ''}{i.available === false ? ' · غير متوفر' : ''}</small></td>
                <td className="num" data-l="الكمية"><b>{fmtNum(i.qty)}</b></td>
                <td className="money" data-l="الإيراد">{fmtPrice(i.revenue)}{Number(i.discount) > 0 && <><br /><small className="muted">خصم {fmtPrice(i.discount)}</small></>}</td>
                <td data-l="النسبة"><span className="share"><span className="bars-track"><span className="bars-fill" style={{ width: `${Math.max(pct, i.revenue ? 1.5 : 0)}%` }} /></span><span className="num">{fmtNum(+pct.toFixed(1))}٪</span></span></td>
                <td data-l="عن السابقة">{c ? <span className={`kpi-vs ${c.tone}`}>{c.text}</span> : <span className="muted">—</span>}<br /><small className="muted">قبلها: {fmtNum(i.qty_prev)}</small></td>
                <td className="num" data-l="العمليات">{fmtNum(i.orders)}</td>
                <td className="nowrap" data-l="آخر بيع">{lastSold(i.last_sold)}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}
