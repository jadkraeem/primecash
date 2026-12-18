// =========================================================
// «إعدادات الطباعة»:
// - شكل الفاتورة وعباراتها (للمالك والمدير): يصل إلى كل أجهزة النشاط (print_settings_save).
// - قياس الورق والطباعة التلقائية: لهذا الجهاز فقط (لأن الطابعة موصولة به).
// - أداة الطباعة المباشرة دون نافذة (ويندوز).
// =========================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer as PrinterIcon, RotateCcw, Save } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import {
  LIMITS, PAPER_DEFAULT, RECEIPT_MAX, RECEIPT_STYLES, autoPrintOn, cleanPaper, getPaper, kitchenTpl, loadPrintSettings,
  measureThermal, previewThermal, printThermal, receiptDefault, receiptDesign, receiptTpl, RECEIPT_DISC, sampleOrder, setAutoPrint, setPaper,
  type Paper, type PaperKind, type PrintSettings, type ReceiptDesign,
} from '../lib/print';
import { identityOf } from '../business/identity';
import { useBusiness } from '../session/session';
import { PageHead, Seg } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { can } from '../lib/perms';

const KINDS: Record<'kitchen' | 'invoice', string> = { kitchen: 'ورقة المطبخ', invoice: 'الفاتورة' };
const FIELDS: Record<keyof PaperKind, string> = { font: 'حجم الخط ٪', min: 'أقل طول للورقة (ملم)', extra: 'فراغ في آخر الورقة (ملم)' };
const FLAGS: Array<[keyof ReceiptDesign, string]> = [['cup', 'رمز النشاط بجانب الاسم'], ['price', 'عمود سعر الوحدة'], ['count', 'عدد القطع'], ['totalDark', 'الإجمالي بخلفية سوداء']];

function Preview({ tpl, paper }: { tpl: string; paper: Paper }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) previewThermal(tpl, paper, ref.current); }, [tpl, paper]);
  return <div ref={ref} data-preview-id="receipt" className="rc-preview-box" />;
}

