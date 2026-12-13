// =========================================================
// «الطاولات ورموز QR»: صفحة مستقلة عن إدارة المنيو.
// - لكل طاولة اسم بالأحرف والأرقام (A1، VIP2، شرفة3) ورمز QR خاص بها (…&t=الرقم الداخلي).
// - «إضافة طاولة»: يكتب الاسم فيُولَّد رمزها فوراً، للتنزيل أو الطباعة.
// - التعديل والإيقاف للمالك والمدير. القفل الحقيقي في القاعدة (table_add، tables_save، tables_admin في pv_0070).
// =========================================================
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, Pencil, Plus, Printer, Save } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { fmtNum } from '../lib/format';
import { drawQr, qrMatrix, qrCard, printCards, downloadCanvas } from '../lib/qr';
import { tableName } from '../lib/orders';
import { useCafeChanges } from '../lib/live';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Row { no: number; label: string | null; active: boolean }
interface Data { tables: number; can_edit: boolean; rows: Row[] }

const LINE = 'امسح الرمز واطلب من طاولتك';
// نفس قاعدة القاعدة: من حرف إلى 12، أحرف عربية أو إنجليزية وأرقام ومسافة وشرطة
const NAME_OK = /^[A-Za-z0-9ء-ي٠-٩][A-Za-z0-9ء-ي٠-٩ -]{0,11}$/;
const clean = (v: string) => v.replace(/\s+/g, ' ').trim();

function useTableQr() {
  const { business } = useBusiness();
  const urlOf = (no: number) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(business.slug)}&t=${no}`;
  const card = (r: Row) => qrCard({ name: business.name, brand_color: business.brand_color }, urlOf(r.no), { line: LINE, badge: tableName(r.no, r.label) });
  const download = async (r: Row) => downloadCanvas(await card(r), `qr-${business.slug}-${(r.label || String(r.no)).replace(/\s+/g, '-')}.png`);
  return { urlOf, card, download };
}

/** رمز QR مصغّر يُرسم في الصفحة نفسها */
function QrBox({ url, size, label }: { url: string; size: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const px = size * 2; cv.width = px; cv.height = px;
    drawQr(cv.getContext('2d')!, qrMatrix(url), 0, 0, px);
  }, [url, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} role="img" aria-label={label} />;
}

/** إضافة طاولة: الاسم ← رمزها فوراً */
function AddTable({ rows, onClose, onAdded }: { rows: Row[]; onClose: () => void; onAdded: () => void }) {
  const { business } = useBusiness();
  const qr = useTableQr();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Row | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = clean(name);
    if (!NAME_OK.test(n)) { setErr('اسم الطاولة من حرف إلى 12: أحرف وأرقام فقط، مثل A1 أو VIP2.'); return; }
    if (rows.some((r) => (r.label || '').toLowerCase() === n.toLowerCase())) { setErr(`يوجد طاولة بالاسم «${n}». اختر اسماً آخر.`); return; }
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc('table_add', { p_cafe: business.id, p_label: n });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setDone({ no: Number(data), label: n, active: true });
    onAdded();
  }
  if (done) {
    return (
      <Modal title={`أُضيفت ${tableName(done.no, done.label)}`} onClose={onClose}>
        <div className="tbl-new">
          <QrBox url={qr.urlOf(done.no)} size={200} label={`رمز ${tableName(done.no, done.label)}`} />
          <b>{tableName(done.no, done.label)}</b>
          <p className="muted small">ضع الرمز على الطاولة: يمسحه الزبون فيصل طلبه باسم الطاولة مباشرة.</p>
          <div className="row">
            <button className="btn btn-primary" type="button" onClick={() => qr.download(done)}><Download size={16} /> تنزيل الرمز</button>
            <button className="btn" type="button" onClick={async () => printCards([await qr.card(done)])}><Printer size={16} /> طباعة</button>
          </div>
          <button className="btn btn-ghost" type="button" onClick={() => { setDone(null); setName(''); }}><Plus size={16} /> إضافة طاولة أخرى</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="إضافة طاولة" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>اسم الطاولة</span>
          <input className="input" dir="auto" maxLength={12} value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} placeholder="مثلاً: A1 أو VIP2 أو شرفة3" autoFocus />
          <small className="muted">أحرف وأرقام، حتى 12 خانة. يظهر الاسم للزبون وفي الطلبات والمطبخ والنداءات والفاتورة.</small></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !clean(name)}><Plus size={16} /> {busy ? 'جارٍ الإضافة…' : 'إضافة وتوليد الرمز'}</button>
      </form>
    </Modal>
  );
}

/** تعديل اسم الطاولة أو إيقافها (الرمز المطبوع لا يتغيّر) */
function EditTable({ row, rows, onClose, onSaved }: { row: Row; rows: Row[]; onClose: () => void; onSaved: () => void }) {
  const { business } = useBusiness();
  const [name, setName] = useState(row.label || '');
  const [active, setActive] = useState(row.active);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = clean(name);
    if (n && !NAME_OK.test(n)) { setErr('اسم الطاولة من حرف إلى 12: أحرف وأرقام فقط، مثل A1 أو VIP2.'); return; }
    if (n && rows.some((r) => r.no !== row.no && (r.label || '').toLowerCase() === n.toLowerCase())) { setErr(`الاسم «${n}» مستعمل لطاولة أخرى.`); return; }
    setBusy(true); setErr('');
    const { error } = await sb.rpc('tables_save', { p_cafe: business.id, p_rows: [{ no: row.no, label: n, active }] });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved();
  }
  return (
    <Modal title={`تعديل ${tableName(row.no, row.label)}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>اسم الطاولة</span>
          <input className="input" dir="auto" maxLength={12} value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} placeholder={String(row.no)} autoFocus />
          <small className="muted">الرمز المطبوع على الطاولة يبقى كما هو بعد تغيير الاسم.</small></label>
        <label className="switch-row"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span><b>الطاولة تعمل</b><small className="muted">الطاولة الموقوفة لا يطلب منها الزبون، ويبقى رمزها محفوظاً.</small></span></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

