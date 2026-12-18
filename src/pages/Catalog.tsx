// =========================================================
// «إدارة الأصناف / المنيو»: أقسام وأصناف، صور، حالة الصنف (متوفر، نفد، قريباً، مخفي…)،
// ترتيب بالأسهم (وإلى أول القسم وآخره)، وترتيب المتشابه في مكوناته تلقائياً، واستيراد من Excel (CatalogImport.tsx)، ورابط + رمز QR لصفحة الزبائن. الصلاحيات في القاعدة (menu_* في pv_0005).
// =========================================================
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown, ArrowUp, Camera, Languages, FileSpreadsheet, ChevronsDown, ChevronsUp, Copy, Combine, Download, ExternalLink, FolderTree, ImageOff, Pencil, Plus, Printer, Ratio, Save, Search, Tags, Trash2,
} from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { fmtNum, fmtPrice, parseDecimal, parseNumber, setRoundStep, sypFromUsd } from '../lib/format';
import { mediaUrl, removeImages, uploadImage } from '../lib/media';
import { drawQr, qrMatrix, qrCard, printCards, downloadCanvas } from '../lib/qr';
import { useCafeChanges } from '../lib/live';
import { identityOf, the, type StatusKey } from '../business/identity';
import { profileOf } from '../business/profiles';
import { useBusiness } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { similarOrder } from '../lib/similar';
import { ImportDialog } from './CatalogImport';
import { BulkOutDialog } from './CatalogBulkOut';
import { RoundDialog } from './CatalogRound';
import { useEnSuggest } from '../lib/translate';

interface Cat { id: number; name: string }
interface Item {
  id: number; category_id: number; name: string; name_en?: string | null; description: string | null; price: number; image_path: string | null;
  available: boolean; hidden: boolean; off_label: string | null; offer_price: number | null; barcode?: string | null; usd?: number | null;
  // سعر السفري والكاونتر (فارغ = نفس سعر الطاولة)
  price_out?: number | null; usd_out?: number | null; offer_out?: number | null;
}
interface MenuData { can_edit: boolean; categories: Cat[]; items: Item[]; rate?: number | null; currency?: 'SYP' | 'USD'; round?: number }

type Status = StatusKey;
const BADGE: Record<Status, string> = { available: 'is-ok', sold_out: 'is-warn', soon: 'is-gold', custom: 'is-gold', hidden: 'is-bad' };
const statusOf = (it: Item): Status => (it.available ? 'available' : it.hidden ? 'hidden' : it.off_label === 'قريباً' ? 'soon' : it.off_label ? 'custom' : 'sold_out');

