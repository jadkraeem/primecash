// =========================================================
// «المخزون والجرد»: المواد ورصيدها، الشراء والهدر، وصفة كل صنف (تُخصم تلقائياً عند البيع) مع «اقتراح مقادير» (lib/recipe-suggest.ts)،
// الجرد، سجل الحركات، وتقرير الكلفة والربح. الحسابات والصلاحيات في القاعدة (inv_* في pv_0008).
// =========================================================
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ClipboardCheck, Pencil, Plus, Search, ShoppingCart, Sparkles, Trash2, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseDecimal, parseNumber } from '../lib/format';
import { fmtWhen, rangeDates, type RangeKey } from '../lib/dates';
import { useCafeChanges } from '../lib/live';
import { examplesOf } from '../business/identity';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { ConnDot, Kpi, PageHead, RangeBar, Seg } from '../ui/kit';
import { Bars } from '../ui/charts';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { askAssistant, libraryFor, matchMaterial, type Suggestion } from '../lib/recipe-suggest';
import { can } from '../lib/perms';

type Unit = 'g' | 'ml' | 'pc';
interface Mat { id: number; name: string; unit: Unit; stock: number; min: number; cost: number; used_in: number }
interface RecipeLine { material_id: number; qty: number }
interface InvItem { id: number; name: string; category: string; price: number; cost: number; recipe: RecipeLine[] }
interface Move { at: string; name: string; unit: Unit; kind: keyof typeof KIND; qty: number; stock_after: number; value: number; by: string | null; note: string | null; order_no: number | null }
interface InvData { role: string; materials: Mat[]; items: InvItem[]; moves: Move[] }
interface Report { sales: number; cogs: number; waste: number; purchases: number; count_diff: number; usage: Array<{ name: string; unit: Unit; qty: number; value: number }>; waste_list: Array<{ name: string; unit: Unit; qty: number; value: number }> }

const UNITS: Record<Unit, { small: string; big: string | null; name: string; bigName: string | null; f: number }> = {
  g: { small: 'غ', big: 'كغ', name: 'غرام', bigName: 'كيلو', f: 1000 },
  ml: { small: 'مل', big: 'لتر', name: 'مل', bigName: 'لتر', f: 1000 },
  pc: { small: 'قطعة', big: null, name: 'قطعة', bigName: null, f: 1 },
};
const KIND = { purchase: ['شراء', 'is-ok'], sale: ['بيع', 'is-gold'], cancel: ['إلغاء طلب', ''], waste: ['هدر', 'is-bad'], count: ['جرد', 'is-warn'] } as const;
const WASTE_WHY = ['انسكب', 'تلف', 'انتهت صلاحيته', 'تجربة وصفة'];
const DEC = new Intl.NumberFormat('ar-SY-u-nu-latn', { maximumFractionDigits: 3 });
const fmtDec = (n: number) => DEC.format(n);
/** الكمية بوحدة مقروءة: 1,250 غ ← 1.25 كغ */
function fmtQty(n: number, unit: Unit) {
  const u = UNITS[unit], v = Number(n);
  return u.big && Math.abs(v) >= u.f ? `${fmtDec(v / u.f)} ${u.big}` : `${fmtDec(v)} ${u.small}`;
}
const unitCost = (m: Mat) => `${fmtPrice(Math.round(Number(m.cost) * UNITS[m.unit].f))} / ${UNITS[m.unit].big || UNITS[m.unit].small}`;
/** كمية: حتى 9 خانات و3 بعد الفاصلة («2,5» و«٢٫٥» نصف، و«1,000» ألف) */
function parseQty(v: string): number | null {
  const n = parseDecimal(v);
  return n !== null && n < 1e9 && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-4 ? n : null;
}
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const statusOf = (m: Mat): [string, string] => (Number(m.stock) <= 0 ? ['نفد', 'is-bad'] : Number(m.stock) <= Number(m.min) ? ['قارب على النفاد', 'is-warn'] : ['جيد', 'is-ok']);
const marginOf = (it: { price: number; cost: number }) => ({ amount: it.price - it.cost, pct: it.price ? Math.round(((it.price - it.cost) / it.price) * 100) : 0 });
const pctTone = (p: number) => (p >= 60 ? 'tone-ok' : p >= 35 ? 'tone-warn' : 'tone-bad');

/** حقل كمية مع اختيار الوحدة (غ/كغ، مل/لتر) */
function QtyField({ label, unit, value, mult, onValue, onMult }: { label: string; unit: Unit; value: string; mult: number; onValue: (v: string) => void; onMult: (m: number) => void }) {
  const u = UNITS[unit];
  return (
    <div className="field"><span>{label}</span>
      <div className="row qty-row">
        <input className="input num" inputMode="decimal" dir="ltr" value={value} onChange={(e) => onValue(e.target.value)} aria-label={label} />
        {u.big ? (
          <select className="input" value={mult} onChange={(e) => onMult(Number(e.target.value))} aria-label="الوحدة">
            <option value={u.f}>{u.bigName}</option><option value={1}>{u.name}</option>
          </select>
        ) : <span className="muted">{u.name}</span>}
      </div>
    </div>
  );
}
const readQty = (v: string, mult: number) => { const n = parseQty(v); return n === null ? null : round3(n * mult); };

