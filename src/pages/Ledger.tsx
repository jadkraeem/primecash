// =========================================================
// شاشة «حساب جارٍ» مشتركة لإضافتين:
// - العملاء والديون (credit): دَين على العميل، وتسديد منه. الرصيد = ما بقي عليه.
// - الموردون والمشتريات (suppliers): فاتورة شراء، ودفعة للمورد (تُسجَّل مصروفاً «مشتريات»). الرصيد = ما بقي له.
// الحساب والصلاحيات كلها في القاعدة (pv_0030)؛ الإلغاء بسبب ولا حذف.
// =========================================================
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpLeft, Download, History, Pencil, Plus, Printer, Search } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { downloadCSV, fmtDT } from '../lib/dates';
import { printReceipt } from '../lib/print';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { Kpi, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { can } from '../lib/perms';
import type { Business } from '../session/types';

type Mode = 'credit' | 'suppliers';
interface Party { id: number; name: string; phone: string; note: string; active: boolean; balance: number; last_at: string | null; credit_limit?: number | null; bought_30?: number }
interface Move { id: number; kind: string; amount: number; note: string; at: string; by_name: string; voided_at: string | null; void_reason: string | null; invoice_no?: string; expense_id?: number | null }
interface Data { role: string; shift_open?: boolean; customers?: Party[]; suppliers?: Party[] }

const CFG = {
  credit: {
    title: 'العملاء والديون', party: 'عميل', parties: 'العملاء', list: 'credit_list', moves: 'credit_moves', save: 'credit_save_customer', saveKey: 'p_c',
    move: 'credit_move', void: 'credit_void',
    kinds: { debt: 'دَين عليه', payment: 'تسديد منه' } as Record<string, string>,
    plus: 'debt', minus: 'payment', balance: 'الدَّين المتبقي', total: 'مجموع الديون على العملاء',
    sub: 'سجّل ما يأخذه العميل دَيناً وما يسدّده، والرصيد يُحسب وحده. يمكنك تحديد سقف للدَّين لكل عميل.',
    none: 'لا يوجد عملاء بعد',
    empty: 'أضف العميل الذي يشتري بالدَّين، ثم سجّل حركاته.',
  },
  suppliers: {
    title: 'الموردون والمشتريات', party: 'مورد', parties: 'الموردون', list: 'suppliers_list', moves: 'supplier_moves', save: 'supplier_save', saveKey: 'p_s',
    move: 'supplier_move', void: 'supplier_void',
    kinds: { purchase: 'فاتورة شراء', payment: 'دفعة له' } as Record<string, string>,
    plus: 'purchase', minus: 'payment', balance: 'المتبقي له', total: 'المستحق للموردين',
    sub: 'سجّل فواتير الشراء وما تدفعه لكل مورد. الدفعة تُسجَّل مصروفاً «مشتريات» في الصندوق تلقائياً.',
    none: 'لا يوجد موردون بعد',
    empty: 'أضف المورد، ثم سجّل فواتيره ودفعاتك له.',
  },
} as const;

function PartyForm({ mode, party, onClose, onDone }: { mode: Mode; party: Party | null; onClose: () => void; onDone: (m: string) => void }) {
  const { business } = useBusiness();
  const c = CFG[mode];
  const [f, setF] = useState({ name: party?.name || '', phone: party?.phone || '', note: party?.note || '', limit: party?.credit_limit != null ? String(party.credit_limit) : '', active: party?.active ?? true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) { setErr(`اكتب اسم ال${c.party}.`); return; }
    const limit = f.limit.trim() ? parseNumber(f.limit) : null;
    if (f.limit.trim() && limit === null) { setErr('اكتب سقف الدَّين رقماً، أو اتركه فارغاً.'); return; }
    setBusy(true);
    const body: Record<string, unknown> = { name: f.name.trim(), phone: f.phone.trim(), note: f.note.trim(), active: f.active };
    if (mode === 'credit') body.credit_limit = limit === null ? '' : String(limit);
    const { error } = await sb.rpc(c.save, { p_cafe: business.id, p_id: party?.id ?? null, [c.saveKey]: body });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(party ? 'حُفظت التعديلات ✓' : `أُضيف ${f.name.trim()} ✓`);
  }
  return (
    <Modal title={party ? `تعديل — ${party.name}` : `${c.party} جديد`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate autoComplete="off">
        <label className="field"><span>الاسم</span><input className="input" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>رقم الجوال (اختياري)</span><input className="input" maxLength={30} inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        {mode === 'credit' && <label className="field"><span>سقف الدَّين (اختياري، ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value })} placeholder="بلا سقف" /></label>}
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {party && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {mode === 'credit' ? 'مسموح له بالدَّين' : 'نتعامل معه حالياً'}</label>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

function MoveForm({ mode, party, shiftOpen, first, onClose, onDone }: { mode: Mode; party: Party; shiftOpen: boolean; first: string; onClose: () => void; onDone: (m: string, print?: () => void) => void }) {
  const { business } = useBusiness();
  const c = CFG[mode];
  const [kind, setKind] = useState(first);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [invoice, setInvoice] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [cashIn, setCashIn] = useState(true);   // سداد العميل نقداً يدخل درج الوردية المفتوحة
  const [print, setPrint] = useState(mode === 'credit');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref] = useState(() => crypto.randomUUID());
  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = parseNumber(amount);
    if (!a || a <= 0) { setErr('اكتب المبلغ.'); return; }
    if (kind === c.minus && a > party.balance) { setErr(`المبلغ أكبر من ${c.balance} (${fmtPrice(party.balance)}).`); return; }
    setBusy(true);
    const args: Record<string, unknown> = mode === 'credit'
      ? { p_ref: ref, p_cafe: business.id, p_customer: party.id, p_kind: kind, p_amount: a, p_note: note.trim(), p_cash: kind === 'payment' && cashIn && shiftOpen }
      : { p_ref: ref, p_cafe: business.id, p_supplier: party.id, p_kind: kind, p_amount: a, p_note: note.trim(), p_invoice: invoice.trim(), p_from_drawer: kind === 'payment' && drawer };
    const { data, error } = await sb.rpc(c.move, args);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const id = (data as { id: number }).id;
    const after = kind === c.plus ? party.balance + a : party.balance - a;
    onDone(`سُجّل: ${c.kinds[kind]} ${fmtPrice(a)} ✓`, mode === 'credit' && kind === 'payment' && print ? () => printReceipt(business.id, {
      title: 'إيصال تسديد', no: String(id), at: new Date().toISOString(), lines: [['العميل', party.name]], total: ['المبلغ المدفوع', a],
      after: [['الدَّين المتبقي', fmtPrice(after)]], note: note.trim() || undefined, by: business.member_name,
    }) : undefined);
  }
  return (
    <Modal title={`${party.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">{c.balance}: <b className="money">{fmtPrice(party.balance)}</b>{party.credit_limit != null && <> · السقف <b className="money">{fmtPrice(party.credit_limit)}</b></>}</p>
        <div className="field"><span>النوع</span><Seg label="نوع الحركة" value={kind} options={Object.entries(c.kinds) as Array<[string, string]>} onChange={setKind} /></div>
        <label className="field"><span>المبلغ (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></label>
        {mode === 'suppliers' && kind === 'purchase' && <label className="field"><span>رقم الفاتورة (اختياري)</span><input className="input" maxLength={40} value={invoice} onChange={(e) => setInvoice(e.target.value)} /></label>}
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === 'credit' && kind === 'debt' ? 'مثلاً: فاتورة رقم 12' : ''} /></label>
        {mode === 'suppliers' && kind === 'payment' && (
          <label className="switch-row"><input type="checkbox" checked={drawer} disabled={!shiftOpen} onChange={(e) => setDrawer(e.target.checked)} />
            <span><b>دُفعت من درج النقد</b><small className="muted">{shiftOpen ? 'تُخصم من المتوقع في الدرج لهذه الوردية.' : 'لا توجد وردية مفتوحة، لذا تُسجَّل من خارج الدرج.'}</small></span></label>
        )}
        {mode === 'credit' && kind === 'payment' && (
          <label className="switch-row"><input type="checkbox" checked={cashIn && shiftOpen} disabled={!shiftOpen} onChange={(e) => setCashIn(e.target.checked)} />
            <span><b>قُبض نقداً في الدرج</b><small className="muted">{shiftOpen ? 'يُضاف إلى المتوقع في الدرج لهذه الوردية. أزل العلامة إذا دفع بتحويل أو بطاقة.' : 'لا توجد وردية مفتوحة، لذا يُسجَّل خارج الدرج.'}</small></span></label>
        )}
        {mode === 'credit' && kind === 'payment' && <label className="check"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> اطبع إيصالاً للعميل</label>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ التسجيل…' : 'تسجيل'}</button>
      </form>
    </Modal>
  );
}

function MovesView({ mode, party, boss, onClose, onChanged }: { mode: Mode; party: Party; boss: boolean; onClose: () => void; onChanged: () => void }) {
  const { business } = useBusiness();
  const dialogs = useDialogs();
  const toast = useToast();
  const c = CFG[mode];
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await sb.rpc(c.moves, mode === 'credit' ? { p_cafe: business.id, p_customer: party.id } : { p_cafe: business.id, p_supplier: party.id });
    if (error) setErr(errText(error)); else setMoves(data as Move[]);
  }, [business.id, party.id, mode, c.moves]);
  useEffect(() => { load(); }, [load]);
  async function voidMove(m: Move) {
    const why = await dialogs.reason(`إلغاء ${c.kinds[m.kind]} (${fmtPrice(m.amount)})`, { label: 'سبب الإلغاء', ok: 'إلغاء الحركة', danger: true,
      note: m.expense_id ? 'يُحذف مصروفها من «الصندوق» أيضاً.' : 'يُعاد حساب الرصيد دونها.' });
    if (!why) return;
    const { error } = await sb.rpc(c.void, { p_cafe: business.id, p_id: m.id, p_reason: why });
    if (error) toast(errText(error), true); else { toast('أُلغيت الحركة'); load(); onChanged(); }
  }
  return (
    <Modal title={`سجل ${party.name}`} onClose={onClose} wide>
      {err ? <p className="form-error">{err}</p> : !moves ? <Spinner /> : !moves.length ? <p className="empty">لا توجد حركات بعد.</p> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>النوع</th><th>المبلغ</th><th>الوقت</th><th>ملاحظة</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>{moves.map((m) => (
            <tr key={m.id} className={m.voided_at ? 'is-off' : ''}>
              <td className="cell-title"><span className={`badge ${m.kind === c.plus ? 'is-warn' : 'is-ok'}`}>{c.kinds[m.kind]}</span>{m.invoice_no ? <small className="muted"> · فاتورة {m.invoice_no}</small> : null}</td>
              <td className="money" data-l="المبلغ">{fmtPrice(m.amount)}</td>
              <td className="nowrap" data-l="الوقت">{fmtDT(m.at)}<br /><small className="muted">{m.by_name}</small></td>
              <td className="wrap" data-l="ملاحظة">{m.voided_at ? <><span className="badge is-bad">ملغاة</span> {m.void_reason}</> : m.note || '—'}</td>
              <td className="actions">{boss && !m.voided_at && <button className="btn btn-ghost btn-sm" type="button" onClick={() => voidMove(m)}>إلغاء</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Modal>
  );
}

export default function Ledger({ mode }: { mode: Mode }) {
  const { business } = useBusiness();
  const toast = useToast();
  const c = CFG[mode];
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [modal, setModal] = useState<null | { k: 'party'; p: Party | null } | { k: 'move'; p: Party; first: string } | { k: 'moves'; p: Party }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc(c.list, { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    const v = d as Data;
    // قائمة العملاء لا تعيد حالة الوردية: نسأل الصندوق مباشرة (لسداد الدين نقداً في الدرج)
    if (v.shift_open === undefined) {
      const { data: sc } = await sb.rpc('shift_current', { p_cafe: business.id });
      v.shift_open = !!(sc as { shift?: unknown } | null)?.shift;
    }
    setError(''); setData(v);
  }, [business.id, c.list]);
  useEffect(() => { setData(null); load(); }, [load]);

  const parties = useMemo(() => (data ? (mode === 'credit' ? data.customers : data.suppliers) || [] : []), [data, mode]);
  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;

  const boss = can({ role: data.role as Business['role'], perms: business.perms }, mode === 'credit' ? 'credit' : 'suppliers');
  const total = parties.reduce((a, p) => a + Math.max(p.balance, 0), 0);
  const open = parties.filter((p) => p.balance > 0).length;
  const shown = parties.filter((p) => (!q.trim() || p.name.includes(q.trim()) || p.phone.includes(q.trim())) && (!onlyOpen || p.balance > 0));
  const done = (m: string, print?: () => void) => { setModal(null); toast(m); print?.(); load(); };

  return (
    <div>
      <PageHead title={c.title} sub={c.sub}>
        {parties.length > 0 && <button className="btn" type="button" onClick={() => downloadCSV(c.title, [['الاسم', 'الجوال', c.balance, 'آخر حركة', 'ملاحظة'], ...parties.map((p) => [p.name, p.phone, p.balance, p.last_at ? fmtDT(p.last_at) : '', p.note])])}><Download size={16} /> Excel</button>}
        <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'party', p: null })}><Plus size={16} /> {c.party}</button>
      </PageHead>
      <div className="kpis">
        <Kpi label={c.total} value={fmtPrice(total)} tone="brand" wide />
        <Kpi label={`${c.parties} الذين لهم رصيد`} value={fmtNum(open)} tone={open ? 'warn' : 'ok'} />
        {mode === 'suppliers' && <Kpi label="مشتريات آخر 30 يوماً" value={fmtPrice(parties.reduce((a, p) => a + (p.bought_30 || 0), 0))} />}
      </div>
      {parties.length > 0 && (
        <div className="filters">
          <label className="search"><Search size={16} aria-hidden /><input className="input input-sm" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الرقم…" aria-label="بحث" /></label>
          <label className="check"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> من لهم رصيد فقط</label>
        </div>
      )}
      {!parties.length ? (
        <StateBox title={c.none}><p>{c.empty}</p><button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'party', p: null })}><Plus size={16} /> {c.party}</button></StateBox>
      ) : !shown.length ? <p className="empty">لا نتائج.</p> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الاسم</th><th>{c.balance}</th><th>آخر حركة</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>{shown.map((p) => (
            <tr key={p.id} className={p.active ? '' : 'is-off'}>
              <td className="cell-title"><b>{p.name}</b>{!p.active && <> <span className="badge">موقوف</span></>}<br /><small className="muted num">{p.phone || '—'}</small>{p.note && <><br /><small className="muted">{p.note}</small></>}</td>
              <td className="money" data-l={c.balance}><b className={p.balance > 0 ? 'tone-warn' : 'tone-ok'}>{fmtPrice(p.balance)}</b>{p.credit_limit != null && <><br /><small className="muted">السقف {fmtPrice(p.credit_limit)}</small></>}</td>
              <td data-l="آخر حركة"><small className="muted">{p.last_at ? fmtDT(p.last_at) : '—'}</small></td>
              <td className="actions"><div className="row row-start nowrap">
                <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'move', p, first: c.plus })}><ArrowUpLeft size={14} /> {c.kinds[c.plus]}</button>
                <button className="btn btn-primary btn-sm" type="button" disabled={p.balance <= 0} onClick={() => setModal({ k: 'move', p, first: c.minus })}><ArrowDownLeft size={14} /> {c.kinds[c.minus]}</button>
                <button className="icon-btn icon-btn-sm" type="button" aria-label={`سجل ${p.name}`} onClick={() => setModal({ k: 'moves', p })}><History size={15} /></button>
                <button className="icon-btn icon-btn-sm" type="button" aria-label={`تعديل ${p.name}`} onClick={() => setModal({ k: 'party', p })}><Pencil size={15} /></button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {mode === 'credit' && <p className="muted small dash-note" style={{ marginTop: 12 }}><Printer size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> عند تسجيل تسديد يمكنك طباعة إيصال للعميل على طابعة الفواتير.</p>}
      {modal?.k === 'party' && <PartyForm mode={mode} party={modal.p} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'move' && <MoveForm mode={mode} party={modal.p} first={modal.first} shiftOpen={!!data.shift_open} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'moves' && <MovesView mode={mode} party={modal.p} boss={boss} onClose={() => setModal(null)} onChanged={load} />}
    </div>
  );
}