// ---------- نموذج الصنف ----------
function ItemForm({ item, cats, defCat, rate, onClose, onSaved }: { item: Item | null; cats: Cat[]; defCat: string; rate: number | null; onClose: () => void; onSaved: (name: string) => void }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const [name, setName] = useState(item?.name ?? '');
  const [nameEn, setNameEn] = useState(item?.name_en ?? '');
  const [cat, setCat] = useState(item ? String(item.category_id) : defCat);
  const [price, setPrice] = useState(item ? String(item.price) : '');
  // عملة السعر: بالليرة، أو بالدولار فيُحسب سعر الليرة من سعر الصرف ويتحدّث معه
  const [cur, setCur] = useState<'SYP' | 'USD'>(item?.usd != null ? 'USD' : 'SYP');
  const [usd, setUsd] = useState(item?.usd != null ? String(Number(item.usd)) : '');
  const usdN = parseDecimal(usd);
  // سعر ثانٍ للسفري والكاونتر (للأنشطة التي فيها طاولات فقط)؛ فارغ = نفس سعر الطاولة
  const dine = profileOf(business.kind).dineIn;
  const [priceOut, setPriceOut] = useState(item?.price_out != null ? String(item.price_out) : '');
  const [usdOut, setUsdOut] = useState(item?.usd_out != null ? String(Number(item.usd_out)) : '');
  const usdOutN = parseDecimal(usdOut);
  const [desc, setDesc] = useState(item?.description ?? '');
  const [avail, setAvail] = useState(item?.available ?? true);
  const toast = useToast();
  const hasBarcode = idn.barcode;   // الباركود ميزة أساسية مجانية لكل الأنشطة عدا المدرسة
  const [code, setCode] = useState(item?.barcode ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [dropImg, setDropImg] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : !dropImg && item?.image_path ? mediaUrl(item.image_path) : ''), [file, dropImg, item]);
  useEffect(() => () => { if (file && preview) URL.revokeObjectURL(preview); }, [file, preview]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const u = cur === 'USD' ? usdN : null;
    if (cur === 'USD') {
      if (!rate) { setErr('حدّد سعر صرف الدولار أولاً من صفحة «سعر الدولار»، أو اختر الليرة.'); return; }
      if (u == null || Number.isNaN(u) || u <= 0 || u > 100000) { setErr('اكتب السعر بالدولار بالأرقام، مثل 2.5'); return; }
    }
    const p = cur === 'USD' && rate && u ? sypFromUsd(u, rate) : parseNumber(price);
    if (!name.trim()) { setErr(`اكتب اسم ${idn.item === 'مادة' ? 'المادة' : the(idn.item)}.`); return; }
    if (!cat) { setErr(`اختر ${the(idn.section)}.`); return; }
    if (p === null) { setErr('اكتب السعر بالأرقام فقط، مثل 150.'); return; }
    // سعر السفري: فارغ = نفس سعر الطاولة
    let uOut: number | null = null;
    let pOut: number | null = null;
    if (dine && cur === 'USD' && usdOut.trim()) {
      if (usdOutN == null || Number.isNaN(usdOutN) || usdOutN <= 0 || usdOutN > 100000) { setErr('اكتب سعر السفري بالدولار بالأرقام، مثل 2، أو اتركه فارغاً.'); return; }
      uOut = usdOutN;
      pOut = rate ? sypFromUsd(usdOutN, rate) : null;
    } else if (dine && cur === 'SYP' && priceOut.trim()) {
      pOut = parseNumber(priceOut);
      if (pOut === null) { setErr('اكتب سعر السفري بالأرقام فقط، مثل 120، أو اتركه فارغاً.'); return; }
    }
    if (hasBarcode && code.trim() && !/^[0-9A-Za-z.\-٠-٩]{3,40}$/.test(code.trim())) { setErr('الباركود: أرقام وحروف إنجليزية فقط (3 إلى 40).'); return; }
    setErr(''); setBusy(true);
    let newPath: string | null = null;
    try {
      if (file) newPath = await uploadImage(business.id, file, 900);
      const old = item?.image_path || '';
      const image_path = newPath ?? (dropImg ? '' : old);
      const body: Record<string, unknown> = { category_id: Number(cat), name: name.trim(), name_en: nameEn.trim(), description: desc.trim(), price: p, image_path, available: avail };
      if (item) body.id = item.id;
      if (dine) body.price_out = pOut;
      const { data: id, error } = await sb.rpc('menu_save_item', { p_cafe: business.id, p_item: body });
      if (error) throw new Error(errText(error));
      if (old && old !== image_path) await removeImages([old]);
      const wasUsd = item?.usd != null ? Number(item.usd) : null;
      const wasOut = item?.usd_out != null ? Number(item.usd_out) : null;
      if ((u ?? null) !== wasUsd || (u != null && uOut !== wasOut)) {
        const { error: e3 } = await sb.rpc('menu_item_usd', { p_cafe: business.id, p_id: Number(id), p_usd: u, p_usd_out: u != null ? uOut : null });
        if (e3) throw new Error(`حُفظ الصنف، لكن سعر الدولار لم يُحفظ: ${errText(e3)}`);
      }
      if (hasBarcode && code.trim() !== (item?.barcode ?? '')) {
        const { error: e2 } = await sb.rpc('menu_set_barcode', { p_cafe: business.id, p_id: Number(id), p_code: code.trim() });
        // الصنف حُفظ؛ الخطأ في الباركود فقط، فيبقى النموذج مفتوحاً لتصحيحه
        if (e2) {
          if (!item) { toast(`حُفظ الصنف دون باركود: ${errText(e2)}`, true); onSaved(name.trim()); return; }
          setErr(`حُفظ الصنف، لكن الباركود لم يُحفظ: ${errText(e2)}`); setBusy(false); return;
        }
      }
      onSaved(name.trim());
    } catch (ex) {
      if (newPath) await removeImages([newPath]);
      setErr((ex as Error).message);
      setBusy(false);
    }
  }
  // اقتراح الاسم الإنكليزي: يظهر زراً، ولا يُكتب إلا بالضغط عليه
  const sug = useEnSuggest(business.id, name, nameEn);
  return (
    <Modal title={item ? `تعديل «${item.name}»` : idn.newItem} onClose={onClose}>
      <form className="form item-form" onSubmit={submit} noValidate>
        <section className="if-sec" aria-labelledby="if-h1">
          <h3 className="if-h" id="if-h1">البيانات الأساسية</h3>
          {idn.image !== 'none' && <div className="img-pick">
            <span className="img-preview">{preview ? <img src={preview} alt="" /> : <Camera size={26} aria-hidden="true" />}</span>
            <div className="row row-start">
              <label className="btn btn-sm"><Camera size={14} /> {preview ? 'تغيير الصورة' : 'اختيار صورة'}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); setDropImg(false); } }} /></label>
              {preview && <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setFile(null); setDropImg(true); }}><ImageOff size={14} /> بلا صورة</button>}
            </div>
          </div>}
          <label className="field"><span>اسم {the(idn.item)}</span><input className="input" maxLength={80} value={name} placeholder={idn.ph.name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <div className="field">
            <label htmlFor="if-en">الاسم بالإنكليزية (اختياري)</label>
            <input id="if-en" className="input" dir="ltr" lang="en" maxLength={80} value={nameEn} placeholder="English name" onChange={(e) => setNameEn(e.target.value)} />
            {sug.busy
              ? <small className="muted if-sug-wait" role="status"><Languages size={14} aria-hidden="true" /> جارٍ اقتراح ترجمة…</small>
              : sug.text && <button type="button" className="if-sug" onClick={() => setNameEn(sug.text)}>
                  <Languages size={15} aria-hidden="true" /><span>اقتراح:</span><bdi dir="ltr" lang="en">{sug.text}</bdi><small>اضغط للاعتماد</small></button>}
          </div>
          <label className="field"><span>{the(idn.section)}</span>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">اختر {the(idn.section)}</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="field"><span>{idn.descLabel}</span>
            <textarea className="input textarea" rows={2} maxLength={300} value={desc} placeholder={idn.ph.desc} onChange={(e) => setDesc(e.target.value)} />
            <small className="muted">يظهر للزبون تحت اسم {the(idn.item)}. <span className="num">{fmtNum(desc.length)}/300</span></small></label>
        </section>

        <section className="if-sec" aria-labelledby="if-h2">
          <h3 className="if-h" id="if-h2">السعر</h3>
          <div className="field item-cur">
            <span>عملة التسعير</span>
            <Seg label="عملة التسعير" value={cur} options={[['SYP', 'ليرة سورية'], ['USD', 'دولار']]} onChange={setCur} />
            {cur === 'USD' && (rate
              ? <small className="muted">{usdN != null && !Number.isNaN(usdN) && usdN > 0 ? <>يُباع بـ <b className="num">{fmtPrice(sypFromUsd(usdN, rate))}</b> حسب سعر الصرف {fmtNum(rate)}، ويتحدّث وحده عند تغيير سعر الصرف.</> : `سعر الصرف الحالي ${fmtNum(rate)} ل.س. يُحسب سعر الليرة وحده.`}</small>
              : <small className="tone-warn">لم يُحدَّد سعر صرف الدولار بعد. حدّده من صفحة «سعر الدولار» (للمالك).</small>)}
          </div>
          <div className="form-2">
            {cur === 'SYP'
              ? <label className="field"><span>{dine ? 'سعر الطاولات' : idn.priceLabel} (ل.س)</span><input className="input num" inputMode="numeric" dir="ltr" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={idn.ph.price} /></label>
              : <label className="field"><span>{dine ? 'سعر الطاولات' : idn.priceLabel} ($)</span><input className="input num" inputMode="decimal" dir="ltr" value={usd} onChange={(e) => setUsd(e.target.value)} placeholder="2.5" /></label>}
            {dine && (
              <label className="field"><span>السفري والكاونتر {cur === 'USD' ? '($)' : '(ل.س)'}</span>
                {cur === 'SYP'
                  ? <input className="input num" inputMode="numeric" dir="ltr" value={priceOut} onChange={(e) => setPriceOut(e.target.value)} placeholder="نفس سعر الطاولات" />
                  : <input className="input num" inputMode="decimal" dir="ltr" value={usdOut} onChange={(e) => setUsdOut(e.target.value)} placeholder="نفس سعر الطاولات" />}
              </label>
            )}
          </div>
          {dine && <small className="muted">
            {cur === 'USD' && rate && usdOutN != null && !Number.isNaN(usdOutN) && usdOutN > 0
              ? <>يُباع للسفري والكاونتر بـ <b className="num">{fmtPrice(sypFromUsd(usdOutN, rate))}</b>. </>
              : null}
            سعر السفري اختياري: يُطبَّق على طلبات السفري والكاونتر ومنيو الزبون بلا رقم طاولة. اتركه فارغاً ليبقى السعر نفسه.
          </small>}
        </section>

        <section className="if-sec" aria-labelledby="if-h3">
          <h3 className="if-h" id="if-h3">{hasBarcode ? 'الباركود والحالة' : 'الحالة'}</h3>
          {hasBarcode && (
            <label className="field"><span>الباركود (اختياري)</span>
              <input className="input num" dir="ltr" maxLength={40} inputMode="text" autoComplete="off" value={code} placeholder="امسحه بالقارئ أو اكتبه"
                onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
              <small className="muted">ضع المؤشر هنا وامسح باركود العلبة بالقارئ، فيُكتب وحده.</small></label>
          )}
          <label className="check"><input type="checkbox" checked={avail} onChange={(e) => setAvail(e.target.checked)} /> {idn.availLabel}</label>
        </section>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : item ? 'حفظ التعديل' : idn.addAction}</button>
      </form>
    </Modal>
  );
}

