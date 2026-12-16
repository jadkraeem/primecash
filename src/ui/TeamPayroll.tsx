// =========================================================
// «الحضور والتأخير» داخل الرواتب (للمالك): ساعات كل موظف من تطبيق الفريق،
// والتأخيرات (أكثر من 15 دقيقة سماح) مع خصم مقترح على كامل التأخير من موعد الدوام. لا خصم تلقائياً أبداً: المالك يوافق على كل خصم أو يتجاوزه.
// =========================================================
import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, Check, Undo2, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { fmtD, dayOf } from '../lib/dates';
import { fmtTime, minutesText } from '../lib/team';
import { useBusiness } from '../session/session';
import { useDialogs } from './dialog';
import { useToast } from './toast';

interface Row { user_id: string; name: string; employee_id: number | null; days: number; minutes: number; late_count: number; late_min: number }
interface Late {
  att_id: number; user_id: string; name: string; in_at: string; shift_start: string | null; late_min: number;
  employee_id: number | null; employee: string | null; suggested: number | null;
  decision: 'deduct' | 'excuse' | null; amount: number | null; decided_by: string | null;
}

export function LateRow({ l, onDone }: { l: Late; onDone: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [amount, setAmount] = useState(l.suggested ? String(l.suggested) : '');
  const [busy, setBusy] = useState(false);
  async function decide(action: 'deduct' | 'excuse' | 'reset') {
    let a: number | null = null;
    if (action === 'deduct') {
      a = parseNumber(amount);
      if (!a || a < 1) { toast('اكتب مبلغ الخصم.', true); return; }
      if (!await dialogs.confirm(`خصم ${fmtPrice(a)} من ${l.employee || l.name} بسبب تأخير ${minutesText(l.late_min)}؟ يُسجَّل «خصم» في الرواتب، ويمكن إلغاؤه من سجل الدفعات.`, { ok: 'تأكيد الخصم' })) return;
    }
    setBusy(true);
    const { error } = await sb.rpc('team_late_decide', { p_cafe: business.id, p_att: l.att_id, p_action: action, p_amount: a, p_ref: action === 'deduct' ? crypto.randomUUID() : null });
    setBusy(false);
    if (error) toast(errText(error), true);
    else { toast(action === 'deduct' ? 'سُجّل الخصم في الرواتب' : action === 'excuse' ? 'تُجووز هذا التأخير' : 'أُعيد التأخير إلى قائمة الانتظار'); onDone(); }
  }
  return (
    <article className={`card late-row${l.decision ? ' is-done' : ''}`}>
      <div className="late-who">
        <b>{l.name}</b>
        <small className="muted">{fmtD(dayOf(l.in_at), { weekday: 'long', day: 'numeric', month: 'short' })} · بدأ {fmtTime(l.in_at)}{l.shift_start ? ` والموعد ${fmtTime(l.shift_start)}` : ''}</small>
      </div>
      <span className="badge is-warn">تأخر {minutesText(l.late_min)}</span>
      {l.decision === 'deduct' && <span className="badge is-bad">خُصم {fmtPrice(l.amount || 0)}{l.decided_by ? ` · ${l.decided_by}` : ''}</span>}
      {l.decision === 'excuse' && <>
        <span className="badge is-ok">تُجووز{l.decided_by ? ` · ${l.decided_by}` : ''}</span>
        <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => decide('reset')}><Undo2 size={14} /> تراجع</button>
      </>}
      {!l.decision && (l.employee_id ? (
        <div className="late-act">
          <label className="late-amount"><span className="sr-only">مبلغ الخصم</span>
            <input className="input input-sm num" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="المبلغ" /></label>
          <button className="btn btn-sm" type="button" disabled={busy} onClick={() => decide('deduct')}><Check size={14} /> خصم</button>
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => decide('excuse')}><X size={14} /> تجاوز</button>
        </div>
      ) : (
        <div className="late-act">
          <small className="muted">غير مربوط بموظف في الرواتب. عدّل الموظف واختر «حساب الدخول».</small>
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => decide('excuse')}><X size={14} /> تجاوز</button>
        </div>
      ))}
    </article>
  );
}

