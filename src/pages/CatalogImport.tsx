// =========================================================
// استيراد الأصناف من ملف Excel (pv_0089): ملف ← معاينة تُظهر الجديد والموجود والأخطاء ← استيراد على دفعات.
// «تنزيل ملف الأصناف» يعطي ملفاً بالأصناف الحالية (أو عناوين الأعمدة فقط)، فيُعدَّل في Excel ثم يُستورد.
// الفحص النهائي والحفظ في القاعدة (menu_import): نفس شروط إضافة الصنف يدوياً وحد الأصناف.
// =========================================================
import { useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum, fmtPrice, parseNumber } from '../lib/format';
import { readSheet, writeXlsx } from '../lib/sheet';
import { identityOf, the } from '../business/identity';
import { profileOf } from '../business/profiles';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';

interface Cat { id: number; name: string }
interface Item { id: number; category_id: number; name: string; description: string | null; price: number; price_out?: number | null; barcode?: string | null }
type Field = 'category' | 'name' | 'price' | 'price_out' | 'description' | 'barcode';
interface Row { row: number; category: string; name: string; price: number | null; price_out: number | null; description: string; barcode: string; error: string; exists: boolean; newCat: boolean }
interface Result { added: number; updated: number; categories: number; skipped: Array<{ row: number; name: string; reason: string }> }

const BATCH = 400;
// تطبيع للمقارنة: بلا تشكيل، والهمزات ألف، والتاء المربوطة هاء
const norm = (s: string) => s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();   // كما تطابق القاعدة
const ALIASES: Array<[Field, string[]]> = [
  ['price_out', ['سعر السفري', 'السفري', 'سعر التيك اواي', 'takeaway', 'price out', 'price_out']],
  ['category', ['القسم', 'قسم', 'الفئه', 'فئه', 'التصنيف', 'تصنيف', 'category', 'section', 'group']],
  ['barcode', ['الباركود', 'باركود', 'الرمز', 'barcode', 'code', 'sku']],
  ['description', ['الوصف', 'وصف', 'ملاحظه', 'description', 'details']],
  ['price', ['السعر', 'سعر', 'سعر البيع', 'price']],
  ['name', ['الاسم', 'اسم', 'الصنف', 'اسم الصنف', 'المنتج', 'اسم المنتج', 'الماده', 'اسم الماده', 'name', 'item', 'product']],
];
const DEFAULT_ORDER: Field[] = ['category', 'name', 'price', 'price_out', 'description', 'barcode'];

