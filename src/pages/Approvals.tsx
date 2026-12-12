// =========================================================
// «الموافقات»: المالك والمدير يوافقان على طلبات الكاشير أو يرفضانها (إلغاء طلب أو تعديله بعد ربع ساعة،
// تعديل مصروف أو حذفه). الموافقة تطبّق التغيير فوراً وتُسجَّل في سجل التتبع.
// الكاشير يرى طلباته وما آلت إليه، ويستطيع سحب طلبه قبل القرار. تتحدث الصفحة لحظياً.
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice } from '../lib/format';
import { useCafeChanges } from '../lib/live';
import { useBusiness } from '../session/session';
import { placeText } from '../lib/print';
import { useDialogs } from '../ui/dialog';
import { ConnDot, PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Kind = 'order_cancel' | 'order_edit' | 'expense_edit' | 'expense_delete';
type Status = 'pending' | 'approved' | 'rejected' | 'withdrawn';
interface Req {
  id: number; kind: Kind; status: Status; subject: string; summary: string; reason: string; by: string; at: string; mine?: boolean;
  decided_by?: string | null; decided_at?: string | null; decide_note?: string | null;
  order?: { no: number; kind: string; table?: number | null; table_label?: string | null; name?: string | null; total: number; paid?: boolean; status?: string; lines: Array<{ qty: number; name: string }> } | null;
  expense?: { category: string; amount: number; from_drawer?: boolean; by: string; note?: string | null } | null;
}
const KIND: Record<Kind, string> = { order_cancel: 'إلغاء طلب', order_edit: 'تعديل طلب', expense_edit: 'تعديل مصروف', expense_delete: 'حذف مصروف' };
const STATUS: Record<Status, [string, string]> = { pending: ['بالانتظار', 'is-warn'], approved: ['تمت الموافقة', 'is-ok'], rejected: ['مرفوض', 'is-bad'], withdrawn: ['مسحوب', ''] };
const fmtWhen = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const place = (o: NonNullable<Req['order']>, biz?: string | null) =>
  o.kind === 'table' ? `${o.table_label || `طاولة ${o.table ?? ''}`}${o.name ? ` · ${o.name}` : ''}` : placeText(o as never, biz);

/** تنبيه صوتي قصير عند وصول طلب جديد */
function beep() {
  try {
    const ctx = new AudioContext(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.4);
  } catch { /* المتصفح يمنع الصوت قبل أول لمسة */ }
}

export default function Approvals() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const boss = business.role === 'owner' || business.role === 'manager';
  const [rows, setRows] = useState<Req[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const last = useRef<number | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('requests_list', { p_cafe: business.id, p_pending_only: false });
    if (e) { setError(errText(e)); return; }
    const d = data as { rows: Req[]; pending: number };
    if (boss && last.current !== null && d.pending > last.current) beep();
    last.current = d.pending;
    setError(''); setRows(d.rows);
  }, [business.id, boss]);
  useEffect(() => { load(); }, [load]);
  const conn = useCafeChanges(business.id, load);

  async function decide(r: Req, yes: boolean) {
    let note = '';
    if (!yes) {
      const v = await dialogs.reason(`رفض: ${KIND[r.kind]} ${r.subject}`, { label: 'ملاحظة للكاشير', ok: 'رفض', danger: true, optional: true });
      if (v === null) return;
      note = v;
    }
    setBusy(r.id);
    const { error: e } = await sb.rpc('request_decide', { p_cafe: business.id, p_id: r.id, p_approve: yes, p_note: note });
    setBusy(null);
    if (e) { toast(`${yes ? 'لم يُطبَّق' : 'لم يُرفض'}: ${errText(e)}`, true); return; }
    toast(yes ? 'تمت الموافقة وطُبّق التغيير ✓' : 'رُفض الطلب'); load();
  }
  async function withdraw(r: Req) {
    setBusy(r.id);
    const { error: e } = await sb.rpc('request_withdraw', { p_cafe: business.id, p_id: r.id });
    setBusy(null);
    if (e) { toast(errText(e), true); return; }
    toast('سُحب الطلب'); load();
  }

  if (!rows) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const pend = rows.filter((r) => r.status === 'pending');
  const done = rows.filter((r) => r.status !== 'pending');

  const card = (r: Req) => (
    <article key={r.id} className={`card req-card${r.status === 'pending' ? ' is-pending' : ''}`}>
      <div className="req-head">
        <span className={`badge ${r.kind.startsWith('order') ? 'is-gold' : ''}`}>{KIND[r.kind]}</span>
        <b>{r.subject}</b>
        <span className={`badge ${STATUS[r.status][1]}`} style={{ marginInlineStart: 'auto' }}>{STATUS[r.status][0]}</span>
      </div>
      <p>{r.summary}</p>
      <p className="muted small">السبب: <b>{r.reason}</b> · {r.by} · {fmtWhen(r.at)}</p>
      {r.order ? (
        <div className="req-target"><b>{place(r.order, business?.kind)}</b> <span className="muted"><span className="num">#{fmtNum(r.order.no)}</span> · <span className="money">{fmtPrice(r.order.total)}</span>{r.order.paid ? ' · مدفوع' : ''}{r.order.status === 'cancelled' ? ' · ملغى' : ''}</span>
          <ul className="req-lines">{r.order.lines.map((l, i) => <li key={i}><span className="num">{fmtNum(l.qty)}×</span> {l.name}</li>)}</ul></div>
      ) : r.expense ? (
        <div className="req-target"><b>{r.expense.category}</b> <span className="muted"><span className="money">{fmtPrice(r.expense.amount)}</span>{r.expense.from_drawer ? ' · من الدرج' : ''} · {r.expense.by}</span>{r.expense.note && <><br /><small className="muted">{r.expense.note}</small></>}</div>
      ) : <p className="muted">لم يعد موجوداً.</p>}
      {r.status !== 'pending' && r.decided_by && <p className="muted small">{r.status === 'approved' ? 'وافق' : 'رفض'}: {r.decided_by}{r.decided_at ? ` · ${fmtWhen(r.decided_at)}` : ''}{r.decide_note ? ` · «${r.decide_note}»` : ''}</p>}
      {r.status === 'pending' && (boss ? (
        <div className="row row-start">
          <button className="btn btn-primary btn-sm" type="button" disabled={busy === r.id} onClick={() => decide(r, true)}><Check size={15} /> موافقة</button>
          <button className="btn btn-danger btn-sm" type="button" disabled={busy === r.id} onClick={() => decide(r, false)}><X size={15} /> رفض</button>
        </div>
      ) : r.mine ? <div className="row row-start"><button className="btn btn-ghost btn-sm" type="button" disabled={busy === r.id} onClick={() => withdraw(r)}>سحب الطلب</button></div> : null)}
    </article>
  );

  return (
    <div>
      <PageHead title="الموافقات" sub={boss
        ? 'طلبات الكاشير التي تحتاج إلى موافقتك: إلغاء طلب أو تعديله بعد ربع ساعة، وتعديل مصروف أو حذفه. الموافقة تطبّق التغيير فوراً.'
        : 'طلباتك إلى المالك والمدير وما آلت إليه (آخر 7 أيام).'}>
        <ConnDot conn={conn} />
      </PageHead>
      <section className="section">
        <h3>بالانتظار {pend.length > 0 && <span className="badge is-warn num">{fmtNum(pend.length)}</span>}</h3>
        {pend.length ? <div className="req-grid">{pend.map(card)}</div> : (
          <div className="state"><span className="state-ico"><CheckCircle2 size={26} /></span><h3>لا توجد طلبات بالانتظار</h3></div>
        )}
      </section>
      {done.length > 0 && <section className="section"><h3>آخر 7 أيام</h3><div className="req-grid">{done.map(card)}</div></section>}
    </div>
  );
}