// ---------- الحالة: صنف واحد أو قسم كامل ----------
function StatusForm({ items, title, onClose, onDone }: { items: Item[]; title: string; onClose: () => void; onDone: (s: Status, label: string | null) => void }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const toast = useToast();
  const cur = items.length === 1 ? statusOf(items[0]) : null;
  const [custom, setCustom] = useState(cur === 'custom');
  const [label, setLabel] = useState(cur === 'custom' ? items[0].off_label ?? '' : '');
  const counts = items.length > 1
    ? Object.entries(items.reduce<Record<string, number>>((a, it) => { const s = statusOf(it); a[s] = (a[s] || 0) + 1; return a; }, {}))
      .map(([s, n]) => `${idn.status[s as Status].label}: ${fmtNum(n)}`).join(' · ') : '';
  async function apply(s: Status, l: string | null = null) {
    if (items.length === 1 && s === cur && s !== 'custom') { onClose(); return; }
    const { error } = await sb.rpc('menu_set_status', { p_cafe: business.id, p_ids: items.map((i) => i.id), p_status: s, p_label: l });
    if (error) { toast(errText(error), true); return; }
    onDone(s, l);
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="form">
        {counts && <p className="muted small">{fmtNum(items.length)} {idn.items} الآن: {counts}</p>}
        <div className="role-pick">
          {idn.allowed.map((k) => (
            <button key={k} type="button" className={`role-opt${cur === k ? ' is-on' : ''}`} onClick={() => (k === 'custom' ? setCustom(true) : apply(k))}>
              <b>{idn.status[k].label}</b>{idn.status[k].hint && <small className="muted">{idn.status[k].hint}</small>}
            </button>
          ))}
        </div>
        {custom && (
          <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); if (!label.trim()) { toast('اكتب الحالة.', true); return; } apply('custom', label.trim()); }}>
            <label className="field"><span>الحالة التي تظهر للزبون (حتى 30 حرفاً)</span><input className="input" maxLength={30} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={idn.status.custom.hint || 'مثلاً: بعد الساعة 5'} autoFocus /></label>
            <button className="btn btn-primary" type="submit"><Save size={16} /> حفظ</button>
          </form>
        )}
      </div>
    </Modal>
  );
}

