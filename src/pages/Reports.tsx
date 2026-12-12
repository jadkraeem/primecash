// =========================================================
// «التقارير» (المالك والمدير): المبيعات والمصاريف والصافي لأي فترة.
// المبيعات = العمليات المدفوعة وغير الملغية، حسب يومها بتوقيت دمشق. الأرقام من القاعدة (report).
// =========================================================
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CircleAlert } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, short } from '../lib/format';
import { fmtD, rangeDates, rangeTitle, type RangeKey } from '../lib/dates';
import { useLatest } from '../lib/live';
import { useBusiness } from '../session/session';
import { flowOf } from '../business/identity';
import { Bars, ColChart } from '../ui/charts';
import { Kpi, PageHead, RangeBar } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';

interface Report {
  from: string; to: string; sales: number; orders: number; expenses: number; cancelled: number; unpaid: number; unpaid_total: number;
  shifts: { count: number; diff: number };
  by_day: Array<{ day: string; sales: number; orders: number }>;
  by_method: Record<'cash' | 'card' | 'transfer', number>;
  by_kind: Record<'table' | 'takeaway' | 'counter', number>;
  top_items: Array<{ name: string; qty: number; revenue: number }>;
  expense_cats: Array<{ category: string; amount: number }>;
}
const METHODS = { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' } as const;
// أسماء أنواع البيع حسب النشاط (الطاولات للمقهى والمطعم فقط)
const kindsOf = (biz: string | null | undefined, dineIn: boolean) => {
  const f = flowOf(biz);
  return { ...(dineIn ? { table: 'طاولات' } : {}), takeaway: f.take, counter: f.counter } as Record<'table' | 'takeaway' | 'counter', string>;
};

export default function Reports() {
  const { business, profile } = useBusiness();
  // من إشعار التقرير اليومي: ‎?day=2026-12-11 يفتح ذلك اليوم
  const [params] = useSearchParams();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') || '') ? params.get('day')! : '';
  const init = day ? { from: day, to: day } : rangeDates('week')!;
  const [range, setRange] = useState<RangeKey>(day ? 'custom' : 'week');
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { if (day) { setRange('custom'); setFrom(day); setTo(day); } }, [day]);

  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    setR(null); setError('');
    const { data, error: e } = await sb.rpc('report', { p_cafe: business.id, p_from: from, p_to: to });
    if (!fresh()) return;
    if (e) setError(errText(e)); else setR(data as Report);
  }, [business.id, from, to, begin]);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHead title="التقارير" sub={r ? rangeTitle(r.from, r.to) : undefined} />
      <RangeBar key={day} range={range} from={from} to={to} onChange={(k, f, t) => { setRange(k); setFrom(f); setTo(t); }} />
      {error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox>
        : !r ? <Spinner label="جارٍ تجهيز التقرير…" /> : <Body r={r} sales={profile.sales} dineIn={profile.dineIn} biz={business?.kind} />}
    </div>
  );
}

function Body({ r, sales, dineIn, biz }: { r: Report; sales: string; dineIn: boolean; biz?: string | null }) {
  const KINDS = kindsOf(biz, dineIn);
  const net = r.sales - r.expenses;
  const avg = r.orders ? Math.round(r.sales / r.orders) : 0;
  const many = r.by_day.length > 14;
  return (
    <>
      {r.unpaid > 0 && <p className="banner is-warn"><CircleAlert size={18} /> يوجد {fmtNum(r.unpaid)} بقيمة <b className="money">{fmtPrice(r.unpaid_total)}</b> لم يُسجَّل دفعها، ولم تُحسب في المبيعات.</p>}
      <div className="kpis">
        <Kpi label="المبيعات" value={fmtPrice(r.sales)} tone="brand" wide />
        <Kpi label={`عدد ${sales}`} value={fmtNum(r.orders)} />
        <Kpi label="المتوسط" value={fmtPrice(avg)} />
        <Kpi label="المصاريف" value={fmtPrice(r.expenses)} tone="bad" />
        <Kpi label="الصافي (المبيعات − المصاريف)" value={fmtPrice(net)} tone={net >= 0 ? 'ok' : 'bad'} />
        <Kpi label={`فرق الدرج (${fmtNum(r.shifts.count)} وردية)`} tone={r.shifts.diff === 0 ? undefined : r.shifts.diff > 0 ? 'warn' : 'bad'}
          value={r.shifts.diff === 0 ? 'مطابق ✓' : `${r.shifts.diff > 0 ? 'زيادة' : 'نقص'} ${fmtPrice(Math.abs(r.shifts.diff))}`} />
      </div>
      {r.cancelled > 0 && <p className="muted dash-note">الملغاة: {fmtNum(r.cancelled)}</p>}
      <div className="grid-2">
        {r.by_day.length > 1 && (
          <section className="card chart-card is-wide"><h3>المبيعات اليومية</h3>
            {r.sales ? <ColChart label="المبيعات اليومية" points={r.by_day.map((d, i) => ({
              value: d.sales, title: `${fmtD(d.day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${fmtPrice(d.sales)} · ${fmtNum(d.orders)}`,
              top: !many && d.sales ? short(d.sales) : '',
              label: !many || i % Math.ceil(r.by_day.length / 10) === 0 ? fmtD(d.day, { day: 'numeric' }) : '',
            }))} /> : <p className="empty">لا توجد مبيعات في هذه الفترة.</p>}
          </section>
        )}
        <section className="card chart-card"><h3>حسب طريقة الدفع</h3>
          {r.sales ? <Bars items={(Object.keys(METHODS) as Array<keyof typeof METHODS>).map((k) => ({ label: METHODS[k], value: r.by_method[k], text: fmtPrice(r.by_method[k]) }))} /> : <p className="empty">لا توجد مبيعات.</p>}
        </section>
        {dineIn && (
          <section className="card chart-card"><h3>حسب نوع الطلب</h3>
            {r.sales ? <Bars items={(Object.keys(KINDS) as Array<'table' | 'takeaway' | 'counter'>).map((k) => ({ label: KINDS[k], value: r.by_kind[k], text: fmtPrice(r.by_kind[k]) }))} /> : <p className="empty">لا توجد مبيعات.</p>}
          </section>
        )}
        <section className="card chart-card"><h3>الأكثر مبيعاً</h3>
          {r.top_items.length ? <Bars items={r.top_items.map((t) => ({ label: t.name, value: t.qty, text: `${fmtNum(t.qty)} · ${short(t.revenue)}` }))} /> : <p className="empty">لا توجد أصناف مبيعة.</p>}
        </section>
        <section className="card chart-card"><h3>المصاريف حسب النوع</h3>
          {r.expense_cats.length ? <Bars tone="bad" items={r.expense_cats.map((c) => ({ label: c.category, value: c.amount, text: fmtPrice(c.amount) }))} /> : <p className="empty">لا توجد مصاريف في هذه الفترة.</p>}
        </section>
      </div>
    </>
  );
}