export default function Printer() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const boss = can(business, 'print');
  const [st, setSt] = useState<PrintSettings | null>(null);
  const [error, setError] = useState('');
  const [design, setDesign] = useState<ReceiptDesign>(() => receiptDefault(business.kind));
  const [paper, setPaperState] = useState<Paper>(getPaper());
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [auto, setAuto] = useState(autoPrintOn());
  const [busy, setBusy] = useState(false);
  const [derr, setDerr] = useState('');

  useEffect(() => {
    loadPrintSettings(business.id, true).then((s) => { setSt(s); setDesign(receiptDesign(s.receipt, s.kind)); }).catch((e) => setError(errText(e)));
  }, [business.id]);

  // القيم المكتوبة تُقرأ كما هي، وتُقصّ إلى حدودها عند الحفظ والقياس
  const draft = useMemo(() => cleanPaper({
    width: paper.width,
    kitchen: Object.fromEntries((Object.keys(FIELDS) as Array<keyof PaperKind>).map((f) => [f, raw[`kitchen_${f}`] ?? paper.kitchen[f]])) as unknown as PaperKind,
    invoice: Object.fromEntries((Object.keys(FIELDS) as Array<keyof PaperKind>).map((f) => [f, raw[`invoice_${f}`] ?? paper.invoice[f]])) as unknown as PaperKind,
  }), [paper, raw]);
  const sample = useMemo(() => sampleOrder(business.kind), [business.kind]);
  const id = identityOf(business.kind).receipt;
  // ورقة المطبخ والطباعة التلقائية لها فقط من له مطبخ وطاولات
  const kinds = (Object.keys(KINDS) as Array<'kitchen' | 'invoice'>).filter((k) => k === 'invoice' || profile.dineIn);
  const tplOf = (k: 'kitchen' | 'invoice') => (k === 'kitchen' ? kitchenTpl(sample) : receiptTpl(sample, st ? { cafe: st.cafe, receipt: design, kind: st.kind } : null));

  if (error) return <StateBox title="تعذّر التحميل"><p>{error}</p></StateBox>;
  if (!st) return <Spinner />;

  async function saveDesign() {
    setDerr(''); setBusy(true);
    const { error: e } = await sb.rpc('print_settings_save', { p_cafe: business.id, p_receipt: design });
    setBusy(false);
    if (e) { setDerr(errText(e)); return; }
    setSt({ ...st!, receipt: design });
    toast('حُفظ شكل الفاتورة');
  }
  function savePaper(p: Paper, msg: string) {
    if (setPaper(p)) toast(msg); else toast('تعذّر الحفظ على هذا الجهاز.', true);
    setPaperState(getPaper()); setRaw({});
  }
  const text = (k: keyof typeof RECEIPT_MAX, label: string, ph = '', rows = 0) => (
    <label className="field" key={k}><span>{label}</span>
      {rows ? <textarea className="input textarea" rows={rows} maxLength={RECEIPT_MAX[k]} value={design[k] as string} placeholder={ph} onChange={(e) => setDesign({ ...design, [k]: e.target.value })} />
        : <input className="input" maxLength={RECEIPT_MAX[k]} value={design[k] as string} placeholder={ph} dir={k === 'phone' ? 'ltr' : undefined} inputMode={k === 'phone' ? 'tel' : undefined} onChange={(e) => setDesign({ ...design, [k]: e.target.value })} />}
    </label>
  );

  return (
    <div>
      <PageHead title="إعدادات الطباعة" sub="شكل الفاتورة للنشاط كله، وقياس الورق لهذا الجهاز." />
      {boss && (
        <section className="card rc-design">
          <div className="form">
            <h3>شكل الفاتورة وعبارة النهاية</h3>
            <p className="muted small">تُحفظ للنشاط كله وتصل إلى كل أجهزة الكاشير.</p>
            <div className="field"><span>الشكل</span><Seg label="شكل الفاتورة" value={design.style} onChange={(s) => setDesign({ ...design, style: s })} options={Object.entries(RECEIPT_STYLES) as Array<[ReceiptDesign['style'], string]>} /></div>
            {text('title', 'الاسم في الأعلى', st.cafe)}
            <label className="field"><span>حجم الاسم</span>
              <select className="input" value={design.titleSize} onChange={(e) => setDesign({ ...design, titleSize: e.target.value as ReceiptDesign['titleSize'] })}><option value="normal">عادي</option><option value="big">كبير</option></select></label>
            {text('address', 'العنوان (اختياري)', 'مثلاً: دمشق، المزة')}
            {text('phone', `رقم ${profile.place} (اختياري)`, '+963 ...')}
            {text('header', 'عبارة تحت الاسم (اختياري)', 'مثلاً: أهلاً وسهلاً', 2)}
            {text('footer', 'عبارة النهاية', '', 2)}
            {text('footer2', 'سطر صغير تحتها (اختياري)', 'مثلاً: تابعونا على إنستغرام', 2)}
            <label className="field"><span>السعر بعد الخصم</span>
              <select className="input" value={design.disc} onChange={(e) => setDesign({ ...design, disc: e.target.value as ReceiptDesign['disc'] })}>{Object.entries(RECEIPT_DISC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <div className="field"><span>ما يظهر في الفاتورة</span>
              <div className="rc-flags">{FLAGS.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={design[k] as boolean} onChange={(e) => setDesign({ ...design, [k]: e.target.checked })} /> {k === 'count' ? id.countLabel : l}</label>)}</div></div>
            {derr && <p className="form-error" role="alert">{derr}</p>}
            <div className="row row-start">
              <button className="btn btn-primary" type="button" disabled={busy} onClick={saveDesign}><Save size={16} /> حفظ شكل الفاتورة</button>
              <button className="btn" type="button" onClick={() => printThermal(tplOf('invoice'))}><PrinterIcon size={16} /> اطبع تجربة</button>
              <button className="btn btn-ghost" type="button" onClick={() => { setDesign(receiptDefault(business.kind)); toast('عاد الشكل الأصلي في المعاينة. اضغط «حفظ» لتثبيته.'); }}><RotateCcw size={16} /> استعادة الأصل</button>
            </div>
          </div>
          <div className="rc-preview"><small className="muted">معاينة</small><Preview tpl={tplOf('invoice')} paper={draft} /></div>
        </section>
      )}

      {profile.dineIn && <section className="section">
        <h3>الطباعة التلقائية</h3>
        <label className="switch-row narrow"><input type="checkbox" checked={auto} onChange={(e) => { setAutoPrint(e.target.checked); setAuto(e.target.checked); toast(e.target.checked ? 'الطباعة التلقائية مفعّلة على هذا الجهاز' : 'أُوقفت الطباعة التلقائية على هذا الجهاز'); }} />
          <span><b>اطبع ورقة المطبخ تلقائياً لكل طلب جديد</b><small className="muted">تعمل على هذا الجهاز فقط عندما تكون شاشة الطلبات أو المطبخ مفتوحة. فعّلها على جهاز واحد فقط (الموصول بالطابعة) كي لا تُطبع الورقة مرتين.</small></span></label>
      </section>}

      <section className="section narrow">
        <h3>قياس الورق</h3>
        <p className="muted small" style={{ marginBottom: 12 }}>يُحفظ على هذا الجهاز فقط، فاضبطه على الجهاز الموصول بالطابعة.</p>
        <div className="card panel">
          <label className="field"><span>عرض ورق الطابعة</span>
            <select className="input" value={paper.width} onChange={(e) => setPaperState({ ...draft, width: Number(e.target.value) === 58 ? 58 : 80 })}>
              <option value={80}>80 ملم (العريض)</option><option value={58}>58 ملم (الضيق)</option></select></label>
        </div>
        <div className="grid-2">
          {kinds.map((k) => (
            <section key={k} className="card panel">
              <h3>{KINDS[k]}</h3>
              {(Object.keys(FIELDS) as Array<keyof PaperKind>).map((f) => (
                <label key={f} className="field"><span>{FIELDS[f]}</span>
                  <input className="input num" inputMode="numeric" dir="ltr" min={LIMITS[f][0]} max={LIMITS[f][1]} step={1}
                    value={raw[`${k}_${f}`] ?? String(paper[k][f])} onChange={(e) => setRaw({ ...raw, [`${k}_${f}`]: e.target.value })} /></label>
              ))}
              <p className="muted small">طول ورقة التجربة: <b className="num">{measureThermal(tplOf(k), draft)}</b> ملم</p>
              <button className="btn btn-sm" type="button" onClick={() => { setPaper(draft); setPaperState(getPaper()); setRaw({}); printThermal(tplOf(k)); }}><PrinterIcon size={14} /> اطبع تجربة</button>
            </section>
          ))}
        </div>
        <p className="muted small" style={{ margin: '12px 0' }}>أقصر ورقة هي عرض الورق + 1 (أي 81 ملم على ورق 80)، لأن الأقصر منها تُطبع بالعرض. في نافذة الطباعة اختر الهوامش «بلا»، وفي تعريف الطابعة في ويندوز اختر ورق اللفة المستمرة.</p>
        <div className="row row-start">
          <button className="btn btn-primary" type="button" onClick={() => savePaper(draft, 'حُفظت إعدادات الورق')}><Save size={16} /> حفظ</button>
          <button className="btn" type="button" onClick={() => savePaper(PAPER_DEFAULT, 'استُعيدت الإعدادات الأصلية')}><RotateCcw size={16} /> استعادة الأصل</button>
        </div>
      </section>

      <section className="card panel narrow">
        <h3>طباعة مباشرة دون نافذة (ويندوز)</h3>
        <p className="muted small">تجعل {profile.dineIn ? 'الفواتير وأوراق المطبخ' : 'الفواتير'} تُطبع مباشرة دون ظهور نافذة الطباعة. تُضبط مرة واحدة على الحاسوب الموصول بالطابعة، وتعمل مع التطبيق المثبّت.</p>
        <ol className="steps">
          <li>ثبّت التطبيق على الحاسوب (زر التثبيت في شريط عنوان Chrome أو Edge).</li>
          <li>نزّل الأداة: <a className="btn btn-sm" href={`${import.meta.env.BASE_URL}downloads/primecash-print.bat`} download><Download size={14} /> أداة الطباعة المباشرة</a></li>
          <li>افتح الملف الذي نزّلته (نقر مزدوج). إذا ظهر تحذير أزرق من ويندوز فاضغط «More info» ثم «Run anyway».</li>
          <li>أغلق كل نوافذ Chrome وEdge، واجعل طابعة الفواتير الطابعة الافتراضية في ويندوز.</li>
          <li>افتح التطبيق من أيقونته واطبع «تجربة» من هنا: يجب أن تُطبع دون نافذة.</li>
        </ol>
        <p className="muted small">تريد استعادة النافذة؟ <a href={`${import.meta.env.BASE_URL}downloads/primecash-print-undo.bat`} download>نزّل أداة الاستعادة</a> وشغّلها بالطريقة نفسها.</p>
      </section>
    </div>
  );
}