// ---------- نافذة الأقسام ----------
function CatsDialog({ data, quick, onClose, reload, move }: { data: MenuData; quick: string[]; onClose: () => void; reload: () => Promise<void>; move: (kind: 'cat', id: number, dir: number) => Promise<void> }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const toast = useToast();
  const dialogs = useDialogs();
  const [names, setNames] = useState<Record<number, string>>({});
  const [fresh, setFresh] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(id: number | null, name: string) {
    if (!name.trim()) return false;
    setBusy(true);
    const { error } = await sb.rpc('menu_save_category', { p_cafe: business.id, p_id: id, p_name: name.trim() });
    setBusy(false);
    if (error) { toast(errText(error), true); return false; }
    await reload();
    toast(id ? `عُدّل اسم ${the(idn.section)}` : `أُضيف «${name.trim()}»`);
    return true;
  }
  async function del(c: Cat) {
    const n = data.items.filter((i) => i.category_id === c.id).length;
    if (!await dialogs.confirm(n ? `حذف ${the(idn.section)} «${c.name}» ${idn.sectionFem ? 'ومعها' : 'ومعه'} ${fmtNum(n)} من ${idn.items}؟ لا يمكن استرجاعها.` : `حذف ${the(idn.section)} «${c.name}»؟`, { ok: `حذف ${the(idn.section)}` })) return;
    const { data: paths, error } = await sb.rpc('menu_delete_category', { p_cafe: business.id, p_id: c.id });
    if (error) { toast(errText(error), true); return; }
    await removeImages((paths as string[]) || []);
    toast(`حُذف «${c.name}»`); await reload();
  }
  const cats = data.categories;
  return (
    <Modal title={the(idn.sections)} onClose={onClose}>
      <div className="form">
        {cats.length ? (
          <div className="cat-list">
            {cats.map((c, i) => (
              <form key={c.id} className="cat-line" noValidate onSubmit={async (e) => { e.preventDefault(); if (await save(c.id, names[c.id] ?? c.name)) setNames((m) => { const n = { ...m }; delete n[c.id]; return n; }); }}>
                <input className="input" maxLength={60} value={names[c.id] ?? c.name} onChange={(e) => setNames((m) => ({ ...m, [c.id]: e.target.value }))} aria-label={`اسم ${the(idn.section)}`} />
                <small className="muted nowrap">{fmtNum(data.items.filter((x) => x.category_id === c.id).length)} {idn.item}</small>
                <span className="row cat-acts">
                  {names[c.id] !== undefined && names[c.id] !== c.name && <button className="icon-btn icon-btn-sm" type="submit" aria-label="حفظ الاسم" disabled={busy}><Save size={16} /></button>}
                  <button className="icon-btn icon-btn-sm" type="button" disabled={i === 0} aria-label="إلى الأول" title="إلى الأول" onClick={() => move('cat', c.id, -Infinity)}><ChevronsUp size={16} /></button>
                  <button className="icon-btn icon-btn-sm" type="button" disabled={i === 0} aria-label="إلى الأعلى" onClick={() => move('cat', c.id, -1)}><ArrowUp size={16} /></button>
                  <button className="icon-btn icon-btn-sm" type="button" disabled={i === cats.length - 1} aria-label="إلى الأسفل" onClick={() => move('cat', c.id, 1)}><ArrowDown size={16} /></button>
                  <button className="icon-btn icon-btn-sm" type="button" disabled={i === cats.length - 1} aria-label="إلى الآخر" title="إلى الآخر" onClick={() => move('cat', c.id, Infinity)}><ChevronsDown size={16} /></button>
                  <button className="icon-btn icon-btn-sm is-danger" type="button" aria-label={`حذف ${the(idn.section)}`} onClick={() => del(c)}><Trash2 size={16} /></button>
                </span>
              </form>
            ))}
          </div>
        ) : <p className="muted">لا توجد {idn.sections} بعد. {idn.empty}</p>}
        <form className="cat-line" noValidate onSubmit={async (e) => { e.preventDefault(); if (await save(null, fresh)) setFresh(''); }}>
          <input className="input" maxLength={60} value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder={`اسم ${idn.section} ${idn.sectionFem ? 'جديدة' : 'جديد'}`} aria-label={`اسم ${idn.section} ${idn.sectionFem ? 'جديدة' : 'جديد'}`} />
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !fresh.trim()}><Plus size={14} /> إضافة</button>
        </form>
        {!cats.length && <div className="chips">{quick.map((q) => <button key={q} className="chip" type="button" onClick={() => save(null, q)}>+ {q}</button>)}</div>}
      </div>
    </Modal>
  );
}

