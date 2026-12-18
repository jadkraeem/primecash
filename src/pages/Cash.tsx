// =========================================================
// «الصندوق والورديات»: فتح الوردية برصيد البداية، المبيعات حسب طريقة الدفع، المصاريف،
// وإغلاق الوردية بعدّ الدرج مع طباعة تقريرها. الحسابات كلها في القاعدة (shift_* و expense_*).
// الكاشير: يعدّل أو يحذف مصروفه خلال ربع ساعة، وبعدها بطلب موافقة من المالك أو المدير.
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, Lock, Pencil, Play, Plus, Printer, Trash2, Hourglass } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { Link } from 'react-router';
import { fmtNum, fmtPrice, fmtTime, parseNumber } from '../lib/format';
import { addExpense, auxbox, cacheGet, cacheSet, isNetError, outbox, useOutbox } from '../lib/offline';
import { dayOf, fmtWhen } from '../lib/dates';
import { useCafeChanges } from '../lib/live';
import { printShift, type ShiftDoc } from '../lib/print';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { ConnDot, Kpi, PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { can } from '../lib/perms';
import { AuxList } from '../ui/AuxList';

interface Expense { id: number; at: string; category: string; note: string | null; amount: number; from_drawer: boolean; by: string; mine?: boolean }
interface OpenShift extends ShiftDoc { orders: number }
interface Current { shift: OpenShift | null; expenses: Expense[]; unpaid: number }
interface Past extends ShiftDoc { closed_at: string; closed_by: string; counted_cash: number; diff: number }
interface Pending { id: number; expense_id?: number | null; summary?: string; status: string }

const CATS = ['مواد أولية', 'رواتب', 'إيجار', 'كهرباء وماء', 'صيانة', 'تنظيف', 'نقل', 'غير ذلك'];
const MIN15 = 15 * 60 * 1000;
const expenseDirect = (e: Expense) => !!e.mine && Date.now() - new Date(e.at).getTime() < MIN15;

function Diff({ d }: { d: number }) {
  if (d === 0) return <span className="tone-ok">مطابق ✓</span>;
  return <span className={`money ${d > 0 ? 'tone-warn' : 'tone-bad'}`}>{d > 0 ? 'زيادة' : 'نقص'} {fmtPrice(Math.abs(d))}</span>;
}

// ---------- نافذة المصروف (إضافة أو تعديل) ----------
function ExpenseForm({ exp, shiftOpen, direct, onDone, onClose }: { exp?: Expense; shiftOpen: boolean; direct: boolean; onDone: (msg: string) => void; onClose: () => void }) {
  const { business } = useBusiness();
  const [amount, setAmount] = useState(exp ? fmtNum(exp.amount) : '');
  const [cat, setCat] = useState(exp?.category || '');
  const [note, setNote] = useState(exp?.note || '');
  const [drawer, setDrawer] = useState(!exp && shiftOpen);
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = parseNumber(amount), c = cat.trim(), n = note.trim();
    if (!a) { setErr('اكتب المبلغ.'); return; }
    if (!c) { setErr('اختر نوع المصروف.'); return; }
    if (exp && a === Number(exp.amount) && c === exp.category && n === (exp.note || '')) { setErr('لم تغيّر شيئاً.'); return; }
    if (exp && !direct && why.trim().length < 3) { setErr('اكتب سبب التعديل (3 أحرف على الأقل).'); return; }
    setBusy(true);
    const add = exp ? null : await addExpense(business.id, { title: `مصروف ${c}`, sub: [n, drawer ? 'من الدرج' : ''].filter(Boolean).join(' · '), total: a, args: { p_amount: a, p_category: c, p_note: n, p_from_drawer: drawer } });
    const { error } = !exp
      ? { error: add!.error }
      : direct
        ? await sb.rpc('expense_edit', { p_cafe: business.id, p_id: exp.id, p_amount: a, p_category: c, p_note: n })
        : await sb.rpc('request_create', { p_cafe: business.id, p_kind: 'expense_edit', p_target: exp.id, p_payload: { amount: a, category: c, note: n }, p_reason: why.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(add?.queued ? 'لا يوجد اتصال: حُفظ المصروف على هذا الجهاز، وسيُرسل عند عودة الإنترنت.' : !exp ? 'سُجّل المصروف ✓' : direct ? 'عُدّل المصروف ✓' : 'أُرسل التعديل إلى المالك والمدير ✓');
  }

  return (
    <Modal title={exp ? 'تعديل مصروف' : 'مصروف جديد'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {exp && !direct && <p className="banner is-warn"><Hourglass size={16} /> يُرسل التعديل إلى المالك أو المدير، ولن يتغير شيء حتى يوافق أحدهما.</p>}
        <label className="field"><span>المبلغ (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <div className="field"><span>النوع</span>
          <input className="input" maxLength={40} value={cat} onChange={(e) => setCat(e.target.value)} placeholder="اختر أو اكتب" aria-label="نوع المصروف" />
          <div className="chips">{CATS.map((c) => <button key={c} type="button" className={`chip${cat === c ? ' is-on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
        </div>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: 10 كيلو حليب" /></label>
        {!exp && (
          <label className="switch-row">
            <input type="checkbox" checked={drawer} disabled={!shiftOpen} onChange={(e) => setDrawer(e.target.checked)} />
            <span><b>دُفع من درج النقد</b><small className="muted">{shiftOpen ? 'يُخصم من المتوقع في الدرج لهذه الوردية.' : 'لا توجد وردية مفتوحة، لذا يُسجَّل المصروف من خارج الدرج.'}</small></span>
          </label>
        )}
        {exp && !direct && <label className="field"><span>سبب التعديل</span><input className="input" maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="مثلاً: خطأ في المبلغ" /></label>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : exp && !direct ? 'إرسال للموافقة' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

// ---------- نافذة إغلاق الوردية ----------
function CloseShift({ s, unpaid, onDone, onClose }: { s: OpenShift; unpaid: number; onDone: (sh: Past, print: boolean) => void; onClose: () => void }) {
  const { business } = useBusiness();
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [print, setPrint] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const waiting = outbox(business.id).length + auxbox(business.id).length;
  const v = parseNumber(count);
  const d = v === null ? null : v - s.expected_cash;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (v === null) { setErr('اكتب المبلغ الذي عددته.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('shift_close', { p_cafe: business.id, p_counted: v, p_note: note.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(data as Past, print);
  }
  return (
    <Modal title="إغلاق الوردية" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <ul className="mini-list">
          <li><span>رصيد البداية</span><b className="money">{fmtPrice(s.opening_cash)}</b></li>
          <li><span>+ مبيعات نقدية</span><b className="money">{fmtPrice(s.cash)}</b></li>
          {!!s.other_in && <li><span>{s.other_in > 0 ? '+' : '−'} مقبوضات أخرى (ديون وعربون وأقساط)</span><b className="money">{fmtPrice(Math.abs(s.other_in))}</b></li>}
          <li><span>− مصاريف من الدرج</span><b className="money">{fmtPrice(s.drawer_expenses)}</b></li>
          <li><b>المتوقع في الدرج</b><b className="money tone-brand">{fmtPrice(s.expected_cash)}</b></li>
        </ul>
        {unpaid > 0 && <p className="banner is-warn"><CircleAlert size={16} /> يوجد {fmtNum(unpaid)} طلب لم يُدفع بعد. إذا قبضت ثمنها فسجّل الدفع قبل الإغلاق.</p>}
        {waiting > 0 && <p className="banner is-warn"><CircleAlert size={16} /> توجد عمليات محفوظة على هذا الجهاز لم تصل بعد ({fmtNum(waiting)}): طلبات أو دفعات أو مصاريف. انتظر وصولها قبل الإغلاق كي يطابق الدرج.</p>}
        <label className="field"><span>عُدّ النقد في الدرج واكتب المبلغ</span><input className="input num" inputMode="numeric" dir="ltr" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        {d !== null && <p className={`diff-box ${d === 0 ? 'is-ok' : 'is-bad'}`}>{d === 0 ? 'الدرج مطابق ✓' : `${d > 0 ? 'زيادة' : 'نقص'} ${fmtPrice(Math.abs(d))}`}</p>}
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: سُحب 500 للبنك" /></label>
        <label className="check"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> اطبع تقرير الوردية بعد الإغلاق</label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-danger btn-block" type="submit" disabled={busy}><Lock size={16} /> {busy ? 'جارٍ الإغلاق…' : 'إغلاق الوردية'}</button>
      </form>
    </Modal>
  );
}

export default function Cash() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  // تعديل المصاريف دون موافقة، وسجل الورديات: للمالك والمدير، أو للكاشير إن فتحهما له المالك
  const boss = can(business, 'expenses');
  const seeShifts = can(business, 'reports');
  const [cur, setCur] = useState<Current | null>(null);
  const [past, setPast] = useState<Past[] | null>(null);
  const [pending, setPending] = useState<Map<number, Pending>>(new Map());
  const [error, setError] = useState('');
  const [typed, setTyped] = useState<string | null>(null);   // null = لم يكتب المستخدم شيئاً
  const [openErr, setOpenErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<null | { kind: 'add' } | { kind: 'edit'; exp: Expense } | { kind: 'close' }>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('shift_current', { p_cafe: business.id });
    if (e) {
      // دون إنترنت: آخر أرقام محفوظة، كي يبقى تسجيل المصاريف ممكناً
      const old = isNetError(e) ? cacheGet<Current>(`shift-${business.id}`) : null;
      if (old) setCur((c) => c ?? old); else setError(errText(e));
      return;
    }
    setError(''); setCur(data as Current); cacheSet(`shift-${business.id}`, data);
    const { data: rq } = await sb.rpc('requests_list', { p_cafe: business.id, p_pending_only: true });
    const rows = ((rq as { rows?: Pending[] } | null)?.rows || []).filter((r) => r.status === 'pending' && r.expense_id);
    setPending(new Map(rows.map((r) => [r.expense_id!, r])));
    if (seeShifts) {
      const { data: h, error: he } = await sb.rpc('shifts_list', { p_cafe: business.id, p_limit: 30 });
      if (!he) setPast(h as Past[]);
    }
  }, [business.id, seeShifts]);

  useEffect(() => { setCur(null); load(); }, [load]);
  const conn = useCafeChanges(business.id, load);
  const ob = useOutbox(business.id, {
    onSent: () => { load(); },
    onAuxSent: (it) => { toast(`وصل إلى النظام: ${it.title}`); load(); },
    onAuxFailed: (it, msg) => toast(`لم يُقبل «${it.title}»: ${msg}`, true),
  });
  // رصيد البداية المقترح = آخر ما عُدّ في الدرج
  const opening = typed ?? (past?.[0] ? fmtNum(past[0].counted_cash) : '');

  async function openShift() {
    const v = parseNumber(opening || '0');
    if (v === null) { setOpenErr('اكتب المبلغ بالأرقام.'); return; }
    setBusy(true);
    const { error: e } = await sb.rpc('shift_open', { p_cafe: business.id, p_opening: v });
    setBusy(false);
    if (e) { setOpenErr(errText(e)); return; }
    setOpenErr(''); setTyped(null); toast('فُتحت الوردية ✓'); load();
  }

  async function delExpense(e: Expense) {
    if (!boss && !expenseDirect(e)) {
      const why = await dialogs.reason(`طلب حذف مصروف ${fmtPrice(e.amount)}`, { label: 'سبب الحذف', note: 'حذف هذا المصروف يحتاج إلى موافقة المالك أو المدير.' });
      if (!why) return;
      const { error: er } = await sb.rpc('request_create', { p_cafe: business.id, p_kind: 'expense_delete', p_target: e.id, p_payload: {}, p_reason: why });
      if (er) toast(errText(er), true); else { toast('أُرسل الطلب إلى المالك والمدير، ولن يتغير شيء حتى يوافقا ✓'); load(); }
      return;
    }
    if (!await dialogs.confirm(`حذف مصروف «${e.category}» ${fmtPrice(e.amount)}؟`, { ok: 'حذف' })) return;
    const { error: er } = await sb.rpc('expense_delete', { p_cafe: business.id, p_id: e.id });
    if (er) toast(errText(er), true); else { toast('حُذف المصروف'); load(); }
  }

  if (!cur) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const s = cur.shift;
  const sameDay = (a: string, b: string) => dayOf(a) === dayOf(b);

  return (
    <div>
      <PageHead title="الصندوق والورديات" sub={<><ConnDot conn={conn} /> {s ? <>وردية مفتوحة من <b>{fmtWhen(s.opened_at)}</b> · فتحها <b>{s.opened_by}</b> · {fmtNum(s.orders)} مدفوع</> : 'لا توجد وردية مفتوحة'}</>}>
        <button className="btn" type="button" onClick={() => setModal({ kind: 'add' })}><Plus size={16} /> مصروف</button>
        {s && <button className="btn btn-danger" type="button" onClick={() => setModal({ kind: 'close' })}><Lock size={16} /> إغلاق الوردية</button>}
      </PageHead>

      {!ob.online && <p className="banner is-bad" role="status"><CircleAlert size={16} /> لا يوجد اتصال بالإنترنت. هذه آخر أرقام وصلت، والمصاريف الجديدة تُحفظ على هذا الجهاز وتُرسل عند عودته.</p>}
      {ob.aux.length > 0 && <section className="section"><h3>محفوظة على هذا الجهاز (لم تصل بعد)</h3><AuxList list={ob.aux} flush={ob.flush} /></section>}
      {!s ? (
        <section className="card panel">
          <label className="field"><span>النقد الموجود في الدرج الآن (رصيد البداية)</span>
            <input className="input num" inputMode="numeric" dir="ltr" placeholder="0" value={opening} onChange={(e) => setTyped(e.target.value)} /></label>
          <p className="muted">افتح وردية لتتمكن من قبض الطلبات وتسجيل مصاريف من الدرج.{past?.[0] && <> أُغلقت آخر وردية وفي الدرج <b className="money">{fmtPrice(past[0].counted_cash)}</b>.</>}</p>
          {openErr && <p className="form-error" role="alert">{openErr}</p>}
          <button className="btn btn-primary" type="button" onClick={openShift} disabled={busy}><Play size={16} /> {busy ? 'جارٍ الفتح…' : 'فتح الوردية'}</button>
        </section>
      ) : (
        <>
          {cur.unpaid > 0 && <p className="banner is-warn"><CircleAlert size={18} /> يوجد {fmtNum(cur.unpaid)} من اليوم لم يُدفع بعد. <Link to="/orders?view=unpaid">انتقل إليها</Link></p>}
          <div className="kpis">
            <Kpi label="رصيد البداية" value={fmtPrice(s.opening_cash)} />
            <Kpi label="مبيعات نقدية" value={fmtPrice(s.cash)} tone="ok" />
            <Kpi label="بطاقة" value={fmtPrice(s.card)} />
            <Kpi label="تحويل" value={fmtPrice(s.transfer)} />
            {!!s.other_in && <Kpi label="مقبوضات أخرى (ديون وعربون وأقساط)" value={fmtPrice(s.other_in)} tone="ok" />}
            <Kpi label="مصاريف من الدرج" value={fmtPrice(s.drawer_expenses)} tone="bad" />
            <Kpi label="المتوقع في الدرج الآن" value={fmtPrice(s.expected_cash)} tone="brand" wide />
          </div>
          <p className="muted dash-note">مجموع مبيعات الوردية: <b className="money">{fmtPrice(s.sales)}</b></p>
          <section className="section">
            <h3>مصاريف الوردية</h3>
            {!cur.expenses.length ? <p className="empty">لا توجد مصاريف في هذه الوردية.</p> : (
              <div className="table-wrap"><table className="data">
                <thead><tr><th>الوقت</th><th>النوع</th><th>المبلغ</th><th>من الدرج؟</th><th>الموظف</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
                <tbody>{cur.expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="num" data-l="الوقت">{fmtTime(e.at)}</td>
                    <td className="wrap" data-l="النوع"><b>{e.category}</b>{e.note && <><br /><small className="muted">{e.note}</small></>}</td>
                    <td className="money" data-l="المبلغ">{fmtPrice(e.amount)}</td>
                    <td data-l="من الدرج؟">{e.from_drawer ? 'نعم' : 'لا'}</td>
                    <td data-l="الموظف">{e.by}</td>
                    <td className="actions">{pending.has(e.id)
                      ? <span className="badge is-warn" title={pending.get(e.id)?.summary}><Hourglass size={12} /> بانتظار الموافقة</span>
                      : <div className="row row-start nowrap">
                          <button className="icon-btn icon-btn-sm" type="button" onClick={() => setModal({ kind: 'edit', exp: e })} aria-label="تعديل المصروف"><Pencil size={15} /></button>
                          <button className="icon-btn icon-btn-sm" type="button" onClick={() => delExpense(e)} aria-label="حذف المصروف"><Trash2 size={15} /></button>
                        </div>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}

      {seeShifts && (
        <section className="section">
          <h3>الورديات السابقة</h3>
          {!past?.length ? <p className="empty">لا توجد ورديات مغلقة بعد.</p> : (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>الفتح</th><th>الإغلاق</th><th>البداية</th><th>المبيعات</th><th>المتوقع</th><th>المعدود</th><th>الفرق</th><th><span className="sr-only">طباعة</span></th></tr></thead>
              <tbody>{past.map((h) => (
                <tr key={h.id}>
                  <td data-l="الفتح">{fmtWhen(h.opened_at)}<br /><small className="muted">{h.opened_by}</small></td>
                  <td data-l="الإغلاق">{sameDay(h.opened_at, h.closed_at) ? fmtTime(h.closed_at) : fmtWhen(h.closed_at)}<br /><small className="muted">{h.closed_by}</small></td>
                  <td className="money" data-l="البداية">{fmtPrice(h.opening_cash)}</td>
                  <td className="money" data-l="المبيعات">{fmtPrice(h.sales)}</td>
                  <td className="money" data-l="المتوقع">{fmtPrice(h.expected_cash)}</td>
                  <td className="money" data-l="المعدود">{fmtPrice(h.counted_cash)}</td>
                  <td data-l="الفرق"><Diff d={h.diff} />{h.note && <><br /><small className="muted">{h.note}</small></>}</td>
                  <td className="actions"><button className="icon-btn icon-btn-sm" type="button" aria-label="اطبع تقرير الوردية" onClick={() => { printShift(business.id, h); toast('أُرسل التقرير إلى الطابعة'); }}><Printer size={15} /></button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      )}

      {modal?.kind === 'add' && <ExpenseForm shiftOpen={!!s} direct onClose={() => setModal(null)} onDone={(m) => { setModal(null); toast(m); load(); }} />}
      {modal?.kind === 'edit' && <ExpenseForm exp={modal.exp} shiftOpen={!!s} direct={boss || expenseDirect(modal.exp)} onClose={() => setModal(null)} onDone={(m) => { setModal(null); toast(m); load(); }} />}
      {modal?.kind === 'close' && s && (
        <CloseShift s={s} unpaid={cur.unpaid} onClose={() => setModal(null)} onDone={(sh, print) => {
          setModal(null);
          if (print) printShift(business.id, sh);
          toast(sh.diff === 0 ? 'أُغلقت الوردية ✓ الدرج مطابق' : `أُغلقت الوردية · ${sh.diff > 0 ? 'زيادة' : 'نقص'} ${fmtPrice(Math.abs(sh.diff))}`);
          load();
        }} />
      )}
    </div>
  );
}
