// =========================================================
// نقطة البيع (طلب جديد من الكاشير) بعمودين: الأصناف مع بحث متسامح وأقسام | الطلب الحالي.
// سعر خاص لسطر وسطر يدوي: للمالك والمدير، وللكاشير إن سمح له المالك (القاعدة تتحقق أيضاً، pv_0013).
// دون إنترنت: آخر نسخة من الأصناف محفوظة، والطلب يُحفظ على الجهاز ويُرسل عند عودة الاتصال.
// =========================================================
import { flowOf } from '../../business/identity';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Minus, Pencil, Plus, RotateCcw, Search, Send, Wallet } from 'lucide-react';
import { sb, errText } from '../../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../../lib/format';
import { cacheGet, cacheSet, isNetError, placeOrder, type OutItem } from '../../lib/offline';
import { searchSorted } from '../../lib/search';
import { tablesOf, type BoardSettings, type Order, type OrderKind } from '../../lib/orders';
import { identityOf } from '../../business/identity';
import { useBusiness } from '../../session/session';
import { Seg } from '../../ui/kit';
import { Spinner } from '../../ui/states';
import { useToast } from '../../ui/toast';

interface MenuItem {
  id: number; category_id: number; name: string; price: number; offer_price: number | null; available: boolean; description?: string | null; barcode?: string | null;
  price_out?: number | null; offer_out?: number | null;
}
/** سعر الصنف حسب نوع الطلب: الطاولة بسعرها، والسفري والكاونتر بسعرهما الخاص إن وُجد (نفس منطق الخادم) */
const priceFor = (it: MenuItem, kind: OrderKind) =>
  kind !== 'table' && it.price_out != null ? (it.offer_out ?? it.price_out) : (it.offer_price ?? it.price);
/** الباركود كما يكتبه القارئ: أرقام عربية تُحوَّل، والمسافات تُحذف */
const normCode = (s: string) => s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\s+/g, '');
/** نص يشبه باركوداً (أرقام، أو حروف إنجليزية معها رقم) وليس جزءاً من اسم الصنف: لا يُقبل له «أقرب صنف» */
const looksLikeCode = (raw: string, name = '') => {
  const c = normCode(raw).toLowerCase();
  return /^[0-9a-z.-]{3,}$/.test(c) && /\d/.test(c) && !normCode(name).toLowerCase().includes(c);
};
interface Menu { categories: Array<{ id: number; name: string }>; items: MenuItem[] }
interface Line { key: string; id: number | null; name: string; price: number; menuPrice: number; qty: number; note: string; manual: boolean }
const MAX_NOTE = 200;
const newKey = () => Math.random().toString(36).slice(2, 9);

