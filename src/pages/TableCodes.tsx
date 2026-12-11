// =========================================================
// رموز الطاولات: لكل طاولة رمز QR خاص برقمها (…&t=رقم). الطلب من رمز الطاولة يصل برقمها
// ولا يطلب من الزبون اسماً ولا رقم جوال. الطاولة الموقوفة لا يظهر رمزها.
// العدد والأسماء من الصفحة العامة (public_menu) فتعمل لكل الأدوار.
// =========================================================
import { useEffect, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { sb } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { fmtNum } from '../lib/format';
import { drawQr, qrMatrix, qrCard, printCards, downloadCanvas } from '../lib/qr';
import { tablesOf, type TableRow } from '../lib/orders';
import { useBusiness } from '../session/session';

interface T { no: number; text: string; label: string }
const LINE = 'امسح الرمز واطلب من طاولتك';

function MiniCode({ url, t }: { url: string; t: T }) {
  const { business } = useBusiness();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current?.getContext('2d'); if (c) { c.fillStyle = '#fff'; c.fillRect(0, 0, 132, 132); drawQr(c, qrMatrix(url), 6, 6, 120); } }, [url]);
  const card = () => qrCard({ name: business.name, brand_color: business.brand_color }, url, { line: LINE, badge: `طاولة ${t.no}`, sub: t.label });
  return (
    <article className="card tbl-code">
      <canvas ref={ref} width={132} height={132} role="img" aria-label={`رمز ${t.text}`} />
      <b>{t.text}</b>
      <button className="btn btn-sm" type="button" onClick={async () => downloadCanvas(await card(), `qr-${business.slug}-t${t.no}.png`)}><Download size={14} /> تنزيل</button>
    </article>
  );
}

export function TableCodes() {
  const { business } = useBusiness();
  const [tables, setTables] = useState<T[] | null>(null);
  const [busy, setBusy] = useState(false);
  const urlOf = (n: number) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(business.slug)}&t=${n}`;

  useEffect(() => {
    let alive = true;
    sb.rpc('public_menu', { p_slug: business.slug }).then(({ data }) => {
      if (!alive) return;
      const o = (data as { ordering?: { tables?: number; table_list?: TableRow[] } } | null)?.ordering;
      const n = o?.tables || 0;
      const tb = tablesOf({ tables: n, accepting: true, takeaway: true, table_list: o?.table_list });
      setTables(Array.from({ length: n }, (_, i) => i + 1).filter((no) => !tb.off(no)).map((no) => ({ no, text: tb.text(no), label: tb.label(no) })));
    });
    return () => { alive = false; };
  }, [business.slug]);

  async function printAll() {
    if (!tables?.length) return;
    setBusy(true);
    const biz = { name: business.name, brand_color: business.brand_color };
    const cards: HTMLCanvasElement[] = [];
    for (const t of tables) cards.push(await qrCard(biz, urlOf(t.no), { line: LINE, badge: `طاولة ${t.no}`, sub: t.label }));
    setBusy(false);
    await printCards(cards);
  }

  if (!tables) return null;
  return (
    <section className="section">
      <div className="page-head">
        <div>
          <h3>رموز الطاولات</h3>
          <p className="muted small">لكل طاولة رمز خاص. يمسحه الزبون فيصل طلبه برقم الطاولة مباشرة، دون أن يُطلب منه اسم أو رقم جوال. الرمز العام في الأعلى للباب أو الكاونتر.</p>
        </div>
        {tables.length > 0 && <button className="btn btn-primary" type="button" disabled={busy} onClick={printAll}><Printer size={16} /> {busy ? 'جارٍ التجهيز…' : `طباعة رموز الطاولات (${fmtNum(tables.length)})`}</button>}
      </div>
      {tables.length ? <div className="tbl-codes">{tables.map((t) => <MiniCode key={t.no} url={urlOf(t.no)} t={t} />)}</div>
        : <p className="empty">لا توجد طاولات بعد. حدّد عدد الطاولات من «الطلبات» ثم «الإعدادات»، فتظهر رموزها هنا.</p>}
    </section>
  );
}