// ---------- الرابط والرمز ----------
function SharePanel({ url, line, title, what }: { url: string; line: string; title: string; what: string }) {
  const { business } = useBusiness();
  const toast = useToast();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current?.getContext('2d'); if (c) drawQr(c, qrMatrix(url), 0, 0, 220); }, [url]);
  const biz = { name: business.name, brand_color: business.brand_color };
  return (
    <section className="card cat-share">
      <canvas ref={ref} width={220} height={220} role="img" aria-label="رمز QR لصفحة الزبائن" />
      <div className="cat-share-text">
        <h3>{title}</h3>
        <p className="muted small">يفتح هذا الرابط {what} لدى زبائنك. أي تعديل هنا يصلهم فوراً.</p>
        <div className="copy-row"><code>{url}</code>
          <button className="icon-btn icon-btn-sm" type="button" aria-label="نسخ الرابط" onClick={async () => { try { await navigator.clipboard.writeText(url); toast('نُسخ الرابط'); } catch { toast('انسخ الرابط يدوياً', true); } }}><Copy size={15} /></button></div>
        <div className="row row-start">
          <a className="btn btn-primary btn-sm" href={url} target="_blank" rel="noopener"><ExternalLink size={14} /> فتح</a>
          <button className="btn btn-sm" type="button" onClick={async () => downloadCanvas(await qrCard(biz, url, { line }), `qr-${business.slug}.png`)}><Download size={14} /> تنزيل الرمز</button>
          <button className="btn btn-sm" type="button" onClick={async () => { const cv = await qrCard(biz, url, { line }); await printCards([cv, cv, cv, cv]); }}><Printer size={14} /> طباعة 4 بطاقات</button>
        </div>
      </div>
    </section>
  );
}