export default function Pos({ settings, canPay, onBack, onSent, onQueued }: {
  settings: BoardSettings; canPay: boolean; onBack: () => void;
  onSent: (o: Order, andPay: boolean) => void; onQueued: (it: OutItem) => void;
}) {
  const { business, profile } = useBusiness();
  const idn = identityOf(business.kind);
  const toast = useToast();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuErr, setMenuErr] = useState('');
  const [cat, setCat] = useState<'all' | number>('all');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<OrderKind>('counter');
  const [table, setTable] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [manual, setManual] = useState<{ open: boolean; name: string; price: string }>({ open: false, name: '', price: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'' | 'send' | 'pay'>('');
  const searchRef = useRef<HTMLInputElement>(null);
  const ticketRef = useRef<HTMLElement>(null);
  const canPrice = !!settings.can_price;
  const dineIn = profile.dineIn;
  const T = tablesOf(settings);

  useEffect(() => {
    (async () => {
      const { data, error } = await sb.rpc('menu_admin', { p_cafe: business.id });
      if (!error) { cacheSet(`menu-${business.id}`, data); setMenu(data as Menu); searchRef.current?.focus(); return; }
      const cached = isNetError(error) ? cacheGet<Menu>(`menu-${business.id}`) : null;
      if (cached) { setMenu(cached); return; }
      setMenuErr(isNetError(error) ? 'لا يوجد اتصال، ولا توجد نسخة محفوظة من الأصناف على هذا الجهاز بعد. افتح نقطة البيع مرة واحدة مع الإنترنت.' : errText(error));
    })();
  }, [business.id]);

  const avail = useMemo(() => (menu?.items || []).filter((i) => i.available), [menu]);
  const shown = useMemo(() => (q.trim() ? searchSorted(avail, q, (i) => [i.name, i.barcode || ''], (i) => i.name) : avail.filter((i) => cat === 'all' || i.category_id === cat)), [avail, q, cat]);
  const byCode = useMemo(() => new Map((menu?.items || []).filter((i) => i.barcode).map((i) => [String(i.barcode), i])), [menu]);
  const hasBarcode = business.kind !== 'school';   // الباركود ميزة أساسية مجانية لكل الأنشطة عدا المدرسة
  const addRef = useRef<(it: MenuItem) => void>(() => undefined);
  /** يضيف الصنف صاحب الباركود. يعيد false إذا لم يكن الرمز باركوداً معروفاً */
  const scan = useRef<(raw: string) => boolean>(() => false);
  scan.current = (raw: string) => {
    const it = byCode.get(normCode(raw));
    if (!it) return false;
    if (!it.available) { toast(`«${it.name}» غير متوفر الآن.`, true); return true; }
    addRef.current(it);
    return true;
  };
  // القارئ يكتب بسرعة كبيرة ثم Enter: نلتقطه حتى لو لم يكن المؤشر في خانة البحث
  useEffect(() => {
    if (!hasBarcode) return;
    let buf = '', last = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, [contenteditable="true"]') || t.closest('.modal, [role=dialog]'))) return;
      const now = Date.now();
      if (now - last > 60) buf = '';
      last = now;
      if (e.key === 'Enter') {
        if (buf.length >= 3) { e.preventDefault(); if (!scan.current(buf)) toast(`لا يوجد ${idn.item} بالباركود ${buf}`, true); }
        buf = '';
      } else if (e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasBarcode, toast, idn.item]);
  const qtyOf = (id: number) => lines.filter((l) => l.id === id).reduce((a, l) => a + l.qty, 0);
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const custom = lines.some((l) => l.manual || l.price !== l.menuPrice);

  function add(it: MenuItem) {
    if (qtyOf(it.id) >= 50) { toast(`الحد الأقصى 50 من كل ${idn.item}.`, true); return; }
    const price = priceFor(it, kind);
    setLines((ls) => {
      const l = ls.find((x) => x.id === it.id && !x.note && x.price === x.menuPrice);
      if (l) return ls.map((x) => (x === l ? { ...x, qty: x.qty + 1 } : x));
      return [...ls, { key: newKey(), id: it.id, name: it.name, price, menuPrice: price, qty: 1, note: '', manual: false }];
    });
  }
  addRef.current = add;
  /** تغيير نوع الطلب يعيد تسعير الأسطر التي بقيت بسعر المنيو (لا يمسّ السعر المعدّل يدوياً) */
  function changeKind(k: OrderKind) {
    setKind(k);
    const byId = new Map((menu?.items || []).map((i) => [i.id, i]));
    setLines((ls) => ls.map((l) => {
      const it = l.id != null && !l.manual ? byId.get(l.id) : undefined;
      if (!it || l.price !== l.menuPrice) return l;
      const p = priceFor(it, k);
      return { ...l, price: p, menuPrice: p };
    }));
  }
  const upd = (key: string, f: (l: Line) => Line | null) => setLines((ls) => ls.flatMap((l) => (l.key === key ? (f(l) ?? []) : [l])));

  function savePrice(e: FormEvent, l: Line) {
    e.preventDefault();
    const v = parseNumber(priceDraft);
    if (v === null || v > 100000000) { toast('اكتب سعراً صحيحاً.', true); return; }
    upd(l.key, (x) => ({ ...x, price: v }));
    setEditing(null);
  }
  function addManual(e: FormEvent) {
    e.preventDefault();
    const n = manual.name.trim().replace(/\s+/g, ' '), p = parseNumber(manual.price);
    if (!n) { toast('اكتب اسم السطر.', true); return; }
    if (p === null || p > 100000000) { toast('اكتب سعراً صحيحاً.', true); return; }
    setLines((ls) => [...ls, { key: newKey(), id: null, name: n.slice(0, 80), price: p, menuPrice: p, qty: 1, note: '', manual: true }]);
    setManual({ open: false, name: '', price: '' });
  }

  async function send(andPay: boolean) {
    setErr('');
    if (!lines.length) { setErr(`أضف ${idn.oneItem} على الأقل.`); return; }
    if (kind === 'table' && !table) { setErr('اختر رقم الطاولة.'); return; }
    if (lines.length > 30) { setErr('الطلب كبير جداً (أكثر من 30 سطراً).'); return; }
    const payload = lines.map((l) => (l.manual
      ? { manual: true, name: l.name, price: l.price, qty: l.qty, note: l.note.trim() }
      : { id: l.id, qty: l.qty, note: l.note.trim(), ...(l.price !== l.menuPrice ? { price: l.price } : {}) }));
    const args = { p_kind: kind, p_table: kind === 'table' ? Number(table) : null, p_name: kind === 'table' ? '' : name.trim(), p_note: note.trim(), p_lines: payload };
    const view = { kind, table: args.p_table, name: args.p_name, note: args.p_note, lines: lines.map((l) => ({ name: l.name, qty: l.qty, note: l.note.trim(), price: l.price })), total };
    setBusy(andPay ? 'pay' : 'send');
    const res = await placeOrder<Order>(business.id, args, view);
    setBusy('');
    if (res.error) { setErr(errText(res.error)); return; }
    setLines([]); setEditing(null); setTable(''); setName(''); setNote(''); setQ('');
    if (res.queued) {
      toast(`لا يوجد اتصال: حُفظ الطلب على هذا الجهاز، وسيُرسل تلقائياً عند عودة الإنترنت${andPay ? '. سجّل الدفع بعد وصوله' : ''}.`);
      onQueued(res.queued);
      return;
    }
    toast(`أُرسل ${profile.sale} #${res.data!.no}`);
    onSent(res.data!, andPay);
    searchRef.current?.focus();
  }

  const cats = (menu?.categories || []).filter((c) => avail.some((i) => i.category_id === c.id));
  const fl = flowOf(profile.kind);
  const kinds: Array<[OrderKind, string]> = dineIn ? [['counter', fl.kinds.counter], ['table', 'طاولة'], ['takeaway', fl.kinds.takeaway]] : [['counter', fl.kinds.counter], ['takeaway', fl.kinds.takeaway]];

  return (
    <div className="pos">
      <section className="pos-items">
        <div className="filters">
          <button className="btn btn-sm" type="button" onClick={onBack}><ArrowRight size={16} /> {profile.sales}</button>
          <label className="search"><Search size={16} aria-hidden />
            <input ref={searchRef} className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={hasBarcode ? "ابحث أو امسح الباركود…" : `ابحث عن ${idn.item}…`} aria-label={`ابحث عن ${idn.item}`}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                // باركود كامل: يُضاف صنفه وتُفرغ الخانة للمسح التالي
                if (hasBarcode && scan.current(q)) { setQ(''); return; }
                // باركود غير مسجّل: البحث المتسامح قد يجد رمزاً قريباً منه، فلا نضيف صنفاً خاطئاً
                if (hasBarcode && looksLikeCode(q, shown[0]?.name)) { toast(`لا يوجد ${idn.item} بالباركود ${normCode(q)}`, true); (e.target as HTMLInputElement).select(); return; }
                if (shown[0]) { add(shown[0]); (e.target as HTMLInputElement).select(); }
              }} />
          </label>
        </div>
        {!menu ? (menuErr ? <p className="banner is-warn">{menuErr}</p> : <Spinner label={`جارٍ تحميل ${idn.items}…`} />) : <>
          <div className="chips pos-cats">
            <button type="button" className={`chip${cat === 'all' && !q ? ' is-on' : ''}`} onClick={() => { setCat('all'); setQ(''); }}>الكل</button>
            {cats.map((c) => <button key={c.id} type="button" className={`chip${cat === c.id && !q ? ' is-on' : ''}`} onClick={() => { setCat(c.id); setQ(''); }}>{c.name}</button>)}
          </div>
          {shown.length ? (
            <div className="pos-tiles">
              {shown.map((i) => (
                <button key={i.id} type="button" className="pos-tile" onClick={() => add(i)}>
                  {qtyOf(i.id) > 0 && <span className="in-cart num">{fmtNum(qtyOf(i.id))}</span>}
                  <b>{i.name}</b>
                  <small className="money">{fmtPrice(priceFor(i, kind))}{(kind !== 'table' && i.price_out != null ? i.offer_out != null : i.offer_price != null) && <span className="badge is-gold">عرض</span>}</small>
                </button>
              ))}
            </div>
          ) : <p className="empty">{q ? `لا يوجد ${idn.item} بهذا الاسم.` : `لا توجد ${idn.items} متوفرة.`}{q && canPrice ? ' يمكنك إضافة سطر يدوي في الطلب.' : ''}</p>}
        </>}
      </section>

      <aside ref={ticketRef} className="card pos-ticket" aria-label="الطلب الحالي">
        <div className="row pos-ticket-head"><h3>{profile.sale} جديد</h3>
          {lines.length > 0 && <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setLines([]); setEditing(null); }}>تفريغ</button>}</div>
        <Seg label="نوع الطلب" value={kind} onChange={changeKind} options={kinds} />
        {kind === 'table' ? (
          <select className="input" value={table} onChange={(e) => setTable(e.target.value)} aria-label="رقم الطاولة">
            <option value="">اختر الطاولة</option>
            {Array.from({ length: Math.max(settings.tables, 1) }, (_, i) => i + 1).map((t) => <option key={t} value={t}>{T.text(t)}{T.off(t) ? ' (موقوفة)' : ''}</option>)}
          </select>
        ) : <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={`اسم ${profile.customer} (اختياري)`} aria-label={`اسم ${profile.customer}`} />}

        <div className="pos-lines">
          {!lines.length ? <p className="empty">اضغط على {idn.items} لإضافتها</p> : lines.map((l) => {
            const special = !l.manual && l.price !== l.menuPrice;
            return (
              <div key={l.key} className="pos-line">
                <div className="pos-line-top">
                  <div className="pos-line-name">
                    <b>{l.name}</b>{l.manual && <span className="badge">يدوي</span>}
                    {editing === l.key ? (
                      <form className="row price-edit" noValidate onSubmit={(e) => savePrice(e, l)}>
                        <input className="input input-sm num" inputMode="numeric" dir="ltr" value={priceDraft} onChange={(e) => setPriceDraft(e.target.value)} aria-label="سعر الوحدة" autoFocus />
                        <button className="btn btn-sm btn-primary" type="submit">تم</button>
                      </form>
                    ) : (
                      <span className="row pos-line-price">
                        {canPrice ? <button type="button" className={`link-btn money${special || l.manual ? ' tone-warn' : ''}`} onClick={() => { setEditing(l.key); setPriceDraft(String(l.price)); }} title="تغيير سعر الوحدة">{fmtPrice(l.price)} <Pencil size={12} /></button>
                          : <span className="money muted">{fmtPrice(l.price)}</span>}
                        {special && <button type="button" className="link-btn" onClick={() => upd(l.key, (x) => ({ ...x, price: x.menuPrice }))}><RotateCcw size={12} /> سعر {profile.catalog}</button>}
                      </span>
                    )}
                  </div>
                  <div className="stepper">
                    <button className="icon-btn icon-btn-sm" type="button" aria-label={`أنقص ${l.name}`} onClick={() => upd(l.key, (x) => (x.qty > 1 ? { ...x, qty: x.qty - 1 } : null))}><Minus size={15} /></button>
                    <b className="num">{fmtNum(l.qty)}</b>
                    <button className="icon-btn icon-btn-sm is-brand" type="button" aria-label={`زد ${l.name}`} onClick={() => upd(l.key, (x) => ((x.manual ? x.qty : qtyOf(x.id!)) >= 50 ? x : { ...x, qty: x.qty + 1 }))}><Plus size={15} /></button>
                  </div>
                </div>
                <input className="input input-sm" maxLength={MAX_NOTE} value={l.note} onChange={(e) => upd(l.key, (x) => ({ ...x, note: e.target.value }))} placeholder="ملاحظة (اختياري)" aria-label={`ملاحظة ${l.name}`} />
              </div>
            );
          })}
        </div>
        {canPrice && (manual.open ? (
          <form className="row pos-manual" noValidate onSubmit={addManual}>
            <input className="input input-sm" maxLength={80} value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} placeholder="الاسم" aria-label="اسم السطر" autoFocus />
            <input className="input input-sm num" inputMode="numeric" dir="ltr" value={manual.price} onChange={(e) => setManual({ ...manual, price: e.target.value })} placeholder="السعر" aria-label="السعر" />
            <button className="btn btn-sm btn-primary" type="submit">أضف</button>
          </form>
        ) : <button className="btn btn-ghost btn-sm" type="button" onClick={() => setManual({ ...manual, open: true })}><Plus size={14} /> سطر يدوي (بند غير مسجّل)</button>)}
        <input className="input" maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} placeholder={`ملاحظة على ${profile.sale} (اختياري)`} aria-label="ملاحظة على الطلب" />
        <div className="pos-foot">
          {lines.length > 0 && <div className="pos-total"><span>الإجمالي{custom && <small className="muted"> (يتضمن سعراً خاصاً)</small>}</span><b className="money">{fmtPrice(total)}</b></div>}
          {err && <p className="form-error" role="alert">{err}</p>}
          <div className="row pos-send">
            {canPay && <button className="btn btn-primary" type="button" disabled={!lines.length || !!busy} onClick={() => send(true)}><Wallet size={16} /> {busy === 'pay' ? 'جارٍ الإرسال…' : 'إرسال ودفع'}</button>}
            <button className={`btn${canPay ? '' : ' btn-primary'}`} type="button" disabled={!lines.length || !!busy} onClick={() => send(false)}><Send size={16} /> {busy === 'send' ? 'جارٍ الإرسال…' : dineIn ? 'إرسال إلى المطبخ' : 'حفظ'}</button>
          </div>
        </div>
      </aside>
      {lines.length > 0 && (
        <button type="button" className="pos-jump" onClick={() => ticketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <span className="num">{fmtNum(lines.reduce((a, l) => a + l.qty, 0))}</span> عرض {profile.sale} <b className="money">{fmtPrice(total)}</b>
        </button>
      )}
    </div>
  );
}