function mapHeader(cells: string[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {};
  cells.forEach((c, i) => {
    const n = norm(c || '');
    if (!n) return;
    const hit = ALIASES.find(([f, al]) => map[f] === undefined && al.some((a) => n === norm(a)))
      || ALIASES.find(([f, al]) => map[f] === undefined && al.some((a) => norm(a).length > 2 && n.includes(norm(a))));
    if (hit) map[hit[0]] = i;
  });
  return map;
}

export function ImportDialog({ cats, items, onClose, onDone }: { cats: Cat[]; items: Item[]; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const idn = identityOf(business.kind);
  const dine = profileOf(business.kind).dineIn;
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [update, setUpdate] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const heads: Array<[Field, string]> = [
    ['category', the(idn.section)], ['name', `اسم ${the(idn.item)}`], ['price', 'السعر'],
    ...(dine ? [['price_out', 'سعر السفري (اختياري)'] as [Field, string]] : []),
    ['description', 'الوصف (اختياري)'],
    ...(idn.barcode ? [['barcode', 'الباركود (اختياري)'] as [Field, string]] : []),
  ];

  function downloadTemplate() {
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    const data = items.map((it) => heads.map(([f]) => {
      const v = f === 'category' ? catName.get(it.category_id) : f === 'price_out' ? it.price_out : f === 'description' ? it.description : f === 'barcode' ? it.barcode : it[f];
      return v == null ? '' : String(v);
    }));
    const url = URL.createObjectURL(writeXlsx([heads.map(([, l]) => l), ...data], idn.items));
    const a = document.createElement('a');
    a.href = url; a.download = `${idn.items}-${business.slug || 'primecash'}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function pick(f: File | undefined) {
    if (!f) return;
    setErr(''); setRows(null); setResult(null); setFile(f.name);
    if (f.size > 5 * 1024 * 1024) { setErr('الملف كبير جداً (5 ميغابايت كحد أعلى).'); return; }
    try {
      const grid = (await readSheet(f)).filter((r) => r.some((c) => c));
      if (!grid.length) { setErr('الملف فارغ.'); return; }
      // سطر العناوين بين أول 5 أسطر، وإلا فالترتيب الافتراضي للأعمدة
      let start = 0, map: Partial<Record<Field, number>> = {};
      for (let i = 0; i < Math.min(5, grid.length); i++) {
        const m = mapHeader(grid[i]);
        if (m.name !== undefined && m.price !== undefined) { map = m; start = i + 1; break; }
      }
      if (start === 0) DEFAULT_ORDER.filter((f2) => heads.some(([h]) => h === f2)).forEach((f2, i) => { map[f2] = i; });
      const catSet = new Set(cats.map((c) => c.name.trim().toLowerCase()));
      const byCat = new Map(cats.map((c) => [c.name.trim().toLowerCase(), c.id]));
      const codes = new Set(items.map((i) => i.barcode).filter(Boolean));
      const seen = new Set<string>();
      let lastCat = '';
      const out: Row[] = [];
      grid.slice(start).forEach((r, i) => {
        const get = (f2: Field) => (map[f2] !== undefined ? String(r[map[f2]!] ?? '').trim() : '');
        const category = get('category') || lastCat;   // خلية القسم الفارغة = قسم السطر السابق (خلايا مدموجة)
        if (category) lastCat = category;
        const name = get('name'), rawPrice = get('price'), rawOut = get('price_out');
        if (!name && !rawPrice) return;
        const price = parseNumber(rawPrice.replace(/\.0+$/, ''));
        const out2 = rawOut ? parseNumber(rawOut.replace(/\.0+$/, '')) : null;
        const barcode = get('barcode');
        const key = `${category.toLowerCase()}|${name.toLowerCase()}`;
        const error = !category ? `${the(idn.section)} فارغ` : !name ? 'الاسم فارغ' : name.length > 80 ? 'الاسم طويل (80 حرفاً كحد أعلى)'
          : price === null ? 'السعر غير صالح (أرقام فقط)' : rawOut && out2 === null ? 'سعر السفري غير صالح' : seen.has(key) ? 'مكرر في الملف' : '';
        seen.add(key);
        const catId = byCat.get(category.trim().toLowerCase());
        const exists = (!!barcode && codes.has(barcode)) || (catId !== undefined && items.some((x) => x.category_id === catId && same(x.name, name)));
        out.push({ row: start + i + 1, category, name, price, price_out: out2, description: get('description'), barcode, error, exists, newCat: !catSet.has(category.trim().toLowerCase()) });
      });
      if (!out.length) { setErr('لم نجد صفوفاً فيها أسماء وأسعار.'); return; }
      setRows(out);
    } catch (e) { setErr((e as Error).message || 'تعذّرت قراءة الملف.'); }
  }

  const stats = useMemo(() => {
    const ok = (rows || []).filter((r) => !r.error);
    return {
      ok: ok.length, bad: (rows || []).length - ok.length,
      add: ok.filter((r) => !r.exists).length, upd: ok.filter((r) => r.exists).length,
      cats: new Set(ok.filter((r) => r.newCat).map((r) => r.category.trim().toLowerCase())).size,
    };
  }, [rows]);
  const sendable = (rows || []).filter((r) => !r.error && (update || !r.exists));

  async function run() {
    setBusy(true); setErr(''); setProgress(0);
    const total: Result = { added: 0, updated: 0, categories: 0, skipped: [] };
    try {
      for (let i = 0; i < sendable.length; i += BATCH) {
        const chunk = sendable.slice(i, i + BATCH).map((r) => ({
          row: r.row, category: r.category, name: r.name, price: r.price, description: r.description || undefined,
          barcode: r.barcode || undefined, ...(r.price_out != null ? { price_out: r.price_out } : {}),
        }));
        const { data, error } = await sb.rpc('menu_import', { p_cafe: business.id, p_rows: chunk, p_update: update });
        if (error) throw new Error(errText(error));
        const d = data as Result;
        total.added += d.added; total.updated += d.updated; total.categories += d.categories; total.skipped.push(...d.skipped);
        setProgress(Math.min(sendable.length, i + BATCH));
      }
      setResult(total);
      onDone();
    } catch (e) {
      setErr(`${(e as Error).message}${total.added + total.updated ? ` — حُفظ ما سبق (${fmtNum(total.added + total.updated)})، ويمكنك إعادة الاستيراد بأمان: الموجود لا يتكرر.` : ''}`);
      if (total.added + total.updated) onDone();
    } finally { setBusy(false); }
  }

  return (
    <Modal title={`استيراد ${idn.items} من Excel`} onClose={onClose} wide>
      {result ? (
        <div className="form">
          <div className="diff-box is-ok"><CircleCheck size={18} /> تم الاستيراد</div>
          <div className="chips">
            <span className="badge is-ok">أُضيف {fmtNum(result.added)}</span>
            {result.updated > 0 && <span className="badge is-gold">حُدّث {fmtNum(result.updated)}</span>}
            {result.categories > 0 && <span className="badge">{idn.sections} جديدة: {fmtNum(result.categories)}</span>}
            {result.skipped.length > 0 && <span className="badge is-warn">لم يُستورد {fmtNum(result.skipped.length)}</span>}
          </div>
          {result.skipped.length > 0 && (
            <div className="table-wrap import-table"><table className="data">
              <thead><tr><th>السطر</th><th>الاسم</th><th>السبب</th></tr></thead>
              <tbody>{result.skipped.map((s) => <tr key={`${s.row}-${s.name}`}><td className="num">{s.row}</td><td>{s.name || '—'}</td><td>{s.reason}</td></tr>)}</tbody>
            </table></div>
          )}
          {idn.image !== 'none' && result.added > 0 && <p className="muted small">أضف الصور لاحقاً من زر التعديل على كل {idn.item}.</p>}
          <button className="btn btn-primary" type="button" onClick={onClose}>تم</button>
        </div>
      ) : (
        <div className="form">
          <ol className="import-steps muted">
            <li>نزّل ملف {idn.items} (فيه {items.length ? `${idn.items}ك الحالية` : 'عناوين الأعمدة'}) أو استعمل ملفك.</li>
            <li>أعمدة الملف: {heads.map(([, l]) => l.replace(' (اختياري)', '')).join('، ')}. الأعمدة الاختيارية يمكن تركها فارغة.</li>
            <li>إن تُركت خلية {the(idn.section)} فارغة يؤخذ {the(idn.section)} من السطر الذي فوقها.</li>
          </ol>
          <div className="row row-start">
            <button className="btn" type="button" onClick={downloadTemplate}><Download size={16} /> تنزيل ملف {idn.items}</button>
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} /> اختيار ملف</button>
            <input ref={input} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {file && <p className="muted small"><FileSpreadsheet size={14} /> {file}</p>}
          {err && <p className="form-error" role="alert">{err}</p>}

          {rows && (
            <>
              <div className="chips">
                <span className="badge is-ok">جديد: {fmtNum(stats.add)}</span>
                {stats.upd > 0 && <span className="badge is-gold">موجود: {fmtNum(stats.upd)}</span>}
                {stats.cats > 0 && <span className="badge">{idn.sections} جديدة: {fmtNum(stats.cats)}</span>}
                {stats.bad > 0 && <span className="badge is-bad">فيه خطأ: {fmtNum(stats.bad)}</span>}
              </div>
              {stats.upd > 0 && (
                <label className="switch-row">
                  <input type="checkbox" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
                  <span><b>حدّث أسعار {idn.items} الموجودة</b><small className="muted">يتغير السعر والوصف فقط، وتبقى الصورة والحالة. دون هذا الخيار يُتخطّى الموجود.</small></span>
                </label>
              )}
              <div className="table-wrap import-table"><table className="data">
                <thead><tr><th>السطر</th><th>{the(idn.section)}</th><th>الاسم</th><th>السعر</th><th>الحالة</th></tr></thead>
                <tbody>{rows.slice(0, 300).map((r) => (
                  <tr key={r.row} className={r.error ? 'is-off' : ''}>
                    <td className="num">{r.row}</td>
                    <td>{r.category || '—'}{r.newCat && !r.error && <small className="muted"> (جديد)</small>}</td>
                    <td>{r.name || '—'}</td>
                    <td className="num">{r.price != null ? fmtPrice(r.price) : '—'}</td>
                    <td>{r.error ? <span className="badge is-bad"><CircleAlert size={12} /> {r.error}</span> : r.exists ? <span className="badge is-gold">{update ? 'سيُحدَّث' : 'موجود، يُتخطّى'}</span> : <span className="badge is-ok">جديد</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {rows.length > 300 && <p className="muted small">تظهر أول 300 سطر فقط، ويُستورد الملف كله.</p>}
              <button className="btn btn-primary" type="button" disabled={busy || !sendable.length} onClick={run}>
                {busy ? `جارٍ الاستيراد… ${fmtNum(progress)} من ${fmtNum(sendable.length)}` : `استيراد ${fmtNum(sendable.length)} ${sendable.length === 1 ? idn.item : idn.items}`}
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