export default function Catalog() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<MenuData | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [fcat, setFcat] = useState('all');
  const [modal, setModal] = useState<null | { k: 'item'; item: Item | null } | { k: 'status'; ids: number[]; title: string } | { k: 'cats' } | { k: 'import' } | { k: 'bulkOut' } | { k: 'round' }>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('menu_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setRoundStep((d as MenuData).round);
    setError(''); setData(d as MenuData);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);
  useCafeChanges(business.id, load);

  const url = `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(business.slug)}`;
  const idn = identityOf(business.kind);
  const quick = idn.quick;
  const catName = (id: number) => data?.categories.find((c) => c.id === id)?.name ?? '—';

  const ordered = useMemo(() => {
    if (!data) return [];
    const rank = new Map(data.categories.map((c, n) => [c.id, n]));
    return data.items.map((it, n) => ({ it, n })).sort((a, b) => (rank.get(a.it.category_id) ?? 0) - (rank.get(b.it.category_id) ?? 0) || a.n - b.n).map((x) => x.it);
  }, [data]);
  useEffect(() => { if (data && fcat !== 'all' && !data.categories.some((c) => String(c.id) === fcat)) setFcat('all'); }, [data, fcat]);

  async function move(kind: 'cat' | 'item', id: number, dir: number) {
    if (!data) return;
    const list = kind === 'cat' ? data.categories : data.items.filter((i) => i.category_id === data.items.find((x) => x.id === id)!.category_id);
    const from = list.findIndex((x) => x.id === id), to = Math.max(0, Math.min(list.length - 1, from + dir));
    if (to === from) return;
    const ids = list.map((x) => x.id);
    ids.splice(to, 0, ...ids.splice(from, 1));   // dir = ±1 خطوة، أو ±Infinity إلى الأول أو الآخر
    // نعرض الترتيب الجديد فوراً، ثم نحفظه
    setData(kind === 'cat'
      ? { ...data, categories: ids.map((x) => data.categories.find((c) => c.id === x)!) }
      : { ...data, items: [...data.items.filter((i) => !ids.includes(i.id)), ...ids.map((x) => data.items.find((i) => i.id === x)!)] });
    const { error: e } = await sb.rpc('menu_reorder', { p_cafe: business.id, p_kind: kind, p_ids: ids });
    if (e) { toast(errText(e), true); load(); }
  }
  /** ترتيب المتشابه: داخل كل قسم (أو القسم المختار) تتجاور الأصناف التي تشترك في مكوناتها أو في اسمها */
  async function arrangeSimilar() {
    if (!data) return;
    const cats = data.categories.filter((c) => fcat === 'all' || String(c.id) === fcat);
    if (!await dialogs.confirm(`ترتيب ${idn.items} ${fcat === 'all' ? `في كل ${idn.sections}` : `في «${catName(Number(fcat))}»`} حسب التشابه؟ تتجاور ${idn.items} التي تشترك في مكوناتها (من المقادير)، وما ليس له مقادير يُرتَّب حسب اسمه. يمكنك تعديل أي مكان بالأسهم بعدها.`, { ok: 'ترتيب' })) return;
    // المقادير إن وُجدت (أداة «المقادير والكلفة»)؛ وإلا نكتفي بالأسماء
    const recipes = new Map<number, number[]>();
    const { data: inv } = await sb.rpc('inv_admin', { p_cafe: business.id });
    for (const it of ((inv as { items?: Array<{ id: number; recipe: Array<{ material_id: number }> }> } | null)?.items || [])) recipes.set(it.id, it.recipe.map((r) => r.material_id));
    let changed = 0;
    for (const c of cats) {
      const list = data.items.filter((i) => i.category_id === c.id);
      if (list.length < 3) continue;
      const ids = similarOrder(list, recipes);
      if (ids.every((x, n) => x === list[n].id)) continue;
      const { error: e } = await sb.rpc('menu_reorder', { p_cafe: business.id, p_kind: 'item', p_ids: ids });
      if (e) { toast(errText(e), true); load(); return; }
      changed++;
    }
    toast(changed ? `رُتّب ${fmtNum(changed)} ${changed === 1 ? idn.section : idn.sections} حسب التشابه` : 'الترتيب الحالي مناسب، لم يتغير شيء');
    load();
  }
  async function del(it: Item) {
    if (!await dialogs.confirm(`حذف «${it.name}»؟`, { ok: 'حذف' })) return;
    const { data: path, error: e } = await sb.rpc('menu_delete_item', { p_cafe: business.id, p_id: it.id });
    if (e) { toast(errText(e), true); return; }
    await removeImages([path as string]);
    toast(`حُذف «${it.name}»`); load();
  }
  async function quickCat(name: string) {
    const { error: e } = await sb.rpc('menu_save_category', { p_cafe: business.id, p_id: null, p_name: name });
    if (e) toast(errText(e), true); else { toast(`أُضيف «${name}»`); load(); }
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const edit = data.can_edit;
  const term = q.trim().toLowerCase();
  const shown = ordered.filter((it) => (fcat === 'all' || String(it.category_id) === fcat) && (!term || `${it.name} ${it.name_en || ''} ${it.description || ''} ${it.barcode || ''}`.toLowerCase().includes(term)));
  const nOut = data.items.filter((i) => !i.available).length;

  return (
    <div>
      <PageHead title={`إدارة ${profile.catalog}`} sub={edit ? `أضف ${idn.sections} و${idn.items} وأسعارها${idn.image !== 'none' ? ' وصورها' : ''}.${idn.page ? ' ما تغيّره يظهر للزبائن فوراً.' : ''}` : `يمكنك تغيير حالة ${idn.items} («${idn.status.sold_out.label}» أو «${idn.status.available.label}»). تعديل الأسعار والإضافة من صلاحية المالك أو المدير.`}>
        {edit && <button className="btn" type="button" onClick={() => setModal({ k: 'cats' })}><FolderTree size={16} /> {the(idn.sections)}</button>}
        {edit && <button className="btn" type="button" onClick={() => setModal({ k: 'import' })} title="أضف أو حدّث عدداً كبيراً دفعة واحدة من ملف Excel"><FileSpreadsheet size={16} /> استيراد من Excel</button>}
        {edit && profile.dineIn && data.items.length > 0 && <button className="btn" type="button" onClick={() => setModal({ k: 'bulkOut' })} title="اضبط سعر السفري والكاونتر لكل الأصناف أو لقسم دفعة واحدة"><Tags size={16} /> سعر السفري دفعة واحدة</button>}
        {edit && data.items.length > 0 && <button className="btn" type="button" onClick={() => setModal({ k: 'round' })} title="قرّب كل الأسعار لأقرب 5 أو 10"><Ratio size={16} /> تقريب الأسعار</button>}
        {edit && data.items.length > 2 && <button className="btn" type="button" onClick={arrangeSimilar} title="تجاور الأصناف المتشابهة في مكوناتها"><Combine size={16} /> ترتيب المتشابه</button>}
        {edit && <button className="btn btn-primary" type="button" disabled={!data.categories.length} onClick={() => setModal({ k: 'item', item: null })}><Plus size={16} /> {idn.newItem}</button>}
      </PageHead>

      {idn.page && <SharePanel url={url} what={idn.page.name} title={profile.dineIn ? 'الرمز العام (للباب أو الكاونتر)' : idn.page.title} line={idn.page.line} />}

      {!data.categories.length ? (
        <StateBox title={`${profile.catalog} فارغ بعد`}>
          <p>{edit ? idn.empty : `لم يُضف صاحب العمل ${idn.items} بعد.`}</p>
          {edit && <div className="chips">{quick.map((x) => <button key={x} className="chip" type="button" onClick={() => quickCat(x)}>+ {x}</button>)}</div>}
          {edit && <button className="btn" type="button" onClick={() => setModal({ k: 'import' })}><FileSpreadsheet size={16} /> أو استورد {idn.items}ك كلها من ملف Excel</button>}
        </StateBox>
      ) : (
        <section className="section">
          <div className="filters">
            <label className="search"><Search size={16} /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ابحث عن ${idn.item}…`} aria-label={`بحث عن ${idn.item}`} /></label>
            <select className="input" value={fcat} onChange={(e) => setFcat(e.target.value)} aria-label={idn.section}>
              <option value="all">كل {idn.sections}</option>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {fcat !== 'all' && !term && shown.length > 0 && (
              <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'status', ids: shown.map((i) => i.id), title: `حالة كل ما في «${catName(Number(fcat))}»` })}>حالة كل ما في {the(idn.section)}</button>
            )}
          </div>
          <p className="muted small" style={{ marginBottom: 12 }}>
            {fmtNum(data.categories.length)} {data.categories.length === 1 ? idn.section : idn.sections} · {fmtNum(data.items.length)} {data.items.length === 1 ? idn.item : idn.items}{nOut ? ` · ${fmtNum(nOut)} ${idn.status.sold_out.label}` : ''}
          </p>
          {!shown.length ? (
            <p className="empty">{data.items.length ? 'لا توجد نتائج' : edit ? `لا توجد ${idn.items} بعد. اضغط «${idn.newItem}».` : `لا توجد ${idn.items} بعد.`}</p>
          ) : (
            <div className="card-grid">
              {shown.map((it) => {
                const sib = data.items.filter((x) => x.category_id === it.category_id);
                const k = sib.findIndex((x) => x.id === it.id);
                const s = statusOf(it);
                return (
                  <article key={it.id} className={`card item-card${it.available ? '' : ' is-off'}`}>
                    <div className="item-media">
                      {idn.image !== 'none' && <span className="item-thumb">{it.image_path ? <img src={mediaUrl(it.image_path)} alt="" loading="lazy" /> : <Camera size={22} aria-hidden="true" />}</span>}
                      <div className="item-text">
                        <header><b>{it.name}</b><span className={`badge ${BADGE[s]}`}>{s === 'custom' ? it.off_label : idn.status[s].label}</span></header>
                        <p className="muted small">{catName(it.category_id)}</p>
                        {it.name_en && <p className="small muted item-en" dir="ltr" lang="en">{it.name_en}</p>}
                        {it.description && <p className="small item-desc">{it.description}</p>}
                      </div>
                    </div>
                    <p className="money item-price">
                      {it.offer_price != null ? <>{fmtPrice(it.offer_price)} <s className="muted">{fmtNum(it.price)}</s> <span className="badge is-gold">عرض</span></> : fmtPrice(it.price)}
                      {it.usd != null && <span className="badge" title="مسعّر بالدولار">{Number(it.usd)}$</span>}
                    </p>
                    {it.price_out != null && <p className="small muted item-out">السفري والكاونتر: <b className="num">{fmtPrice(it.offer_out ?? it.price_out)}</b></p>}
                    <footer className="row row-start">
                      <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'status', ids: [it.id], title: `حالة «${it.name}»` })}>الحالة</button>
                      {edit && <>
                        <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'item', item: it })}><Pencil size={14} /> تعديل</button>
                        <button className="icon-btn icon-btn-sm is-danger" type="button" aria-label={`حذف ${it.name}`} onClick={() => del(it)}><Trash2 size={15} /></button>
                        <span className="spacer" />
                        <span className="num muted small" title="المكان في القسم">{fmtNum(k + 1)}/{fmtNum(sib.length)}</span>
                        <button className="icon-btn icon-btn-sm" type="button" disabled={k === 0} aria-label="إلى أول القسم" title="إلى أول القسم" onClick={() => move('item', it.id, -Infinity)}><ChevronsUp size={15} /></button>
                        <button className="icon-btn icon-btn-sm" type="button" disabled={k === 0} aria-label="إلى الأعلى في القسم" onClick={() => move('item', it.id, -1)}><ArrowUp size={15} /></button>
                        <button className="icon-btn icon-btn-sm" type="button" disabled={k === sib.length - 1} aria-label="إلى الأسفل في القسم" onClick={() => move('item', it.id, 1)}><ArrowDown size={15} /></button>
                        <button className="icon-btn icon-btn-sm" type="button" disabled={k === sib.length - 1} aria-label="إلى آخر القسم" title="إلى آخر القسم" onClick={() => move('item', it.id, Infinity)}><ChevronsDown size={15} /></button>
                      </>}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {modal?.k === 'item' && (
        <ItemForm item={modal.item} cats={data.categories} rate={data.rate != null ? Number(data.rate) : null} defCat={fcat !== 'all' ? fcat : data.categories.length === 1 ? String(data.categories[0].id) : ''}
          onClose={() => setModal(null)} onSaved={(n) => { setModal(null); toast(modal.item ? 'حُفظ التعديل' : `أُضيف «${n}»`); load(); }} />
      )}
      {modal?.k === 'status' && (
        <StatusForm items={data.items.filter((i) => modal.ids.includes(i.id))} title={modal.title} onClose={() => setModal(null)}
          onDone={(s, l) => { setModal(null); toast(`${modal.ids.length > 1 ? `${fmtNum(modal.ids.length)} ${idn.items}` : the(idn.item)}: ${s === 'custom' ? l : idn.status[s].label}`); load(); }} />
      )}
      {modal?.k === 'import' && <ImportDialog cats={data.categories} items={data.items} onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'round' && <RoundDialog items={data.items} rate={data.rate != null ? Number(data.rate) : null} onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'bulkOut' && <BulkOutDialog cats={data.categories} items={data.items} defCat={fcat} rate={data.rate != null ? Number(data.rate) : null} onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'round' && <RoundDialog items={data.items} rate={data.rate != null ? Number(data.rate) : null} onClose={() => setModal(null)} onDone={load} />}
      {modal?.k === 'cats' && <CatsDialog data={data} quick={quick} onClose={() => setModal(null)} reload={load} move={(kind, id, dir) => move(kind, id, dir)} />}
    </div>
  );
}
