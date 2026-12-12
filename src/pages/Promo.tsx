// =========================================================
// «العروض والفعاليات»:
// - إعلان: نص يظهر على الشريط المائل في منيو الزبائن.
// - عرض بخصم: نسبة أو مبلغ، على الكل أو قسم (مع استثناء أصناف) أو أصناف مختارة، بفترة اختيارية.
//   السعر بعد الخصم يُحسب في الخادم (pv_0019) ويظهر للزبون وفي نقطة البيع.
// - الفعاليات: تظهر على الشريط حتى يوم موعدها.
// - مظهر الشريط: السرعة واللون والإضاءة والتوهّج، مع معاينة مطابقة للمنيو.
// =========================================================
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BadgePercent, CalendarDays, Megaphone, Pause, Pencil, Play, Plus, RotateCcw, Save, Search, Trash2 } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { fmtDT, today } from '../lib/dates';
import { useCafeChanges } from '../lib/live';
import { TAPE_DEFAULT, TAPE_PRESETS, brandTape, tapeClean, tapeColors, tapeDur, type TapeStyle } from '../lib/tape';
import { examplesOf, identityOf, the } from '../business/identity';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { ConnDot, PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Scope = 'all' | 'category' | 'items';
interface Offer {
  id: number; kind: 'ad' | 'discount'; title: string; description: string | null;
  discount_type: 'percent' | 'fixed'; discount_value: number; scope: Scope; category_id: number | null;
  item_ids: number[]; except_ids: number[]; show_ad: boolean; starts_at: string | null; ends_at: string | null; active: boolean;
}
interface Ev { id: number; title: string; description: string | null; day: string | null; active: boolean }
interface PItem { id: number; name: string; price: number; category_id: number }
interface PromoData { offers: Offer[]; events: Ev[]; items: PItem[]; categories: Array<{ id: number; name: string }>; style: Partial<TapeStyle> | null }

/** قيمة حقل datetime-local (بتوقيت الجهاز) ↔ ISO */
const toLocalInput = (ts: string | null | undefined) => { if (!ts) return ''; const d = new Date(ts); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const iso = (v: string) => (v ? new Date(v).toISOString() : null);
const valueText = (o: Pick<Offer, 'discount_type' | 'discount_value'>) => (o.discount_type === 'percent' ? `${fmtNum(o.discount_value)}%` : fmtPrice(o.discount_value));
const fmtEvDay = (d: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

function liveBadge(o: Offer): [string, string] {
  const now = Date.now();
  if (!o.active) return ['متوقف', 'is-bad'];
  if (o.starts_at && new Date(o.starts_at).getTime() > now) return [`يبدأ ${fmtDT(o.starts_at)}`, 'is-warn'];
  if (o.ends_at && new Date(o.ends_at).getTime() <= now) return ['منتهٍ', 'is-bad'];
  return ['فعّال الآن', 'is-ok'];
}

// ---------- الإعلان ----------
function AdForm({ o, onClose, onDone }: { o: Offer; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const [title, setTitle] = useState(o.title);
  const [start, setStart] = useState(toLocalInput(o.starts_at));
  const [end, setEnd] = useState(toLocalInput(o.ends_at));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setErr('اكتب نص الإعلان.'); return; }
    if (start && end && end <= start) { setErr('تاريخ النهاية يجب أن يكون بعد البداية.'); return; }
    setBusy(true);
    const { error } = await sb.rpc('offer_save', { p_cafe: business.id, p_id: o.id, p_offer: { ...o, title: title.trim(), starts_at: iso(start), ends_at: iso(end) } });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone();
  }
  return (
    <Modal title="تعديل الإعلان" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>نص الإعلان</span><input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="form-2">
          <label className="field"><span>يبدأ (اختياري)</span><input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field"><span>ينتهي (اختياري)</span><input className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

// ---------- العرض بخصم ----------
function DiscountForm({ o, data, catalog, onClose, onDone }: { o: Offer | null; data: PromoData; catalog: string; onClose: () => void; onDone: (ad: boolean) => void }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const ex = examplesOf(business.kind);
  const { categories: cats, items } = data;
  const [scope, setScope] = useState<Scope>(o?.scope || 'all');
  const [cat, setCat] = useState<number>(o?.category_id ?? cats[0]?.id ?? 0);
  const inScope = useCallback((sc: Scope, c: number) => items.filter((i) => sc === 'all' || (sc === 'category' && i.category_id === c)).map((i) => i.id), [items]);
  // في «أصناف»: المختارة؛ في «قسم» و«الكل»: المشمولة (والباقي مستثنى)
  const [sel, setSel] = useState<Set<number>>(() => new Set(o?.scope === 'items' ? o.item_ids : inScope(o?.scope || 'all', o?.category_id ?? cats[0]?.id ?? 0).filter((id) => !(o?.except_ids || []).includes(id))));
  const [showAd, setShowAd] = useState(o ? o.show_ad !== false : true);
  const [title, setTitle] = useState(o?.title ?? '');
  const [desc, setDesc] = useState(o?.description ?? '');
  const [type, setType] = useState<'percent' | 'fixed'>(o?.discount_type === 'fixed' ? 'fixed' : 'percent');
  const [val, setVal] = useState(o ? String(o.discount_value) : '');
  const [start, setStart] = useState(toLocalInput(o?.starts_at));
  const [end, setEnd] = useState(toLocalInput(o?.ends_at));
  const [active, setActive] = useState(o ? o.active !== false : true);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = (sc: Scope, c: number) => setSel(new Set(sc === 'items' ? [] : inScope(sc, c)));
  const groups = cats.filter((c) => scope !== 'category' || c.id === cat).map((c) => ({ c, list: items.filter((i) => i.category_id === c.id) })).filter((g) => g.list.length);
  const visible = groups.flatMap((g) => g.list.filter((i) => !q.trim() || i.name.includes(q.trim()))).map((i) => i.id);
  const toggle = (ids: number[], on: boolean) => setSel((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    const v = parseNumber(val);
    if (v === null || v <= 0) { setErr('اكتب قيمة الخصم (رقم أكبر من صفر).'); return; }
    if (type === 'percent' && v > 100) { setErr('النسبة لا تتجاوز 100%.'); return; }
    if (start && end && end <= start) { setErr('تاريخ النهاية يجب أن يكون بعد البداية.'); return; }
    if (!sel.size) { setErr(`اختر ${idn.oneItem} على الأقل.`); return; }
    const ids = [...sel];
    let t = title.trim();
    if (!t) {
      if (showAd) { setErr('اكتب عنوان العرض (هو ما يظهر على الشريط).'); return; }
      const where = scope === 'items' ? (ids.length === 1 ? items.find((i) => i.id === ids[0])?.name : `${fmtNum(ids.length)} ${idn.items}`)
        : scope === 'category' ? cats.find((c) => c.id === cat)?.name : `كل ${catalog}`;
      t = `خصم ${valueText({ discount_type: type, discount_value: v })} على ${where}`.slice(0, 200);
    }
    const row = {
      kind: 'discount', title: t, description: desc.trim(), discount_type: type, discount_value: v, scope,
      category_id: scope === 'category' ? cat : null, item_ids: scope === 'items' ? ids : [],
      except_ids: scope === 'items' ? [] : inScope(scope, cat).filter((id) => !sel.has(id)),
      show_ad: showAd, starts_at: iso(start), ends_at: iso(end), active,
    };
    setBusy(true);
    const { error } = await sb.rpc('offer_save', { p_cafe: business.id, p_id: o?.id ?? null, p_offer: row });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(showAd);
  }

  const total = scope === 'items' ? null : inScope(scope, cat).length;
  return (
    <Modal title={o ? 'تعديل العرض' : 'عرض بخصم جديد'} onClose={onClose} wide>
      <form className="form" onSubmit={submit} noValidate>
        <label className="switch-row"><input type="checkbox" checked={showAd} onChange={(e) => setShowAd(e.target.checked)} />
          <span><b>اعرضه على شريط العروض</b><small className="muted">{showAd ? 'يظهر العنوان على الشريط، والخصم على الأسعار.' : 'يظهر الخصم على الأسعار فقط، دون إعلان على الشريط.'}</small></span></label>
        <label className="field"><span>عنوان العرض {showAd ? '' : '(اختياري)'}</span><input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ex.offer} /></label>
        <label className="field"><span>وصف (اختياري)</span><input className="input" maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <div className="form-2">
          <label className="field"><span>نوع الخصم</span><select className="input" value={type} onChange={(e) => setType(e.target.value === 'fixed' ? 'fixed' : 'percent')}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت (ل.س)</option></select></label>
          <label className="field"><span>القيمة</span><input className="input num" inputMode="numeric" dir="ltr" value={val} onChange={(e) => setVal(e.target.value)} /></label>
        </div>
        <div className="field"><span>يُطبَّق على</span>
          <Seg label="يُطبَّق على" value={scope} onChange={(s) => { setScope(s); reset(s, cat); }} options={[['all', `كل ${catalog}`], ['category', idn.section], ['items', `${idn.items} أختارها`]]} />
        </div>
        {scope === 'category' && (
          <label className="field"><span>{the(idn.section)}</span><select className="input" value={cat} onChange={(e) => { const c = Number(e.target.value); setCat(c); reset(scope, c); }}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        )}
        <div className="field">
          <span className="row pick-title"><span>{scope === 'items' ? `${the(idn.items)} المختارة` : `${the(idn.items)} المشمولة بالخصم`}</span><span className="muted small">{total !== null ? `${fmtNum(sel.size)} من ${fmtNum(total)}` : `${fmtNum(sel.size)} مختار`}</span></span>
          <span className="row pick-tools">
            <label className="search"><Search size={16} aria-hidden /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ابحث عن ${idn.item}…`} aria-label={`ابحث عن ${idn.item}`} /></label>
            <button className="btn btn-sm" type="button" onClick={() => toggle(visible, true)}>تحديد الكل</button>
            <button className="btn btn-sm" type="button" onClick={() => toggle(visible, false)}>إلغاء الكل</button>
          </span>
          <div className="items-pick">
            {groups.map(({ c, list }) => {
              const shown = list.filter((i) => !q.trim() || i.name.includes(q.trim()));
              if (!shown.length) return null;
              const on = list.filter((i) => sel.has(i.id)).length;
              return (
                <div key={c.id} className="pick-group">
                  <label className="check pick-head"><input type="checkbox" checked={on === list.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < list.length; }} onChange={(e) => toggle(list.map((i) => i.id), e.target.checked)} />
                    <b>{c.name}</b> <span className="muted num">({fmtNum(on)}/{fmtNum(list.length)})</span></label>
                  {shown.map((i) => (
                    <label key={i.id} className="check"><input type="checkbox" checked={sel.has(i.id)} onChange={(e) => toggle([i.id], e.target.checked)} /> {i.name} <span className="muted num small">{fmtNum(i.price)}</span></label>
                  ))}
                </div>
              );
            })}
            {!visible.length && <p className="muted">لا يوجد {idn.item} بهذا الاسم.</p>}
          </div>
          <small className="muted">{scope === 'items' ? `علّم ${idn.items} التي عليها الخصم، أو علّم عنوان ${the(idn.section)} لتحديد كل ما ${idn.sectionFem ? 'فيها' : 'فيه'}.` : `كل ${idn.items} معلّمة. أزل العلامة عن أي ${idn.item} تريد استثناءه من الخصم.`}</small>
        </div>
        <div className="form-2">
          <label className="field"><span>يبدأ (اختياري)</span><input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field"><span>ينتهي (اختياري)</span><input className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> العرض مفعّل</label>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
      </form>
    </Modal>
  );
}

// ---------- الفعالية ----------
function EventFields({ v, set }: { v: { title: string; desc: string; day: string }; set: (v: { title: string; desc: string; day: string }) => void }) {
  const ex = examplesOf(useBusiness().business.kind);
  return (
    <>
      <label className="field"><span>اسم الفعالية</span><input className="input" maxLength={80} value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} placeholder={ex.event} /></label>
      <div className="form-2">
        <label className="field"><span>الوصف أو التوقيت</span><input className="input" maxLength={300} value={v.desc} onChange={(e) => set({ ...v, desc: e.target.value })} placeholder={ex.time} /></label>
        <label className="field"><span>تاريخ الفعالية (اختياري)</span><input className="input" type="date" value={v.day} onChange={(e) => set({ ...v, day: e.target.value })} /></label>
      </div>
    </>
  );
}
function EventForm({ ev, onClose, onDone }: { ev: Ev | null; onClose?: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const empty = { title: '', desc: '', day: '' };
  const [v, setV] = useState(ev ? { title: ev.title, desc: ev.description || '', day: ev.day || '' } : empty);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (!v.title.trim()) { setErr('اكتب اسم الفعالية.'); return; }
    setBusy(true);
    const { error } = await sb.rpc('event_save', { p_cafe: business.id, p_id: ev?.id ?? null, p_title: v.title, p_description: v.desc, p_day: v.day || null });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    if (!ev) setV(empty);
    onDone();
  }
  const form = (
    <form className={ev ? 'form' : 'card panel form'} onSubmit={submit} noValidate>
      <EventFields v={v} set={setV} />
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className={`btn btn-primary${ev ? ' btn-block' : ''}`} type="submit" disabled={busy}>{ev ? 'حفظ' : <><Plus size={16} /> إضافة الفعالية</>}</button>
    </form>
  );
  return ev && onClose ? <Modal title="تعديل الفعالية" onClose={onClose}>{form}</Modal> : form;
}

// ---------- مظهر الشريط ----------
function TapePanel({ style, words, onSaved }: { style: Partial<TapeStyle> | null; words: string[]; onSaved: () => void }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const pg = idn.page?.name ?? 'المنيو';
  const toast = useToast();
  const [st, setSt] = useState<TapeStyle>(() => tapeClean(style));
  const [busy, setBusy] = useState(false);
  const [dur, setDur] = useState('20s');
  const trackRef = useRef<HTMLDivElement>(null);
  const base = brandTape(business.brand_color);
  const c = tapeColors(st, base);
  const list = words.length ? words.slice(0, 6) : [business.name, 'عرض اليوم', 'فعالية الخميس'];
  const text = list.join('|');
  useLayoutEffect(() => { const t = trackRef.current; if (t) setDur(tapeDur(t.scrollWidth, st.tape_speed)); }, [st.tape_speed, text]);
  const set = (k: keyof TapeStyle, v: number | string | null) => setSt((s) => tapeClean({ ...s, [k]: v }));
  async function save() {
    setBusy(true);
    const { error } = await sb.rpc('tape_style_save', { p_cafe: business.id, p_style: st });
    setBusy(false);
    if (error) toast(errText(error), true); else { toast(`حُفظ وظهر على ${pg}`); onSaved(); }
  }
  const range = (k: 'tape_speed' | 'tape_bright' | 'tape_glow', l: string, min: number, max: number, shown: string) => (
    <label className="field"><span>{l} <b className="num">{shown}</b></span>
      <input type="range" min={min} max={max} step={1} value={st[k]} onChange={(e) => set(k, Number(e.target.value))} /></label>
  );
  return (
    <section className="card panel tape-panel">
      <h3>مظهر الشريط في {pg}</h3>
      <p className="muted small">العروض والفعاليات تظهر داخل هذا الشريط. غيّر شكله ثم اضغط «حفظ ونشر».</p>
      <div className="tp-prev" aria-hidden>
        <div className="tp-tape" style={{ background: c.bg, boxShadow: c.shadow, ['--tape-text' as string]: c.text, ['--tape-star' as string]: c.star }}>
          <div className="tp-track" ref={trackRef} style={{ ['--dur' as string]: dur }}>{[...list, ...list, ...list, ...list].map((t, i) => <span key={i}>{t}</span>)}</div>
        </div>
      </div>
      <div className="tp-grid">
        {range('tape_speed', 'السرعة', 1, 10, `${st.tape_speed} / 10`)}
        {range('tape_bright', 'الإضاءة', -30, 30, `${st.tape_bright > 0 ? '+' : ''}${st.tape_bright}`)}
        {range('tape_glow', 'التوهّج', 0, 100, `${st.tape_glow}%`)}
      </div>
      <div className="tp-colors" role="group" aria-label="لون الشريط">
        <button type="button" className={`tp-sw${!st.tape_color ? ' is-on' : ''}`} style={{ background: base }} title="لون الهوية" aria-label="لون الهوية" aria-pressed={!st.tape_color} onClick={() => set('tape_color', null)} />
        {TAPE_PRESETS.map(([n, hex]) => <button key={hex} type="button" className={`tp-sw${st.tape_color === hex ? ' is-on' : ''}`} style={{ background: hex }} title={n} aria-label={n} aria-pressed={st.tape_color === hex} onClick={() => set('tape_color', hex)} />)}
        <label className="tp-custom">لون خاص <input type="color" value={st.tape_color || base} onChange={(e) => set('tape_color', e.target.value)} /></label>
      </div>
      <p className="muted small">اللون الافتراضي هو لون هوية {business.name}. عند تغيير الثيمة يعود الشريط تلقائياً إلى لون الثيمة الجديدة.</p>
      <div className="row row-start">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ ونشر'}</button>
        <button type="button" className="btn" onClick={() => { setSt({ ...TAPE_DEFAULT }); toast('عاد الافتراضي في المعاينة. اضغط «حفظ ونشر».'); }}><RotateCcw size={16} /> الافتراضي</button>
      </div>
    </section>
  );
}

// ---------- الصفحة ----------
export default function Promo() {
  const { business, profile } = useBusiness();
  const ex = examplesOf(profile.kind);
  const idn = identityOf(business.kind);
  const pg = idn.page?.name ?? 'المنيو';
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<PromoData | null>(null);
  const [error, setError] = useState('');
  const [ad, setAd] = useState('');
  const [adErr, setAdErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<null | { k: 'ad'; o: Offer } | { k: 'disc'; o: Offer | null } | { k: 'ev'; ev: Ev }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('promo_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setData(d as PromoData);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  const conn = useCafeChanges(business.id, useCallback(() => { if (!modal) load(); }, [modal, load]));

  const words = useMemo(() => (data ? data.offers.filter((o) => o.active && o.show_ad && o.title).map((o) => o.title).concat(data.events.filter((e) => e.active).map((e) => e.title)) : []), [data]);
  const itemName = (id: number) => data?.items.find((x) => x.id === id)?.name;
  const names = (ids: number[]) => ids.map(itemName).filter(Boolean).join('، ');
  const target = (o: Offer) => (o.scope === 'items' ? `${the(idn.items)}: ${names(o.item_ids)}` : o.scope === 'category' ? `${the(idn.section)}: ${data?.categories.find((c) => c.id === o.category_id)?.name ?? '—'}` : `كل ${profile.catalog}`)
    + (o.except_ids.length ? ` · عدا: ${names(o.except_ids)}` : '');

  async function postAd(e: FormEvent) {
    e.preventDefault(); setAdErr('');
    if (!ad.trim()) { setAdErr('اكتب نص الإعلان.'); return; }
    setBusy(true);
    const { error: er } = await sb.rpc('offer_save', { p_cafe: business.id, p_id: null, p_offer: { kind: 'ad', title: ad.trim() } });
    setBusy(false);
    if (er) { setAdErr(errText(er)); return; }
    setAd(''); toast(`ظهر الإعلان على ${pg}`); load();
  }
  async function offerSet(o: Offer, action: 'on' | 'off' | 'remove') {
    if (action === 'remove' && !await dialogs.confirm(`حذف العرض «${o.title}»؟`, { ok: 'حذف' })) return;
    const { error: er } = await sb.rpc('offer_set', { p_cafe: business.id, p_id: o.id, p_action: action });
    if (er) { toast(errText(er), true); return; }
    toast(action === 'remove' ? 'حُذف العرض' : action === 'on' ? 'فُعّل العرض' : 'أُوقف العرض'); load();
  }
  async function eventSet(ev: Ev, action: 'on' | 'off' | 'remove') {
    if (action === 'remove' && !await dialogs.confirm(`حذف الفعالية «${ev.title}»؟`, { ok: 'حذف' })) return;
    const { error: er } = await sb.rpc('event_set', { p_cafe: business.id, p_id: ev.id, p_action: action });
    if (er) { toast(errText(er), true); return; }
    load();
  }
  const newDiscount = () => { if (!data?.items.length) { toast(`أضف ${idn.items} إلى ${profile.catalog} أولاً.`, true); return; } setModal({ k: 'disc', o: null }); };

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const day = today();

  return (
    <div>
      <PageHead title="العروض والفعاليات" sub={<>ما تنشره هنا يظهر فوراً على الشريط المائل في صفحة الزبائن، والخصم يظهر على الأسعار. <ConnDot conn={conn} /></>}>
        <button className="btn btn-primary" type="button" onClick={newDiscount}><BadgePercent size={16} /> عرض بخصم</button>
      </PageHead>

      <TapePanel style={data.style} words={words} onSaved={load} />

      <form className="card panel form ad-form" onSubmit={postAd} noValidate>
        <label className="field"><span>إعلان جديد على الشريط</span><input className="input" maxLength={200} value={ad} onChange={(e) => setAd(e.target.value)} placeholder={ex.ad} /></label>
        {adErr && <p className="form-error" role="alert">{adErr}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}><Megaphone size={16} /> نشر الإعلان</button>
      </form>

      <section className="section">
        <h3>العروض</h3>
        {!data.offers.length ? <StateBox title="لا توجد عروض بعد"><p>انشر إعلاناً على الشريط، أو أضف «عرض بخصم».</p></StateBox> : (
          <div className="card-grid">{data.offers.map((o) => {
            const [bl, bc] = liveBadge(o);
            return (
              <article key={o.id} className="card staff-card offer-card">
                <header><b>{o.kind === 'ad' ? <><Megaphone size={15} /> إعلان</> : <><BadgePercent size={15} /> خصم {valueText(o)}</>}</b>
                  <span className="row row-start">{o.kind === 'discount' && !o.show_ad && <span className="badge is-gold" title="يظهر على الأسعار فقط">بلا إعلان</span>}<span className={`badge ${bc}`}>{bl}</span></span></header>
                <p className="offer-text">{o.title || '—'}</p>
                {o.description && <p className="muted small">{o.description}</p>}
                {o.kind === 'discount' && <p className="muted small">{target(o)}</p>}
                {(o.starts_at || o.ends_at) && <p className="muted small num">{o.starts_at ? `من ${fmtDT(o.starts_at)} ` : ''}{o.ends_at ? `حتى ${fmtDT(o.ends_at)}` : ''}</p>}
                <div className="row row-start">
                  <button className="btn btn-sm" type="button" onClick={() => offerSet(o, o.active ? 'off' : 'on')}>{o.active ? <><Pause size={14} /> إيقاف</> : <><Play size={14} /> تفعيل</>}</button>
                  <button className="btn btn-sm" type="button" onClick={() => setModal(o.kind === 'ad' ? { k: 'ad', o } : { k: 'disc', o })}><Pencil size={14} /> تعديل</button>
                  <button className="btn btn-sm btn-danger" type="button" onClick={() => offerSet(o, 'remove')}><Trash2 size={14} /> حذف</button>
                </div>
              </article>
            );
          })}</div>
        )}
      </section>

      <section className="section">
        <h3><CalendarDays size={18} /> الفعاليات والأمسيات</h3>
        <EventForm ev={null} onDone={() => { toast('أُضيفت الفعالية'); load(); }} />
        {!data.events.length ? <StateBox title="لا توجد فعاليات"><p>تظهر الفعالية على الشريط حتى يوم موعدها، ثم تختفي وحدها.</p></StateBox> : (
          <div className="card-grid">{data.events.map((ev) => {
            const past = !!ev.day && ev.day < day;
            return (
              <article key={ev.id} className="card staff-card offer-card">
                <header><b>{ev.title}</b><span className={`badge ${!ev.active ? 'is-bad' : past ? '' : 'is-ok'}`}>{!ev.active ? 'متوقفة' : past ? 'انتهت' : 'ظاهرة'}</span></header>
                <p className="offer-text">{ev.description || '—'}</p>
                {ev.day && <p className="muted small">{fmtEvDay(ev.day)}</p>}
                <div className="row row-start">
                  <button className="btn btn-sm" type="button" onClick={() => eventSet(ev, ev.active ? 'off' : 'on')}>{ev.active ? <><Pause size={14} /> إيقاف</> : <><Play size={14} /> إظهار</>}</button>
                  <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'ev', ev })}><Pencil size={14} /> تعديل</button>
                  <button className="btn btn-sm btn-danger" type="button" onClick={() => eventSet(ev, 'remove')}><Trash2 size={14} /> حذف</button>
                </div>
              </article>
            );
          })}</div>
        )}
      </section>

      {modal?.k === 'ad' && <AdForm o={modal.o} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('حُفظ الإعلان'); load(); }} />}
      {modal?.k === 'disc' && <DiscountForm o={modal.o} data={data} catalog={profile.catalog} onClose={() => setModal(null)} onDone={(adOn) => { setModal(null); toast(adOn ? `حُفظ العرض وظهر على ${pg}` : 'حُفظ الخصم (دون إعلان)'); load(); }} />}
      {modal?.k === 'ev' && <EventForm ev={modal.ev} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('حُفظت الفعالية'); load(); }} />}
    </div>
  );
}
