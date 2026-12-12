// =========================================================
// «سجل الطباعة»: كل ورقة أُرسلت للطابعة (فاتورة، ورقة مطبخ، تقرير وردية، إيصال): من طبعها، ومتى،
// وهل هي نسخة مكررة. السجل لا يُعدَّل ولا يُحذف. الكاشير يرى اليوم فقط، والمالك والمدير أي فترة حتى 3 أشهر.
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Printer, Search } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice } from '../lib/format';
import { fmtWhen, today } from '../lib/dates';
import { flushPrintLog, getPaper, loadPrintSettings, previewThermal, reprint, tableText, tplOf, type LogRow } from '../lib/print';
import { useLatest } from '../lib/live';
import { useBusiness } from '../session/session';
import { flowOf } from '../business/identity';
import { Modal } from '../ui/dialog';
import { Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Row = LogRow & { copy: number };
const KIND: Record<string, string> = { invoice: 'فاتورة', kitchen: 'ورقة مطبخ', shift: 'تقرير وردية' };
const who = (r: Row, biz?: string | null) => {
  const s = r.snapshot as Record<string, unknown>;
  if (r.kind === 'shift') return '';
  if (s?.title) return String(s.title);
  if (s?.kind === 'table') return tableText(s.table as number, s.table_label as string);
  return (s?.name as string) || (s?.kind === 'takeaway' ? flowOf(biz).take : flowOf(biz).counter);
};

function View({ r, onClose, onAgain }: { r: Row; onClose: () => void; onAgain: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) previewThermal(tplOf(r), getPaper(), ref.current); }, [r]);
  return (
    <Modal title={`${KIND[r.kind]} #${r.doc_no}`} onClose={onClose}>
      <div className="form">
        <p className="muted small">طبعها <b>{r.by || '—'}</b> · {fmtWhen(r.at)}{r.copy > 1 ? ` · نسخة رقم ${fmtNum(r.copy)}` : ''}</p>
        <div ref={ref} data-preview-id="log" className="rc-preview-box" />
        <button className="btn btn-primary btn-block" type="button" onClick={onAgain}><Printer size={16} /> اطبع نسخة</button>
      </div>
    </Modal>
  );
}

export default function PrintLog() {
  const { business } = useBusiness();
  const toast = useToast();
  const boss = business.role === 'owner' || business.role === 'manager';
  const d = today();
  const [from, setFrom] = useState(d);
  const [to, setTo] = useState(d);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<Row | null>(null);

  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    if (from && to && to < from) { setError('يجب أن يكون تاريخ «إلى» بعد «من».'); return; }
    await flushPrintLog();
    const { data, error: e } = await sb.rpc('print_log_list', { p_cafe: business.id, p_from: boss ? from : null, p_to: boss ? to : null });
    if (!fresh()) return;
    if (e) { setError(errText(e)); return; }
    setError(''); setRows((data as { rows: Row[] }).rows || []);
  }, [business.id, boss, from, to, begin]);
  useEffect(() => { load(); loadPrintSettings(business.id).catch(() => {}); }, [load, business.id]);

  function again(r: Row) {
    reprint(business.id, r);
    toast('أُرسلت النسخة إلى الطابعة');
    setTimeout(load, 2500);
  }

  const s = q.trim().toLowerCase();
  const list = (rows || []).filter((r) => (!kind || r.kind === kind) && (!s || `${r.doc_no} ${who(r, business?.kind)} ${r.by}`.toLowerCase().includes(s)));
  const copies = list.filter((r) => r.copy > 1).length;
  const sum = list.filter((r) => r.kind === 'invoice' && r.copy === 1).reduce((a, r) => a + Number(r.total || 0), 0);

  return (
    <div>
      <PageHead title="سجل الطباعة" sub={boss ? 'كل ورقة طُبعت: من طبعها ومتى، والنسخ المكررة. لا يُعدَّل ولا يُحذف.' : 'تظهر لك طبعات اليوم. السجل الكامل للمالك والمدير.'} />
      <div className="filters">
        {boss && <>
          <label className="field field-inline"><span>من</span><input className="input input-sm" type="date" value={from} max={d} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field field-inline"><span>إلى</span><input className="input input-sm" type="date" value={to} max={d} onChange={(e) => setTo(e.target.value)} /></label>
        </>}
        <Seg label="النوع" value={kind} onChange={setKind} options={[['', 'الكل'], ...Object.entries(KIND)] as Array<[string, string]>} />
        <label className="search"><Search size={16} aria-hidden /><input className="input input-sm" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث برقم الطلب أو الاسم" aria-label="بحث" /></label>
      </div>
      {error ? <StateBox title="تعذّر التحميل"><p>{error}</p></StateBox> : !rows ? <Spinner /> : !list.length ? (
        <StateBox title="لا توجد طبعات"><p>جرّب فترة أخرى أو نوعاً آخر.</p></StateBox>
      ) : <>
        <div className="kpis">
          <Kpi label="عدد الأوراق" value={fmtNum(list.length)} />
          <Kpi label="نسخ مكررة" value={fmtNum(copies)} tone={copies ? 'bad' : undefined} />
          <Kpi label="مجموع الفواتير (أول طبعة)" value={fmtPrice(sum)} tone="brand" />
        </div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الوقت</th><th>النوع</th><th>الرقم</th><th>المبلغ</th><th>الطابع</th><th /></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id}>
              <td className="nowrap" data-l="الوقت">{fmtWhen(r.at)}</td>
              <td data-l="النوع">{KIND[r.kind]}{r.copy > 1 && <> <span className="badge is-warn">نسخة {fmtNum(r.copy)}</span></>}</td>
              <td className="cell-title"><b className="num">#{r.doc_no}</b>{who(r, business?.kind) && <><br /><small className="muted">{who(r, business?.kind)}</small></>}</td>
              <td className="money" data-l="المبلغ">{r.total != null ? fmtPrice(r.total) : '—'}</td>
              <td data-l="الطابع">{r.by || '—'}</td>
              <td className="actions"><span className="row row-start acts">
                <button className="btn btn-sm" type="button" onClick={() => setView(r)}><Eye size={14} /> عرض</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => again(r)}><Printer size={14} /> نسخة</button>
              </span></td>
            </tr>
          ))}</tbody>
        </table></div>
      </>}
      {view && <View r={view} onClose={() => setView(null)} onAgain={() => { again(view); setView(null); }} />}
    </div>
  );
}