export function TeamPayroll({ month, today, stamp, onChanged }: { month: string; today: string; stamp: number; onChanged: () => void }) {
  const { business } = useBusiness();
  const [data, setData] = useState<{ people: Row[]; late: Late[] } | null>(null);
  const [err, setErr] = useState('');
  const [showDone, setShowDone] = useState(false);
  const from = `${month}-01`;
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const end = `${month}-${String(last).padStart(2, '0')}`;
  const to = end > today ? today : end;
  const load = useCallback(async () => {
    if (to < from) { setData({ people: [], late: [] }); return; }
    const { data: d, error } = await sb.rpc('team_payroll', { p_cafe: business.id, p_from: from, p_to: to });
    if (error) { setErr(errText(error)); return; }
    setErr(''); setData(d as { people: Row[]; late: Late[] });
  }, [business.id, from, to]);
  useEffect(() => { load(); }, [load, stamp]);

  if (err) return <p className="banner is-warn">{err}</p>;
  if (!data || (!data.people.length && !data.late.length)) return null;
  const pending = data.late.filter((l) => !l.decision);
  const done = data.late.filter((l) => l.decision);
  return (
    <section className="section team-pay">
      <div className="page-head"><h3><AlarmClock size={18} aria-hidden /> الحضور والتأخير من تطبيق الفريق</h3></div>
      <p className="muted small">الساعات من «بدء الدوام» و«إنهاء الدوام». أول 15 دقيقة سماح. بعدها يُحسب الخصم المقترح على كامل التأخير من موعد بداية الدوام. لا يُخصم شيء تلقائياً: كل خصم بموافقتك، ويظهر لك أيضاً عند تسجيل دفعة الراتب.</p>
      {data.people.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الموظف</th><th>أيام العمل</th><th>الساعات</th><th>التأخير</th></tr></thead>
          <tbody>{data.people.map((p) => (
            <tr key={p.user_id}>
              <td className="cell-title"><b>{p.name}</b>{!p.employee_id && <><br /><small className="muted">غير مربوط بالرواتب</small></>}</td>
              <td data-l="أيام العمل" className="num">{fmtNum(p.days)}</td>
              <td data-l="الساعات">{minutesText(p.minutes)}</td>
              <td data-l="التأخير">{p.late_count ? <span className="badge is-warn">{fmtNum(p.late_count)} مرة · {minutesText(p.late_min)}</span> : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {pending.length > 0 && <>
        <h4 className="late-title">تأخيرات بانتظار قرارك ({fmtNum(pending.length)})</h4>
        <div className="late-list">{pending.map((l) => <LateRow key={l.att_id} l={l} onDone={() => { load(); onChanged(); }} />)}</div>
      </>}
      {done.length > 0 && <>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShowDone(!showDone)}>{showDone ? 'إخفاء' : 'عرض'} التأخيرات المحسومة ({fmtNum(done.length)})</button>
        {showDone && <div className="late-list">{done.map((l) => <LateRow key={l.att_id} l={l} onDone={load} />)}</div>}
      </>}
    </section>
  );
}

/** عند المحاسبة: تأخيرات هذا الموظف التي تنتظر قرارك، داخل نافذة دفعة الراتب */
export function PayLates({ empId, month, today, onChanged }: { empId: number; month: string; today: string; onChanged: () => void }) {
  const { business } = useBusiness();
  const [late, setLate] = useState<Late[]>([]);
  const from = `${month}-01`;
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const end = `${month}-${String(last).padStart(2, '0')}`;
  const to = end > today ? today : end;
  const load = useCallback(async () => {
    if (to < from) return;
    const { data } = await sb.rpc('team_payroll', { p_cafe: business.id, p_from: from, p_to: to });
    setLate(((data as { late: Late[] } | null)?.late || []).filter((l) => !l.decision && l.employee_id === empId));
  }, [business.id, from, to, empId]);
  useEffect(() => { load(); }, [load]);
  if (!late.length) return null;
  const total = late.reduce((a, l) => a + (l.suggested || 0), 0);
  return (
    <div className="pay-lates">
      <p className="banner is-warn"><AlarmClock size={16} aria-hidden /> {fmtNum(late.length)} تأخير بانتظار قرارك هذا الشهر · الخصم المقترح {fmtPrice(total)}. قرّر قبل تسجيل الراتب.</p>
      <div className="late-list">{late.map((l) => <LateRow key={l.att_id} l={l} onDone={() => { load(); onChanged(); }} />)}</div>
    </div>
  );
}