export default function Tables() {
  const { business } = useBusiness();
  const toast = useToast();
  const qr = useTableQr();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<null | { k: 'add' } | { k: 'edit'; row: Row }>(null);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('tables_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as Data);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  useCafeChanges(business.id, load);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const working = data.rows.filter((r) => r.active);

  async function printAll() {
    if (!working.length) return;
    setPrinting(true);
    const cards: HTMLCanvasElement[] = [];
    for (const r of working) cards.push(await qr.card(r));
    setPrinting(false);
    await printCards(cards);
  }

  return (
    <>
      <PageHead title="الطاولات ورموز QR" sub="لكل طاولة اسم ورمز خاص بها: يمسحه الزبون فيصل طلبه ونداؤه باسم الطاولة مباشرة، دون اسم أو رقم جوال.">
        {data.can_edit && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'add' })}><Plus size={16} /> إضافة طاولة</button>}
        {working.length > 0 && <button className="btn" type="button" disabled={printing} onClick={printAll}><Printer size={16} /> {printing ? 'جارٍ التجهيز…' : `طباعة كل الرموز (${fmtNum(working.length)})`}</button>}
      </PageHead>
      {!data.rows.length ? (
        <StateBox title="لا توجد طاولات بعد">
          <p>{data.can_edit ? 'اضغط «إضافة طاولة» واكتب اسمها، مثل A1، فيظهر رمزها فوراً.' : 'يضيف المالك أو المدير الطاولات من هنا.'}</p>
        </StateBox>
      ) : (
        <div className="tbl-codes">
          {data.rows.map((r) => (
            <article key={r.no} className={`card tbl-code${r.active ? '' : ' is-off'}`}>
              <QrBox url={qr.urlOf(r.no)} size={120} label={`رمز ${tableName(r.no, r.label)}`} />
              <b>{tableName(r.no, r.label)}</b>
              {!r.active && <span className="badge is-warn">موقوفة</span>}
              <div className="row">
                <button className="btn btn-sm" type="button" onClick={() => qr.download(r)} aria-label={`تنزيل رمز ${tableName(r.no, r.label)}`}><Download size={14} /> تنزيل</button>
                {data.can_edit && <button className="icon-btn icon-btn-sm" type="button" onClick={() => setModal({ k: 'edit', row: r })} aria-label={`تعديل ${tableName(r.no, r.label)}`}><Pencil size={15} /></button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {modal?.k === 'add' && <AddTable rows={data.rows} onClose={() => setModal(null)} onAdded={load} />}
      {modal?.k === 'edit' && <EditTable row={modal.row} rows={data.rows} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast('حُفظت الطاولة'); load(); }} />}
    </>
  );
}