function MaterialForm({ m, onClose, onDone }: { m: Mat | null; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const [name, setName] = useState(m?.name ?? '');
  const [unit, setUnit] = useState<Unit>(m?.unit ?? 'g');
  const bigMin = !!m && !!UNITS[m.unit].big && Number(m.min) >= UNITS[m.unit].f;
  const [min, setMin] = useState(m ? fmtDec(bigMin ? m.min / UNITS[m.unit].f : m.min).replace(/,/g, '') : '');
  const [mult, setMult] = useState(m ? (bigMin ? UNITS[m.unit].f : 1) : 1000);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = min.trim() ? readQty(min, UNITS[unit].big ? mult : 1) : 0;
    if (!name.trim()) { setErr('اكتب اسم المادة.'); return; }
    if (v === null) { setErr('حد التنبيه يجب أن يكون رقماً (مثلاً 1.5).'); return; }
    setBusy(true);
    const { error } = await sb.rpc('inv_save_material', { p_cafe: business.id, p_id: m?.id ?? null, p_name: name.trim(), p_unit: unit, p_min: v });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone();
  }
  return (
    <Modal title={m ? `تعديل ${m.name}` : 'مادة جديدة'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>الاسم</span><input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={examplesOf(business.kind).mats} autoFocus /></label>
        <div className="field"><span>الوحدة</span>
          <Seg label="الوحدة" value={unit} onChange={(u) => { setUnit(u); setMult(UNITS[u].f); }} options={(Object.keys(UNITS) as Unit[]).map((k) => [k, `${UNITS[k].name}${UNITS[k].bigName ? ` / ${UNITS[k].bigName}` : ''}`])} />
        </div>
        <QtyField label="حد التنبيه" unit={unit} value={min} mult={mult} onValue={setMin} onMult={setMult} />
        <p className="muted small">يظهر تنبيه عندما ينخفض الرصيد إلى هذا الحد. سجّل الرصيد الأول من «شراء» أو من «الجرد».</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

function MoveForm({ mode, mats, start, onClose, onDone }: { mode: 'buy' | 'waste'; mats: Mat[]; start: number; onClose: () => void; onDone: (name: string) => void }) {
  const { business } = useBusiness();
  const acc = !!business.modules?.accounting;
  const [mid, setMid] = useState(start);
  const m = mats.find((x) => x.id === mid)!;
  const [qty, setQty] = useState('');
  const [mult, setMult] = useState(mode === 'buy' && m.unit !== 'pc' ? UNITS[m.unit].f : 1);
  const [total, setTotal] = useState('');
  const [note, setNote] = useState('');
  const [asExp, setAsExp] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref] = useState(() => crypto.randomUUID());   // رقم العملية: إعادة المحاولة بعد انقطاع لا تُسجّلها مرتين
  const q = readQty(qty, UNITS[m.unit].big ? mult : 1);
  const t = parseNumber(total);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!q) { setErr('اكتب الكمية (مثلاً 2.5).'); return; }
    if (mode === 'buy' && t === null) { setErr('اكتب السعر الكلي (0 إذا كانت مجانية).'); return; }
    if (mode === 'waste' && !note.trim()) { setErr('اكتب السبب.'); return; }
    setBusy(true);
    const { error } = mode === 'buy'
      ? await sb.rpc('inv_purchase', { p_ref: ref, p_cafe: business.id, p_material: mid, p_qty: q, p_total: t, p_as_expense: acc && asExp, p_from_drawer: acc && asExp && drawer, p_note: note.trim() })
      : await sb.rpc('inv_waste', { p_ref: ref, p_cafe: business.id, p_material: mid, p_qty: q, p_note: note.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(m.name);
  }
  return (
    <Modal title={mode === 'buy' ? 'شراء' : 'هدر أو تالف'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>المادة</span>
          <select className="input" value={mid} onChange={(e) => { const id = Number(e.target.value); setMid(id); const u = mats.find((x) => x.id === id)!.unit; setMult(mode === 'buy' && u !== 'pc' ? UNITS[u].f : 1); }}>
            {mats.map((x) => <option key={x.id} value={x.id}>{x.name} ({fmtQty(x.stock, x.unit)})</option>)}
          </select></label>
        <QtyField label="الكمية" unit={m.unit} value={qty} mult={mult} onValue={setQty} onMult={setMult} />
        {mode === 'buy' ? <>
          <label className="field"><span>السعر الكلي الذي دفعته</span><input className="input num" inputMode="numeric" dir="ltr" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="2000" /></label>
          {q && t ? <p className="muted small">أي {fmtPrice(Math.round((t / q) * UNITS[m.unit].f))} لكل {UNITS[m.unit].bigName || 'قطعة'}</p> : null}
          <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={examplesOf(business.kind).buy} /></label>
          {acc && <>
            <label className="switch-row"><input type="checkbox" checked={asExp} onChange={(e) => setAsExp(e.target.checked)} /><span><b>تسجيلها مصروفاً «مواد أولية»</b><small className="muted">تظهر في المصاريف والتقارير.</small></span></label>
            {asExp && <label className="switch-row"><input type="checkbox" checked={drawer} onChange={(e) => setDrawer(e.target.checked)} /><span><b>دُفعت من درج النقد</b><small className="muted">تُخصم من حساب الوردية المفتوحة.</small></span></label>}
          </>}
        </> : (
          <div className="field"><span>السبب</span>
            <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختر أو اكتب" aria-label="السبب" />
            <div className="chips">{WASTE_WHY.map((w) => <button key={w} type="button" className={`chip${note === w ? ' is-on' : ''}`} onClick={() => setNote(w)}>{w}</button>)}</div>
          </div>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className={`btn btn-block ${mode === 'buy' ? 'btn-primary' : 'btn-danger'}`} type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : mode === 'buy' ? 'تسجيل الشراء' : 'تسجيل الهدر'}</button>
      </form>
    </Modal>
  );
}

/** سطر مقترح: المادة الموجودة المطابقة (أو 0 = مادة جديدة بالاسم المقترح) والكمية قابلة للتعديل */
interface SugLine { name: string; unit: Unit; qty: string; note?: string; mat: number; on: boolean }

function RecipeForm({ it, mats, onClose, onDone }: { it: InvItem; mats: Mat[]; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  // material_id سالب = مادة جديدة من الاقتراح، تُنشأ عند «حفظ المقادير» فقط
  const [rows, setRows] = useState<Array<{ material_id: number; qty: string; fresh?: { name: string; unit: Unit } }>>(it.recipe.map((l) => ({ material_id: l.material_id, qty: fmtDec(Number(l.qty)).replace(/,/g, '') })));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sug, setSug] = useState<null | { src: 'lib' | 'ai'; title: string; note: string; lines: SugLine[] }>(null);
  const [sugBusy, setSugBusy] = useState(false);
  const [sugErr, setSugErr] = useState('');
  const hasAI = !!business.modules.ai;
  const mat = (id: number) => mats.find((m) => m.id === id);
  const unitOf = (r: { material_id: number; fresh?: { unit: Unit } }) => r.fresh?.unit ?? mat(r.material_id)?.unit ?? 'pc';
  const cost = rows.reduce((a, r) => a + (parseQty(r.qty) || 0) * Number(mat(r.material_id)?.cost || 0), 0);
  const mg = marginOf({ price: it.price, cost });

  const toLines = (list: Suggestion[]): SugLine[] => list.map((x) => ({ name: x.name, unit: x.unit, qty: String(x.qty), note: x.note, mat: matchMaterial(x, mats)?.id ?? 0, on: true }));
  async function askAI() {
    setSugErr(''); setSugBusy(true);
    try {
      const r = await askAssistant(business.id, { id: it.id, name: it.name, category: it.category });
      if (!r.lines.length) setSugErr('لم يجد المساعد مقادير مؤكدة لهذا الصنف. أضفها يدوياً بزر «مادة».');
      else setSug({ src: 'ai', title: 'اقتراح المساعد الذكي', note: r.note || 'راجع الكميات: هي تقدير لحصة واحدة.', lines: toLines(r.lines) });
    } catch (e) { setSugErr((e as Error).message); }
    setSugBusy(false);
  }
  function suggest() {
    const lib = libraryFor(it.name);
    // في الاسم كلمة لا تعرفها المكتبة (مثل «جزر» في «كيك جزر»): المساعد أدق، وإلا فتنبيه بها
    if (lib && lib.extra.length && hasAI) { askAI(); return; }
    if (lib) {
      const warn = lib.extra.length ? ` انتبه: في اسم الصنف «${lib.extra.join(' ')}» ولم تُضَف لها مادة؛ أضفها إن كانت مكوّناً.` : '';
      setSugErr(''); setSug({ src: 'lib', title: lib.title, note: lib.note + warn, lines: toLines(lib.lines) }); return;
    }
    if (hasAI) { askAI(); return; }
    setSugErr('هذا الصنف ليس في مكتبة المقادير القياسية. أضف المقادير يدوياً، أو فعّل «المساعد الذكي» في باقتك ليقترحها.');
  }
  function applySug() {
    if (!sug) return;
    const picked = sug.lines.filter((l) => l.on);
    if (!picked.length) { setSugErr('اختر مادة واحدة على الأقل.'); return; }
    if (picked.some((l) => !(parseQty(l.qty) && parseQty(l.qty)! > 0))) { setSugErr('اكتب كمية صحيحة لكل مادة مختارة.'); return; }
    let next = [...rows];
    let tmp = Math.min(0, ...rows.map((r) => r.material_id)) - 1;
    for (const l of picked) {
      if (l.mat) {
        const i = next.findIndex((r) => r.material_id === l.mat);
        if (i >= 0) next[i] = { ...next[i], qty: l.qty }; else next.push({ material_id: l.mat, qty: l.qty });
      } else {
        const i = next.findIndex((r) => r.fresh && r.fresh.name === l.name);
        if (i >= 0) next[i] = { ...next[i], qty: l.qty }; else next.push({ material_id: tmp--, qty: l.qty, fresh: { name: l.name, unit: l.unit } });
      }
    }
    setRows(next); setSug(null); setSugErr('');
    toast('أُضيفت المقادير المختارة. راجعها ثم اضغط «حفظ المقادير».');
  }

  async function save() {
    const lines = rows.map((r) => ({ ...r, q: parseQty(r.qty) }));
    if (lines.some((l) => !(l.q && l.q > 0))) { setErr('اكتب كمية لكل مادة (أو احذفها).'); return; }
    if (new Set(lines.map((l) => l.material_id)).size !== lines.length) { setErr('توجد مادة مكررة.'); return; }
    setBusy(true); setErr('');
    // المواد الجديدة المقترحة تُنشأ الآن فقط (بعد التأكيد)
    const ids = new Map<number, number>();
    for (const l of lines.filter((x) => x.fresh)) {
      const { data, error } = await sb.rpc('inv_save_material', { p_cafe: business.id, p_id: null, p_name: l.fresh!.name, p_unit: l.fresh!.unit, p_min: 0 });
      if (error) { setBusy(false); setErr(`تعذّر إنشاء المادة «${l.fresh!.name}»: ${errText(error)}`); return; }
      ids.set(l.material_id, Number(data));
    }
    const { error } = await sb.rpc('inv_set_recipe', { p_cafe: business.id, p_item: it.id, p_lines: lines.map((l) => ({ material_id: ids.get(l.material_id) ?? l.material_id, qty: String(round3(l.q!)) })) });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone();
  }
  return (
    <Modal title={`مقادير ${it.name} وكلفته`} onClose={onClose} wide>
      <div className="form">
        {!sug && (
          <div className="sug-start">
            <button className="btn btn-sm" type="button" disabled={sugBusy} onClick={suggest}><Sparkles size={14} /> {sugBusy ? 'المساعد يحضّر الاقتراح…' : 'اقتراح مقادير'}</button>
            <small className="muted">اقتراح فقط: تختار منه وتعدّل، ولا يُحفظ شيء قبل «حفظ المقادير».</small>
          </div>
        )}
        {sugErr && <p className="form-error" role="alert">{sugErr}</p>}
        {sug && (
          <section className="card sug-box" aria-label="المقادير المقترحة">
            <div className="sug-head">
              <b><Sparkles size={15} /> {sug.title}</b>
              <span className={`badge ${sug.src === 'lib' ? 'is-ok' : 'is-gold'}`}>{sug.src === 'lib' ? 'مقادير قياسية' : 'تقدير المساعد'}</span>
            </div>
            <p className="muted small">{sug.note}</p>
            {sug.lines.map((l, i) => {
              const set = (p: Partial<SugLine>) => setSug({ ...sug, lines: sug.lines.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              const sameUnit = mats.filter((m) => m.unit === l.unit);
              return (
                <div key={i} className={`sug-line${l.on ? '' : ' is-off'}`}>
                  <input type="checkbox" checked={l.on} aria-label={`اختيار ${l.name}`} onChange={(e) => set({ on: e.target.checked })} />
                  <select className="input" value={l.mat} aria-label="المادة" onChange={(e) => set({ mat: Number(e.target.value) })}>
                    <option value={0}>مادة جديدة: {l.name}</option>
                    {sameUnit.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <input className="input num qty-in" inputMode="decimal" dir="ltr" value={l.qty} aria-label="الكمية" onChange={(e) => set({ qty: e.target.value })} />
                  <small className="muted nowrap">{UNITS[l.unit].name}</small>
                  {l.note && <small className="muted sug-note">{l.note}</small>}
                </div>
              );
            })}
            <div className="row row-start">
              <button className="btn btn-primary btn-sm" type="button" onClick={applySug}><Check size={14} /> أضف المختار إلى المقادير</button>
              {sug.src === 'lib' && hasAI && <button className="btn btn-sm" type="button" disabled={sugBusy} onClick={askAI}><Sparkles size={14} /> {sugBusy ? 'جارٍ السؤال…' : 'اسأل المساعد بدلاً من ذلك'}</button>}
              <button className="btn btn-sm btn-ghost" type="button" onClick={() => setSug(null)}>إلغاء</button>
            </div>
          </section>
        )}
        {rows.length ? rows.map((r, i) => (
          <div key={r.material_id} className="cat-line">
            <select className="input" value={r.material_id} aria-label="المادة" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { material_id: Number(e.target.value), qty: x.qty } : x)))}>
              {r.fresh && <option value={r.material_id}>{r.fresh.name} (مادة جديدة)</option>}
              {mats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <input className="input num qty-in" inputMode="decimal" dir="ltr" value={r.qty} aria-label="الكمية" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
            <small className="muted nowrap">{UNITS[unitOf(r)].name}</small>
            <button className="icon-btn icon-btn-sm is-danger" type="button" aria-label="احذف المادة" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={15} /></button>
          </div>
        )) : <p className="muted">لم تُحدَّد مقادير بعد. اضغط «اقتراح مقادير»، أو «مادة» وأضف ما يدخل في الصنف وكميته.</p>}
        <div><button className="btn btn-sm" type="button" onClick={() => {
          const free = mats.find((m) => !rows.some((r) => r.material_id === m.id));
          if (!free) { toast(mats.length ? 'كل المواد موجودة في الوصفة.' : 'لا توجد مواد بعد: استعمل «اقتراح مقادير» أو أضف مادة خام أولاً.', true); return; }
          setRows([...rows, { material_id: free.id, qty: '' }]);
        }}><Plus size={14} /> مادة</button></div>
        {rows.some((r) => r.fresh) && <p className="muted small">المواد الجديدة تُضاف إلى المخزون عند الحفظ برصيد صفر. سجّل شراءها لتظهر كلفتها.</p>}
        <div className="card sum-box">
          <div><span>سعر البيع</span><b className="money">{fmtPrice(it.price)}</b></div>
          <div><span>كلفة المواد</span><b className="money">{fmtPrice(Math.round(cost))}</b></div>
          <div><span>الربح</span><b className={`money ${pctTone(mg.pct)}`}>{fmtPrice(Math.round(mg.amount))} ({fmtNum(mg.pct)}٪)</b></div>
          {rows.some((r) => !Number(mat(r.material_id)?.cost)) && <small className="muted">بعض المواد ليس لها كلفة بعد: سجّل شراءها لتظهر الكلفة صحيحة.</small>}
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={save}>{busy ? 'جارٍ الحفظ…' : 'حفظ المقادير'}</button>
      </div>
    </Modal>
  );
}

function CountTab({ mats, onSaved }: { mats: Mat[]; onSaved: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [vals, setVals] = useState<Record<number, string>>({});
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const diff = (m: Mat) => {
    const raw = (vals[m.id] ?? '').trim();
    if (!raw) return null;
    const v = parseQty(raw);
    return v === null ? NaN : round3(v - Number(m.stock));
  };
  async function save() {
    const lines = mats.filter((m) => (vals[m.id] ?? '').trim()).map((m) => ({ m, v: parseQty(vals[m.id]) }));
    if (lines.some((l) => l.v === null)) { setErr('يوجد رقم خاطئ في الجدول.'); return; }
    if (!lines.length) { setErr('اكتب الكمية المعدودة لمادة واحدة على الأقل.'); return; }
    const changed = lines.filter((l) => round3(l.v! - Number(l.m.stock)) !== 0).length;
    if (!await dialogs.confirm(`حفظ الجرد؟ ${changed ? `سيُصحَّح رصيد ${fmtNum(changed)} ${changed === 1 ? 'مادة' : 'مواد'}.` : 'كل المعدود مطابق.'}`, { ok: 'حفظ الجرد', danger: false })) return;
    setErr(''); setBusy(true);
    const { data: r, error } = await sb.rpc('inv_count', { p_cafe: business.id, p_lines: lines.map((l) => ({ material_id: l.m.id, counted: String(l.v) })), p_note: note.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const res = r as { changed: number; value: number };
    toast(res.changed ? `حُفظ الجرد: ${res.value < 0 ? 'نقص' : 'زيادة'} بقيمة ${fmtPrice(Math.abs(res.value))}` : 'حُفظ الجرد: كل شيء مطابق');
    setVals({}); setNote(''); onSaved();
  }
  return (
    <>
      <p className="muted small" style={{ marginBottom: 12 }}>عُدّ الموجود فعلياً واكتبه. المادة التي تتركها فارغة لا تتغير. يُسجَّل الفرق في الحركات ويظهر في التقرير.</p>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>المادة</th><th>المتوقع</th><th>المعدود</th><th>الفرق</th></tr></thead>
        <tbody>{mats.map((m) => {
          const d = diff(m);
          return (
            <tr key={m.id}>
              <td className="cell-title"><b>{m.name}</b></td>
              <td className="num" data-l="المتوقع">{fmtQty(m.stock, m.unit)}</td>
              <td data-l="المعدود"><span className="row qty-row"><input className="input num qty-in" inputMode="decimal" dir="ltr" value={vals[m.id] ?? ''} onChange={(e) => setVals({ ...vals, [m.id]: e.target.value })} aria-label={`المعدود من ${m.name}`} /><small className="muted">{UNITS[m.unit].name}</small></span></td>
              <td className="num" data-l="الفرق">{d === null ? '—' : Number.isNaN(d) ? <span className="tone-bad">رقم خاطئ</span> : d === 0 ? <span className="tone-ok">مطابق</span> : <span className={d > 0 ? 'tone-warn' : 'tone-bad'}>{d > 0 ? '+' : '−'}{fmtQty(Math.abs(d), m.unit)}</span>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <div className="card panel" style={{ marginTop: 14 }}>
        <label className="field"><span>ملاحظة (اختياري)</span><input className="input" maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: جرد آخر الشهر" /></label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary" type="button" disabled={busy} onClick={save}><ClipboardCheck size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ الجرد'}</button>
      </div>
    </>
  );
}

function ReportTab({ items }: { items: InvItem[] }) {
  const { business } = useBusiness();
  const init = rangeDates('week')!;
  const [range, setRange] = useState<RangeKey>('week');
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setR(null);
    sb.rpc('inv_report', { p_cafe: business.id, p_from: from, p_to: to }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(errText(e)); else { setError(''); setR(data as Report); }
    });
    return () => { live = false; };
  }, [business.id, from, to]);
  const bar = <RangeBar range={range} from={from} to={to} onChange={(k, f, t) => { setRange(k); setFrom(f); setTo(t); }} />;
  if (error) return <>{bar}<p className="form-error">{error}</p></>;
  if (!r) return <>{bar}<Spinner label="جارٍ تجهيز التقرير…" /></>;
  const gross = r.sales - r.cogs, gp = r.sales ? Math.round((gross / r.sales) * 100) : 0;
  const withRecipe = items.filter((i) => i.recipe.length).sort((a, b) => marginOf(a).pct - marginOf(b).pct);
  return (
    <>
      {bar}
      <div className="kpis">
        <Kpi label="المبيعات (المدفوعة)" value={fmtPrice(r.sales)} tone="brand" />
        <Kpi label="كلفة المواد للمبيعات" value={fmtPrice(r.cogs)} />
        <Kpi label={`الربح الإجمالي (${fmtNum(gp)}٪)`} value={fmtPrice(gross)} tone={gross >= 0 ? 'ok' : 'bad'} />
        <Kpi label="الهدر" value={fmtPrice(r.waste)} tone={r.waste ? 'bad' : undefined} />
        <Kpi label="المشتريات" value={fmtPrice(r.purchases)} />
        <Kpi label="فروقات الجرد" value={r.count_diff === 0 ? '—' : `${r.count_diff > 0 ? 'زيادة' : 'نقص'} ${fmtPrice(Math.abs(r.count_diff))}`} tone={r.count_diff === 0 ? undefined : r.count_diff > 0 ? 'warn' : 'bad'} />
      </div>
      <p className="muted small" style={{ margin: '-6px 0 14px' }}>كلفة المواد محسوبة من الوصفات بمتوسط سعر الشراء. الأصناف التي ليس لها وصفة لا تظهر كلفتها هنا.</p>
      <div className="grid-2">
        <section className="card chart-card"><h3>أكثر المواد استهلاكاً</h3>
          {r.usage.length ? <Bars items={r.usage.map((u) => ({ label: u.name, value: u.value, text: `${fmtQty(u.qty, u.unit)} · ${fmtPrice(u.value)}` }))} /> : <p className="empty">لا يوجد استهلاك في هذه الفترة.</p>}</section>
        <section className="card chart-card"><h3>الهدر</h3>
          {r.waste_list.length ? <Bars tone="bad" items={r.waste_list.map((u) => ({ label: u.name, value: u.value, text: `${fmtQty(u.qty, u.unit)} · ${fmtPrice(u.value)}` }))} /> : <p className="empty">لا يوجد هدر في هذه الفترة.</p>}</section>
        <section className="card chart-card is-wide"><h3>ربح كل صنف (من الأقل)</h3>
          {withRecipe.length ? <Bars items={withRecipe.map((i) => { const mg = marginOf(i); return { label: i.name, value: Math.max(mg.pct, 0), text: `${fmtNum(mg.pct)}٪ · ${fmtPrice(mg.amount)}` }; })} /> : <p className="empty">أضف وصفات للأصناف لتظهر أرباحها.</p>}</section>
      </div>
    </>
  );
}

type Tab = 'materials' | 'recipes' | 'count' | 'moves' | 'report';
/** mode="recipes": أداة «المقادير والكلفة» المستقلة (المقهى والمطعم). mode="stock": المخزون والجرد */
export default function Inventory({ mode = 'stock' }: { mode?: 'stock' | 'recipes' }) {
  const { business, profile } = useBusiness();
  const rec = mode === 'recipes';
  // في المقهى والمطعم تنتقل المقادير والكلفة إلى أداتها الخاصة، فلا تتكرر هنا
  const split = !rec && ['cafe', 'restaurant'].includes(profile.kind);
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<InvData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>(rec ? 'recipes' : 'materials');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<null | { k: 'mat'; m: Mat | null } | { k: 'buy' | 'waste'; id: number } | { k: 'recipe'; it: InvItem }>(null);
  const boss = can(business, 'inventory');
  const canBuy = business.role !== 'kitchen';

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('inv_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as InvData);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  // أثناء الجرد لا نحدّث الجدول تحت يد المستخدم
  const conn = useCafeChanges(business.id, useCallback(() => { if (tab !== 'count' && !modal) load(); }, [tab, modal, load]));

  const tabs = useMemo(() => (rec
    ? [['recipes', 'المقادير'], ['report', 'الكلفة والربح']] as Array<[Tab, string, boolean?]>
    : ([['materials', 'المواد'], ['recipes', 'الوصفات', true], ['count', 'الجرد', true], ['moves', 'الحركات'], ['report', 'الكلفة والربح', true]] as Array<[Tab, string, boolean?]>)
      .filter(([k]) => !split || (k !== 'recipes' && k !== 'report')))
    .filter(([, , b]) => !b || boss), [boss, rec, split]);

  async function delMat(m: Mat) {
    if (!await dialogs.confirm(`حذف «${m.name}»؟ ستُحذف من كل الوصفات، وتبقى حركاتها القديمة في السجل.`, { ok: 'حذف' })) return;
    const { error: e } = await sb.rpc('inv_delete_material', { p_cafe: business.id, p_id: m.id });
    if (e) toast(errText(e), true); else { toast('حُذفت المادة'); load(); }
  }
  const openMove = (k: 'buy' | 'waste', id?: number) => {
    if (!data?.materials.length) { toast('أضف مادة أولاً.', true); return; }
    setModal({ k, id: id ?? data.materials[0].id });
  };

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const low = data.materials.filter((m) => Number(m.stock) <= Number(m.min));
  const mats = data.materials.filter((m) => !q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const cats = [...new Set(data.items.map((i) => i.category))];
  const noRecipe = data.items.filter((i) => !i.recipe.length).length;

  return (
    <div>
      {rec ? (
        <PageHead title="المقادير والكلفة" sub={<>مقادير كل صنف من المواد، وكلفته وربحه. عند بيع الصنف تُخصم مقاديره من المخزون تلقائياً. <ConnDot conn={conn} /></>}>
          {boss && <button className="btn" type="button" onClick={() => setModal({ k: 'mat', m: null })}><Plus size={16} /> مادة خام</button>}
        </PageHead>
      ) : (
      <PageHead title="المخزون والجرد" sub={<>المواد ورصيدها، وتُخصم تلقائياً مع كل بيع حسب {split ? 'المقادير' : 'الوصفة'}. <ConnDot conn={conn} /></>}>
        {boss && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'mat', m: null })}><Plus size={16} /> مادة</button>}
        {canBuy && <button className="btn" type="button" onClick={() => openMove('buy')}><ShoppingCart size={16} /> شراء</button>}
        <button className="btn" type="button" onClick={() => openMove('waste')}><Trash2 size={16} /> هدر</button>
      </PageHead>
      )}
      {rec && data.items.length > 0 && (() => {
        const withR = data.items.filter((i) => i.recipe.length);
        const avg = withR.length ? Math.round(withR.reduce((a, i) => a + marginOf(i).pct, 0) / withR.length) : 0;
        const worst = withR.slice().sort((a, b) => marginOf(a).pct - marginOf(b).pct)[0];
        return (
          <div className="kpis">
            <Kpi label="أصناف لها مقادير" value={`${fmtNum(withR.length)} / ${fmtNum(data.items.length)}`} tone={withR.length === data.items.length ? 'ok' : 'warn'} />
            <Kpi label="متوسط نسبة الربح" value={withR.length ? `${fmtNum(avg)}٪` : '—'} tone={avg >= 60 ? 'ok' : avg >= 35 ? 'warn' : withR.length ? 'bad' : undefined} />
            <Kpi label="أقل صنف ربحاً" value={worst ? `${worst.name} (${fmtNum(marginOf(worst).pct)}٪)` : '—'} />
          </div>
        );
      })()}
      {rec && !data.materials.length && <p className="banner is-warn">أضف أولاً المواد الخام (بن، حليب، سكر، لحم…) بزر «مادة خام»، ثم حدّد مقادير كل صنف. تُسجَّل كلفتها عند شرائها من «المخزون والجرد».</p>}
      {low.length > 0 && <p className="banner is-warn">{fmtNum(low.length)} {low.length === 1 ? 'مادة' : 'مواد'} نفدت أو قاربت على النفاد: {low.slice(0, 6).map((m) => m.name).join('، ')}{low.length > 6 ? '…' : ''}</p>}
      <div className="filters"><Seg label="القسم" value={tab} onChange={setTab} options={tabs.map(([k, l]) => [k, l])} /></div>

      {tab === 'materials' && (!data.materials.length ? (
        <StateBox title="لا توجد مواد بعد">
          <p>{boss ? `أضف المواد التي تستخدمها، ثم سجّل الشراء وأضف وصفة لكل صنف من ${profile.catalog}، فيُخصم المخزون تلقائياً مع كل بيع.` : 'لم يُضف صاحب العمل مواد بعد.'}</p>
          {boss && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'mat', m: null })}><Plus size={16} /> أول مادة</button>}
        </StateBox>
      ) : (
        <>
          <div className="filters"><label className="search"><Search size={16} aria-hidden /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مادة…" aria-label="ابحث عن مادة" /></label></div>
          {!mats.length ? <p className="empty">لا توجد مادة بهذا الاسم.</p> : (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>المادة</th><th>الرصيد</th><th>حد التنبيه</th><th>الحالة</th>{boss && <th>الكلفة</th>}<th /></tr></thead>
              <tbody>{mats.map((m) => {
                const [sl, sc] = statusOf(m);
                return (
                  <tr key={m.id}>
                    <td className="cell-title"><b>{m.name}</b>{m.used_in > 0 && <><br /><small className="muted">في {fmtNum(m.used_in)} {m.used_in === 1 ? 'صنف' : 'أصناف'}</small></>}</td>
                    <td className="num" data-l="الرصيد"><b>{fmtQty(m.stock, m.unit)}</b></td>
                    <td className="num muted" data-l="حد التنبيه">{fmtQty(m.min, m.unit)}</td>
                    <td data-l="الحالة"><span className={`badge ${sc}`}>{sl}</span></td>
                    {boss && <td className="money" data-l="الكلفة">{Number(m.cost) ? unitCost(m) : <span className="muted">—</span>}</td>}
                    <td className="actions"><span className="row row-start acts">
                      {canBuy && <button className="icon-btn icon-btn-sm" type="button" aria-label={`شراء ${m.name}`} title="شراء" onClick={() => openMove('buy', m.id)}><ShoppingCart size={15} /></button>}
                      <button className="icon-btn icon-btn-sm" type="button" aria-label={`هدر ${m.name}`} title="هدر" onClick={() => openMove('waste', m.id)}><Trash2 size={15} /></button>
                      {boss && <>
                        <button className="icon-btn icon-btn-sm" type="button" aria-label={`تعديل ${m.name}`} title="تعديل" onClick={() => setModal({ k: 'mat', m })}><Pencil size={15} /></button>
                        <button className="icon-btn icon-btn-sm is-danger" type="button" aria-label={`حذف ${m.name}`} title="حذف" onClick={() => delMat(m)}><X size={15} /></button>
                      </>}
                    </span></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </>
      ))}

      {tab === 'recipes' && (!data.items.length ? (
        <StateBox title={`لا توجد أصناف في ${profile.catalog}`}><p>أضف أصنافاً من «إدارة {profile.catalog}» أولاً.</p></StateBox>
      ) : (
        <>
          <p className="muted small" style={{ marginBottom: 12 }}>{rec ? 'المقادير' : 'الوصفة'} هي ما يدخل في الصنف الواحد. عند بيع الصنف تُخصم هذه الكميات من المخزون تلقائياً.{noRecipe ? <b> {fmtNum(noRecipe)} {noRecipe === 1 ? 'صنف' : 'أصناف'} {rec ? 'بلا مقادير' : 'بلا وصفة'}.</b> : null}</p>
          {cats.map((c) => (
            <section key={c} className="section">
              <h3>{c}</h3>
              <div className="card-grid">
                {data.items.filter((i) => i.category === c).map((it) => {
                  const mg = marginOf(it);
                  const text = it.recipe.map((l) => { const m = data.materials.find((x) => x.id === l.material_id); return m ? `${m.name} ${fmtQty(l.qty, m.unit)}` : ''; }).filter(Boolean).join(' · ');
                  return (
                    <article key={it.id} className="card staff-card">
                      <header><b>{it.name}</b><span className="money muted">{fmtPrice(it.price)}</span></header>
                      {it.recipe.length ? <>
                        <p className="muted small">{text}</p>
                        <p className="small">الكلفة <b className="money">{fmtPrice(it.cost)}</b> · الربح <b className={`money ${pctTone(mg.pct)}`}>{fmtPrice(mg.amount)} ({fmtNum(mg.pct)}٪)</b></p>
                      </> : <p className="small"><span className="badge is-warn">{rec ? 'بلا مقادير' : 'بلا وصفة'}</span> <span className="muted">لا يُخصم شيء عند بيعه</span></p>}
                      <div className="row row-start"><button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'recipe', it })}><Pencil size={14} /> {it.recipe.length ? (rec ? 'تعديل المقادير' : 'تعديل الوصفة') : (rec ? 'أضف المقادير' : 'أضف وصفة')}</button></div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      ))}

      {tab === 'count' && (data.materials.length ? <CountTab mats={data.materials} onSaved={() => { setTab('moves'); load(); }} /> : <StateBox title="لا توجد مواد بعد" />)}

      {tab === 'moves' && (!data.moves.length ? (
        <StateBox title="لا توجد حركات بعد"><p>تظهر هنا عمليات الشراء والبيع والهدر والجرد.</p></StateBox>
      ) : (
        <>
          <p className="muted small" style={{ marginBottom: 10 }}>آخر {fmtNum(data.moves.length)} حركة.</p>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>الوقت</th><th>المادة</th><th>الحركة</th><th>الكمية</th><th>الرصيد بعدها</th>{boss && <th>القيمة</th>}<th>الموظف</th><th>ملاحظة</th></tr></thead>
            <tbody>{data.moves.map((mv, i) => {
              const [kl, kc] = KIND[mv.kind] ?? [mv.kind, ''];
              const qn = Number(mv.qty);
              return (
                <tr key={i}>
                  <td className="nowrap" data-l="الوقت">{fmtWhen(mv.at)}</td>
                  <td className="cell-title"><b>{mv.name}</b></td>
                  <td data-l="الحركة"><span className={`badge ${kc}`}>{kl}</span></td>
                  <td className={`num ${qn >= 0 ? 'tone-ok' : 'tone-bad'}`} data-l="الكمية">{qn >= 0 ? '+' : '−'}{fmtQty(Math.abs(qn), mv.unit)}</td>
                  <td className="num" data-l="الرصيد بعدها">{fmtQty(mv.stock_after, mv.unit)}</td>
                  {boss && <td className="money" data-l="القيمة">{Number(mv.value) ? fmtPrice(Math.round(mv.value)) : '—'}</td>}
                  <td data-l="الموظف">{mv.by || (mv.kind === 'sale' ? 'طلب زبون' : '')}</td>
                  <td className="wrap" data-l="ملاحظة">{mv.order_no ? `${profile.sale} #${fmtNum(mv.order_no)}` : ''}{mv.note && mv.order_no ? ' · ' : ''}{mv.kind === 'cancel' ? '' : mv.note}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </>
      ))}

      {tab === 'report' && <ReportTab items={data.items} />}

      {modal?.k === 'mat' && <MaterialForm m={modal.m} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('حُفظت المادة'); load(); }} />}
      {(modal?.k === 'buy' || modal?.k === 'waste') && <MoveForm mode={modal.k} mats={data.materials} start={modal.id} onClose={() => setModal(null)} onDone={(n) => { setModal(null); toast(modal.k === 'buy' ? `سُجّل شراء ${n}` : 'سُجّل الهدر'); load(); }} />}
      {modal?.k === 'recipe' && <RecipeForm it={modal.it} mats={data.materials} onClose={() => setModal(null)} onDone={() => { setModal(null); toast(`حُفظت وصفة ${modal.it.name}`); load(); }} />}
    </div>
  );
}
