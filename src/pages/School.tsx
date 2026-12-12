// =========================================================
// «الطلاب والأقساط» (إضافة school): الطلاب وأولياء الأمور والصفوف، والقسط السنوي لكل طالب،
// وقبض الدفعات بإيصال مرقّم يُطبع، والمتأخرات. المالك والمدير يضيفان الطلاب ويلغيان الإيصالات،
// والكاشير يقبض الدفعات فقط.
// =========================================================
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, History, Pencil, Plus, Printer, Search, Wallet } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { downloadCSV, fmtDT } from '../lib/dates';
import { printReceipt } from '../lib/print';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Student { id: number; name: string; guardian: string; phone: string; class_name: string; fee_total: number; year_label: string; note: string; active: boolean; paid: number; last_at: string | null }
interface Pay { id: number; receipt_no: number; amount: number; note: string; at: string; by_name: string; voided_at: string | null; void_reason: string | null }
interface Data { role: string; students: Student[]; month_total: number }

const left = (s: Student) => Math.max(s.fee_total - s.paid, 0);

function StudentForm({ st, classes, onClose, onDone }: { st: Student | null; classes: string[]; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const [f, setF] = useState({ name: st?.name || '', guardian: st?.guardian || '', phone: st?.phone || '', class_name: st?.class_name || '', fee: st ? String(st.fee_total) : '', year: st?.year_label || '', note: st?.note || '', active: st?.active ?? true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) { setErr('اكتب اسم الطالب.'); return; }
    const fee = f.fee.trim() ? parseNumber(f.fee) : 0;
    if (fee === null) { setErr('اكتب القسط رقماً.'); return; }
    if (st && fee < st.paid) { setErr(`القسط أقل مما دفعه الطالب (${fmtPrice(st.paid)}).`); return; }
    setBusy(true);
    const { error } = await sb.rpc('school_save_student', { p_cafe: business.id, p_id: st?.id ?? null, p_s: {
      name: f.name.trim(), guardian: f.guardian.trim(), phone: f.phone.trim(), class_name: f.class_name.trim(), fee_total: String(fee), year_label: f.year.trim(), note: f.note.trim(), active: f.active } });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(st ? 'حُفظت التعديلات ✓' : `أُضيف ${f.name.trim()} ✓`);
  }
  return (
    <Modal title={st ? `تعديل — ${st.name}` : 'طالب جديد'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate autoComplete="off">
        <label className="field"><span>اسم الطالب</span><input className="input" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <div className="form-2">
          <label className="field"><span>الصف أو الشعبة</span><input className="input" maxLength={40} list="pc-classes" value={f.class_name} onChange={(e) => set('class_name', e.target.value)} placeholder="مثلاً: الخامس أ" />
            <datalist id="pc-classes">{classes.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className="field"><span>العام الدراسي</span><input className="input" maxLength={20} value={f.year} onChange={(e) => set('year', e.target.value)} placeholder="2026–2027" /></label>
        </div>
        <label className="field"><span>القسط الكامل (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.fee} onChange={(e) => set('fee', e.target.value)} placeholder="0 = بلا قسط محدد" /></label>
        <div className="form-2">
          <label className="field"><span>ولي الأمر</span><input className="input" maxLength={80} value={f.guardian} onChange={(e) => set('guardian', e.target.value)} /></label>
          <label className="field"><span>جوال ولي الأمر</span><input className="input" maxLength={30} inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        </div>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="مثلاً: حسم إخوة" /></label>
        {st && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> مسجَّل حالياً</label>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

function PayForm({ st, onClose, onDone }: { st: Student; onClose: () => void; onDone: (m: string, print?: () => void) => void }) {
  const { business } = useBusiness();
  const rest = left(st);
  const [amount, setAmount] = useState(rest > 0 ? String(rest) : '');
  const [note, setNote] = useState('');
  const [print, setPrint] = useState(true);
  // القسط النقدي يدخل درج الوردية المفتوحة
  const [shiftOpen, setShiftOpen] = useState(false);
  const [cashIn, setCashIn] = useState(true);
  useEffect(() => { sb.rpc('shift_current', { p_cafe: business.id }).then(({ data }) => setShiftOpen(!!(data as { shift?: unknown } | null)?.shift)); }, [business.id]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref] = useState(() => crypto.randomUUID());
  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = parseNumber(amount);
    if (!a || a <= 0) { setErr('اكتب المبلغ.'); return; }
    if (st.fee_total > 0 && a > rest) { setErr(`المبلغ أكبر من المتبقي (${fmtPrice(rest)}).`); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('school_pay', { p_ref: ref, p_cafe: business.id, p_student: st.id, p_amount: a, p_note: note.trim(), p_cash: cashIn && shiftOpen });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const no = (data as { receipt_no: number }).receipt_no;
    onDone(`قُبضت ${fmtPrice(a)} من ${st.name} · إيصال ${no} ✓`, print ? () => printReceipt(business.id, {
      title: 'إيصال قبض قسط', no: String(no), at: new Date().toISOString(),
      lines: [['الطالب', st.name], ...(st.class_name ? [['الصف', st.class_name] as [string, string]] : []), ...(st.guardian ? [['ولي الأمر', st.guardian] as [string, string]] : [])],
      total: ['المبلغ المقبوض', a],
      after: st.fee_total > 0 ? [['القسط الكامل', fmtPrice(st.fee_total)], ['المدفوع حتى الآن', fmtPrice(st.paid + a)], ['المتبقي', fmtPrice(Math.max(rest - a, 0))]] : undefined,
      note: note.trim() || undefined, by: business.member_name,
    }) : undefined);
  }
  return (
    <Modal title={`قبض قسط — ${st.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {st.fee_total > 0 && <p className="muted">القسط <b className="money">{fmtPrice(st.fee_total)}</b> · دفع <b className="money">{fmtPrice(st.paid)}</b> · المتبقي <b className="money">{fmtPrice(rest)}</b></p>}
        <label className="field"><span>المبلغ (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></label>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: الدفعة الثانية" /></label>
        <label className="switch-row"><input type="checkbox" checked={cashIn && shiftOpen} disabled={!shiftOpen} onChange={(e) => setCashIn(e.target.checked)} />
          <span><b>قُبض نقداً في الدرج</b><small className="muted">{shiftOpen ? 'يُضاف إلى المتوقع في الدرج لهذه الوردية. أزل العلامة إذا دفع بتحويل أو بطاقة.' : 'لا توجد وردية مفتوحة، لذا يُسجَّل خارج الدرج.'}</small></span></label>
        <label className="check"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> اطبع الإيصال</label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ التسجيل…' : 'قبض'}</button>
      </form>
    </Modal>
  );
}

function PaysView({ st, boss, onClose, onChanged }: { st: Student; boss: boolean; onClose: () => void; onChanged: () => void }) {
  const { business } = useBusiness();
  const dialogs = useDialogs();
  const toast = useToast();
  const [pays, setPays] = useState<Pay[] | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('school_payments', { p_cafe: business.id, p_student: st.id });
    if (error) toast(errText(error), true); else setPays(data as Pay[]);
  }, [business.id, st.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function voidPay(p: Pay) {
    const why = await dialogs.reason(`إلغاء الإيصال ${p.receipt_no} (${fmtPrice(p.amount)})`, { label: 'سبب الإلغاء', ok: 'إلغاء الإيصال', danger: true, note: 'يعود المبلغ إلى المتبقي على الطالب، ويبقى الإيصال في السجل مع علامة «ملغى». إن كان قد دخل الدرج نقداً يخرج منه.' });
    if (!why) return;
    const { error } = await sb.rpc('school_void', { p_cafe: business.id, p_id: p.id, p_reason: why });
    if (error) toast(errText(error), true); else { toast('أُلغي الإيصال'); load(); onChanged(); }
  }
  const reprint = (p: Pay) => printReceipt(business.id, { title: 'إيصال قبض قسط (نسخة)', no: String(p.receipt_no), at: p.at, lines: [['الطالب', st.name], ...(st.class_name ? [['الصف', st.class_name] as [string, string]] : [])], total: ['المبلغ المقبوض', p.amount], note: p.note || undefined, by: p.by_name });
  return (
    <Modal title={`إيصالات ${st.name}`} onClose={onClose} wide>
      {!pays ? <Spinner /> : !pays.length ? <p className="empty">لا توجد دفعات بعد.</p> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الإيصال</th><th>المبلغ</th><th>الوقت</th><th>ملاحظة</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>{pays.map((p) => (
            <tr key={p.id} className={p.voided_at ? 'is-off' : ''}>
              <td className="cell-title"><b className="num">#{p.receipt_no}</b></td>
              <td className="money" data-l="المبلغ">{fmtPrice(p.amount)}</td>
              <td className="nowrap" data-l="الوقت">{fmtDT(p.at)}<br /><small className="muted">{p.by_name}</small></td>
              <td className="wrap" data-l="ملاحظة">{p.voided_at ? <><span className="badge is-bad">ملغى</span> {p.void_reason}</> : p.note || '—'}</td>
              <td className="actions"><div className="row row-start nowrap">
                {!p.voided_at && <button className="icon-btn icon-btn-sm" type="button" aria-label={`طباعة الإيصال ${p.receipt_no}`} onClick={() => reprint(p)}><Printer size={15} /></button>}
                {boss && !p.voided_at && <button className="btn btn-ghost btn-sm" type="button" onClick={() => voidPay(p)}>إلغاء</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Modal>
  );
}

function Students() {
  const { business } = useBusiness();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('');
  const [onlyLate, setOnlyLate] = useState(false);
  const [modal, setModal] = useState<null | { k: 'st'; s: Student | null } | { k: 'pay'; s: Student } | { k: 'pays'; s: Student }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('school_list', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as Data);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  const classes = useMemo(() => [...new Set((data?.students || []).map((s) => s.class_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')), [data]);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;

  const boss = data.role === 'owner' || data.role === 'manager';
  const live = data.students.filter((s) => s.active);
  const due = live.reduce((a, s) => a + left(s), 0);
  const paid = live.reduce((a, s) => a + s.paid, 0);
  const lateCount = live.filter((s) => left(s) > 0).length;
  const shown = data.students.filter((s) => (!q.trim() || s.name.includes(q.trim()) || s.guardian.includes(q.trim()) || s.phone.includes(q.trim()))
    && (!cls || s.class_name === cls) && (!onlyLate || (s.active && left(s) > 0)));
  const done = (m: string, print?: () => void) => { setModal(null); toast(m); print?.(); load(); };

  return (
    <div>
      <PageHead title="الطلاب والأقساط" sub="سجّل كل طالب وقسطه، واقبض الدفعات بإيصال مرقّم يُطبع، وتابع المتبقي على كل طالب.">
        {data.students.length > 0 && <button className="btn" type="button" onClick={() => downloadCSV('الطلاب-والأقساط', [['الطالب', 'الصف', 'ولي الأمر', 'الجوال', 'القسط', 'المدفوع', 'المتبقي', 'الحالة'],
          ...data.students.map((s) => [s.name, s.class_name, s.guardian, s.phone, s.fee_total, s.paid, left(s), s.active ? 'مسجَّل' : 'غير مسجَّل'])])}><Download size={16} /> Excel</button>}
        {boss && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'st', s: null })}><Plus size={16} /> طالب</button>}
      </PageHead>
      <div className="kpis">
        <Kpi label="المقبوض هذا الشهر" value={fmtPrice(data.month_total)} tone="brand" wide />
        <Kpi label="المتبقي على الطلاب" value={fmtPrice(due)} tone={due ? 'warn' : 'ok'} />
        <Kpi label="المدفوع من الأقساط" value={fmtPrice(paid)} tone="ok" />
        <Kpi label="طلاب عليهم متبقٍ" value={fmtNum(lateCount)} tone={lateCount ? 'bad' : undefined} />
      </div>
      {data.students.length > 0 && (
        <div className="filters">
          <label className="search"><Search size={16} aria-hidden /><input className="input input-sm" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم الطالب أو ولي الأمر…" aria-label="بحث" /></label>
          {classes.length > 0 && <select className="input input-sm" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="الصف"><option value="">كل الصفوف</option>{classes.map((c) => <option key={c} value={c}>{c}</option>)}</select>}
          <label className="check"><input type="checkbox" checked={onlyLate} onChange={(e) => setOnlyLate(e.target.checked)} /> عليهم متبقٍ فقط</label>
        </div>
      )}
      {!data.students.length ? (
        <StateBox title="لا يوجد طلاب بعد"><p>{boss ? 'أضف الطلاب مع صفوفهم وأقساطهم، ثم اقبض الدفعات بإيصالات مرقّمة.' : 'يضيف المالك أو المدير الطلاب من هنا.'}</p>
          {boss && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'st', s: null })}><Plus size={16} /> طالب</button>}</StateBox>
      ) : !shown.length ? <p className="empty">لا نتائج.</p> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الطالب</th><th>الصف</th><th>القسط</th><th>المدفوع</th><th>المتبقي</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>{shown.map((s) => {
            const r = left(s);
            const pct = s.fee_total > 0 ? Math.min(100, (s.paid / s.fee_total) * 100) : 0;
            return (
              <tr key={s.id} className={s.active ? '' : 'is-off'}>
                <td className="cell-title"><b>{s.name}</b>{!s.active && <> <span className="badge">غير مسجَّل</span></>}<br /><small className="muted">{[s.guardian, s.phone].filter(Boolean).join(' · ') || '—'}</small></td>
                <td data-l="الصف">{s.class_name || '—'}{s.year_label && <><br /><small className="muted">{s.year_label}</small></>}</td>
                <td className="money" data-l="القسط">{s.fee_total ? fmtPrice(s.fee_total) : '—'}</td>
                <td data-l="المدفوع"><span className="money">{fmtPrice(s.paid)}</span>{s.fee_total > 0 && <span className="share"><span className="bars-track"><span className="bars-fill" style={{ width: `${pct}%` }} /></span><span className="num">{fmtNum(Math.round(pct))}٪</span></span>}</td>
                <td className="money" data-l="المتبقي"><b className={r > 0 ? 'tone-warn' : 'tone-ok'}>{s.fee_total ? (r > 0 ? fmtPrice(r) : 'مسدَّد ✓') : '—'}</b></td>
                <td className="actions"><div className="row row-start nowrap">
                  {s.active && <button className="btn btn-primary btn-sm" type="button" disabled={s.fee_total > 0 && r <= 0} onClick={() => setModal({ k: 'pay', s })}><Wallet size={14} /> قبض</button>}
                  <button className="icon-btn icon-btn-sm" type="button" aria-label={`إيصالات ${s.name}`} onClick={() => setModal({ k: 'pays', s })}><History size={15} /></button>
                  {boss && <button className="icon-btn icon-btn-sm" type="button" aria-label={`تعديل ${s.name}`} onClick={() => setModal({ k: 'st', s })}><Pencil size={15} /></button>}
                </div></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {modal?.k === 'st' && <StudentForm st={modal.s} classes={classes} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'pay' && <PayForm st={modal.s} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'pays' && <PaysView st={modal.s} boss={boss} onClose={() => setModal(null)} onChanged={load} />}
    </div>
  );
}

// الرسوم والخدمات (قسط، كتب، نقل…) تُدار من هنا، ضمن «الطلاب والأقساط»، بدل بند منيو مستقل
const Fees = lazy(() => import('./Catalog'));
export default function School() {
  const { business } = useBusiness();
  const boss = business.role === 'owner' || business.role === 'manager';
  const [tab, setTab] = useState<'students' | 'fees'>('students');
  return (
    <div>
      {boss && <div className="row row-start" style={{ marginBottom: 14 }}><Seg label="القسم" value={tab} onChange={setTab} options={[['students', 'الطلاب والأقساط'], ['fees', 'الرسوم والخدمات']]} /></div>}
      {tab === 'fees' && boss ? <Suspense fallback={<Spinner />}><Fees /></Suspense> : <Students />}
    </div>
  );
}
