// =========================================================
// «سجل التتبع» (المالك والمدير): من فعل ماذا ومتى. يُكتب تلقائياً من القاعدة،
// ولا يستطيع أحد تعديله أو حذفه. تصفية بالشخص والعملية والبحث، وتنزيل Excel.
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice } from '../lib/format';
import { downloadCSV, rangeDates, type RangeKey } from '../lib/dates';
import { useLatest } from '../lib/live';
import { useBusiness } from '../session/session';
import { ROLE_LABEL, type Role } from '../session/types';
import { PageHead, RangeBar } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';

interface Row { at: string; by: string | null; role: Role | null; action: string; subject: string; details: string }
/** التفاصيل التي هي مبلغ فقط تُعرض بفواصل وعملة */
const detail = (d: string) => (/^\d+$/.test(d) ? fmtPrice(Number(d)) : d);
const DANGER = /إلغاء|حذف|رفض|تراجع|إزالة/;
const fmtWhen = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

export default function Audit() {
  const { business } = useBusiness();
  const init = rangeDates('today')!;
  const [range, setRange] = useState<{ k: RangeKey; from: string; to: string }>({ k: 'today', ...init });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [who, setWho] = useState('');
  const [what, setWhat] = useState('');
  const [q, setQ] = useState('');

  const begin = useLatest();
  const load = useCallback(async () => {
    const fresh = begin();
    setRows(null);
    const { data, error: e } = await sb.rpc('audit_list', { p_cafe: business.id, p_from: range.from, p_to: range.to });
    if (!fresh()) return;
    if (e) { setError(errText(e)); setRows([]); return; }
    setError(''); setRows((data as { rows: Row[] }).rows);
  }, [business.id, range.from, range.to, begin]);
  useEffect(() => { load(); }, [load]);

  const opts = (vals: Array<string | null>) => [...new Set(vals.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'ar'));
  const people = useMemo(() => opts((rows || []).map((r) => r.by)), [rows]);
  const actions = useMemo(() => opts((rows || []).map((r) => r.action)), [rows]);
  const list = (rows || []).filter((r) => (!who || r.by === who) && (!what || r.action === what) && (!q.trim() || `${r.by} ${r.action} ${r.subject} ${r.details}`.includes(q.trim())));

  return (
    <div>
      <PageHead title="سجل التتبع" sub="يُكتب هذا السجل تلقائياً، ولا يستطيع أحد تعديله أو حذفه.">
        {list.length > 0 && <button className="btn" type="button" onClick={() => downloadCSV(`سجل-التتبع-${range.from}-${range.to}`, [['الوقت', 'الشخص', 'الدور', 'العملية', 'على', 'التفاصيل'],
          ...list.map((r) => [fmtWhen(r.at), r.by || 'النظام', r.role ? ROLE_LABEL[r.role] : '', r.action, r.subject, r.details])])}><Download size={16} /> Excel</button>}
      </PageHead>
      <RangeBar range={range.k} from={range.from} to={range.to} onChange={(k, from, to) => setRange({ k, from, to })} />
      {rows && rows.length > 0 && (
        <div className="filters">
          <label className="search"><Search size={16} aria-hidden /><input className="input input-sm" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="رقم طلب، اسم، سبب…" aria-label="بحث" /></label>
          <select className="input input-sm" value={who} onChange={(e) => setWho(e.target.value)} aria-label="الشخص"><option value="">كل الأشخاص</option>{people.map((p) => <option key={p} value={p}>{p}</option>)}</select>
          <select className="input input-sm" value={what} onChange={(e) => setWhat(e.target.value)} aria-label="العملية"><option value="">كل العمليات</option>{actions.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        </div>
      )}
      {!rows ? <Spinner /> : error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox>
        : !list.length ? <StateBox title="لا توجد عمليات"><p>جرّب فترة أخرى أو ألغِ التصفية.</p></StateBox> : (
          <>
            <p className="muted small" style={{ marginBottom: 8 }}>{fmtNum(list.length)} عملية</p>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>العملية</th><th>الشخص</th><th>الوقت</th><th>على</th><th>التفاصيل</th></tr></thead>
              <tbody>{list.map((r, i) => (
                <tr key={i}>
                  <td className="cell-title"><span className={`badge ${DANGER.test(r.action) ? 'is-bad' : r.action === 'موافقة' ? 'is-ok' : ''}`}>{r.action}</span></td>
                  <td data-l="الشخص"><b>{r.by || 'النظام'}</b>{r.role && <><br /><small className="muted">{ROLE_LABEL[r.role]}</small></>}</td>
                  <td className="nowrap" data-l="الوقت">{fmtWhen(r.at)}</td>
                  <td className="wrap" data-l="على">{r.subject || '—'}</td>
                  <td className="wrap" data-l="التفاصيل">{r.details ? detail(r.details) : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </>
        )}
    </div>
  );
}
