// =========================================================
// «سعر الدولار» (للمالك فقط): سعر الصرف، وسعر بالدولار لبعض الأصناف.
// عند الحفظ يحسب الخادم سعرها بالليرة (تقريب لأقرب 5 أو 10 للأعلى حسب إعداد المحل). الكاشير والدفع بالليرة دائماً،
// وصفحة الزبائن تعرض عملة واحدة يختارها المالك: الليرة (الافتراضي) أو الدولار.
// =========================================================
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Save, Search } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseDecimal, roundStep, setRoundStep, sypFromUsd } from '../lib/format';
import { useBusiness } from '../session/session';
import { PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Item { id: number; name: string; category: string; price: number; usd: number | null }
interface Data { rate: number | null; updated_at: string | null; currency?: 'SYP' | 'USD'; round?: number; items: Item[] }

/** نفس حساب الخادم (الخادم هو المعتمد) */
const sypPrice = (usd: number, rate: number) => sypFromUsd(usd, rate);
const parseMoney = parseDecimal;
const fmtDT = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const ok = (n: number | null): n is number => n != null && !Number.isNaN(n) && n > 0;

export default function Fx() {
  const { business } = useBusiness();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [rate, setRate] = useState('');
  const [usd, setUsd] = useState<Record<number, string>>({});
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('fx_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    const dd = d as Data;
    setRoundStep(dd.round);
    setError(''); setData(dd);
    setRate(dd.rate == null ? '' : String(Number(dd.rate)));
    setUsd(Object.fromEntries(dd.items.map((i) => [i.id, i.usd == null ? '' : String(Number(i.usd))])));
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  async function setCurrency(c: 'SYP' | 'USD') {
    if (!data || c === (data.currency || 'SYP')) return;
    const { error: e } = await sb.rpc('fx_currency_save', { p_cafe: business.id, p_cur: c });
    if (e) { toast(errText(e), true); return; }
    setData({ ...data, currency: c });
    toast(c === 'USD' ? 'صفحة الزبائن تعرض الأسعار بالدولار الآن' : 'صفحة الزبائن تعرض الأسعار بالليرة الآن');
  }
  const r = parseMoney(rate);
  const linked = useMemo(() => Object.values(usd).filter((v) => { const n = parseMoney(v); return n != null && !Number.isNaN(n); }).length, [usd]);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (Number.isNaN(r) || (r != null && (r <= 0 || r > 1e8))) { setErr('سعر الصرف غير صالح.'); return; }
    const items: Array<{ id: number; usd: number | null }> = [];
    for (const it of data!.items) {
      const n = parseMoney(usd[it.id] || '');
      if (Number.isNaN(n) || (n != null && (n <= 0 || n > 100000))) { setErr(`سعر «${it.name}» بالدولار غير صالح.`); return; }
      const was = it.usd == null ? null : Number(it.usd);
      const now = n == null ? null : Math.round(n * 100) / 100;
      if (was !== now) items.push({ id: it.id, usd: now });
    }
    if (r == null && linked) { setErr('حدّد سعر الصرف حتى تُحسب أسعار الأصناف المرتبطة بالدولار.'); return; }
    setBusy(true);
    const { data: res, error: er } = await sb.rpc('fx_save', { p_cafe: business.id, p_rate: r, p_items: items });
    setBusy(false);
    if (er) { setErr(errText(er)); return; }
    const changed = (res as { changed?: number })?.changed || 0;
    toast(changed ? `حُفظ ✓ تغيّر سعر ${fmtNum(changed)} صنف` : 'حُفظ ✓ لم يتغيّر أي سعر');
    load();
  }

  function preview(it: Item) {
    const n = parseMoney(usd[it.id] || '');
    if (n == null) return <span className="muted">بالليرة</span>;
    if (!ok(n)) return <span className="tone-bad">رقم غير صالح</span>;
    if (!ok(r)) return <span className="muted">حدّد سعر الصرف</span>;
    const p = sypPrice(n, r);
    return p === it.price ? <span className="muted">بلا تغيير</span> : <b className="tone-brand money">← {fmtPrice(p)}</b>;
  }

  const shown = data.items.filter((i) => !q.trim() || i.name.includes(q.trim()));
  const cats = [...new Set(shown.map((i) => i.category))];

  return (
    <form onSubmit={submit} noValidate>
      <PageHead title="سعر الدولار" sub={`حدّد سعراً بالدولار للأصناف التي تتأثر بالصرف، وعند تغيير سعر الصرف تتحدّث أسعارها بالليرة وحدها (بالتقريب لأقرب ${roundStep()} للأعلى). الكاشير والدفع بالليرة دائماً.`} />
      <section className="card panel fx-rate">
        <label className="field"><span>سعر صرف الدولار (ليرة لكل 1$)</span>
          <input className="input num" inputMode="decimal" dir="ltr" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="155" /></label>
        {ok(r) && <small>1$ = <b className="money">{fmtPrice(r)}</b></small>}
        <small className="muted">{data.updated_at && data.rate != null ? `آخر تغيير: ${fmtDT(data.updated_at)}` : 'لم يُحدَّد سعر الصرف بعد.'}</small>
      </section>
      <section className="card panel fx-rate">
        <div className="field"><span>عملة الأسعار في صفحة الزبائن</span>
          <Seg label="عملة الأسعار في صفحة الزبائن" value={data.currency || 'SYP'} options={[['SYP', 'الليرة السورية'], ['USD', 'الدولار']]} onChange={setCurrency} /></div>
        <small className="muted">{(data.currency || 'SYP') === 'USD'
          ? 'يرى الزبون كل الأسعار بالدولار فقط، محسوبة من سعر الصرف. الطلب والدفع عند الكاشير بالليرة.'
          : 'يرى الزبون كل الأسعار بالليرة السورية فقط، حتى الأصناف المسعّرة بالدولار.'}</small>
        {data.rate == null && <small className="tone-warn">حدّد سعر الصرف واحفظه أولاً حتى تستطيع عرض الأسعار بالدولار.</small>}
      </section>
      {!data.items.length ? (
        <StateBox title="لا توجد أصناف"><p>أضف الأصناف أولاً، ثم عد إلى هنا لربط أسعارها بالدولار.</p></StateBox>
      ) : <>
        <div className="filters">
          <label className="search"><Search size={16} aria-hidden /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن صنف…" aria-label="بحث عن صنف" /></label>
          <span className="badge is-gold">{fmtNum(linked)} صنف مرتبط بالدولار</span>
        </div>
        {cats.map((c) => (
          <section key={c} className="fx-group">
            <h4 className="fx-cat">{c}</h4>
            {shown.filter((i) => i.category === c).map((i) => {
              const n = parseMoney(usd[i.id] || '');
              return (
                <div key={i.id} className={`fx-row${n != null && !Number.isNaN(n) ? ' is-linked' : ''}`}>
                  <b className="fx-name">{i.name}</b>
                  <span className="muted money">{fmtPrice(i.price)}</span>
                  <label className="fx-usd"><span>$</span><input className="input num" inputMode="decimal" dir="ltr" value={usd[i.id] || ''} placeholder="—"
                    aria-label={`سعر ${i.name} بالدولار`} onChange={(e) => setUsd((u) => ({ ...u, [i.id]: e.target.value }))} /></label>
                  <span className="fx-new">{preview(i)}</span>
                </div>
              );
            })}
          </section>
        ))}
        {!shown.length && <p className="empty">لا يوجد صنف بهذا الاسم.</p>}
      </>}
      <div className="sticky-save">
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ وتحديث الأسعار'}</button>
      </div>
    </form>
  );
}
