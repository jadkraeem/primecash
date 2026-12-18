// =========================================================
// «النسخة الاحتياطية» (للمالك فقط): ملف واحد فيه كل بيانات النشاط (دون أسرار)،
// الآن أو تلقائياً يومياً/أسبوعياً على هذا الجهاز. المنطق في lib/backup.ts،
// والتنفيذ التلقائي عند فتح التطبيق على جهاز المالك (في الإطار العام).
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, FolderOpen, Save, Share2 } from 'lucide-react';
import { errText } from '../lib/supabase';
import { DAYS, canPickFolder, forgetFolder, getFolder, getLog, getPlan, makeBackup, nextDue, pickFolder, setPlan, type Plan } from '../lib/backup';
import { identityOf } from '../business/identity';
import { useBusiness } from '../session/session';
import { PageHead, Seg } from '../ui/kit';
import { CountList, RestoreBackup } from '../ui/RestoreBackup';
import { useToast } from '../ui/toast';

const NAMES: Record<string, string> = {
  menu_items: 'الأصناف', menu_categories: 'الأقسام', orders: 'الطلبات', order_lines: 'أسطر الطلبات', shifts: 'الورديات',
  expenses: 'المصاريف', employees: 'الموظفون', salary_payments: 'دفعات الرواتب', inv_materials: 'مواد المخزون', inv_moves: 'حركات المخزون',
  loyalty_cards: 'بطاقات الولاء', pc_customers: 'زبائن الديون', pc_suppliers: 'الموردون', table_reservations: 'الحجوزات', offers: 'العروض', cafe_events: 'الفعاليات', audit_log: 'سجل التتبع',
};
const fmtAt = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} م.ب` : `${Math.max(1, Math.round(b / 1024))} ك.ب`);

export default function Backup() {
  const { business, profile } = useBusiness();
  const idn = identityOf(business.kind);
  const toast = useToast();
  const [plan, setPlanState] = useState<Plan>(() => getPlan(business));
  const [log, setLog] = useState(() => getLog(business));
  const [dir, setDir] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ counts: Record<string, number>; file: File } | null>(null);
  const saved = getPlan(business);

  const refresh = useCallback(async () => {
    setLog(getLog(business));
    setDir(canPickFolder ? (await getFolder(business))?.name || null : null);
  }, [business]);
  useEffect(() => { refresh(); }, [refresh]);

  async function now() {
    setBusy(true);
    try {
      const r = await makeBackup(business);
      setResult({ counts: r.counts, file: new File([r.blob], r.name, { type: 'application/json' }) });
      toast(`حُفظت النسخة في ${r.where}`);
      refresh();
    } catch (e) { toast(errText(e), true); }
    setBusy(false);
  }
  async function share() {
    if (!result) return;
    try { await navigator.share({ files: [result.file], title: result.file.name }); } catch { /* أُلغيت المشاركة */ }
  }
  async function folder() {
    try { await pickFolder(business); toast('سيُحفظ في هذا المجلد'); refresh(); } catch { /* أُلغي الاختيار */ }
  }
  function setMode(mode: Plan['mode']) {
    setPlanState((p) => ({ ...p, mode }));
    if (mode === 'off') { setPlan(business, { ...getPlan(business), mode: 'off' }); toast('أُوقفت النسخة التلقائية'); }
  }
  function savePlan(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{2}:\d{2}$/.test(plan.time)) { toast('اختر الساعة.', true); return; }
    setPlan(business, { ...plan, since: new Date().toISOString() });
    toast(plan.mode === 'daily' ? `نسخة يومية الساعة ${plan.time}` : `نسخة كل ${DAYS[plan.day]} الساعة ${plan.time}`);
    refresh();
  }

  const canShare = !!result && !!navigator.canShare?.({ files: [result.file] });
  const due = saved.mode !== 'off' && nextDue(business);
  return (
    <div className="narrow">
      <PageHead title="النسخة الاحتياطية" sub={`بياناتك محفوظة دائماً على خوادمنا. النسخة الاحتياطية نسخة إضافية بين يديك: ملف واحد فيه كل بيانات ${profile.place}: ال${idn.items} و${profile.sales} والورديات والمصاريف والموظفون والرواتب وسجل التتبع.`} />
      <p className="banner">لا يحتوي الملف على أسرار (لا رموز دخول ولا روابط سرّية). احفظه في مكان آمن، ولا ترسله لأحد غير موثوق.</p>

      <section className="section card panel form">
        <h3>نسخة الآن</h3>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={now}><Download size={16} /> {busy ? 'جارٍ التجهيز…' : 'تنزيل نسخة الآن'}</button>
        {result && <>
          <p className="tone-ok">حُفظت النسخة. محتواها:</p>
          <CountList counts={result.counts} names={NAMES} />
          {canShare && <button className="btn" type="button" onClick={share}><Share2 size={16} /> مشاركة الملف (واتساب أو البريد…)</button>}
        </>}
      </section>

      <section className="section card panel form">
        <h3>مكان الحفظ</h3>
        {canPickFolder ? <>
          <p>{dir ? <>تُحفظ النسخ في المجلد <b>«{dir}»</b> على هذا الجهاز.</> : 'تُحفظ النسخ في مجلد «التنزيلات». يمكنك اختيار مجلد خاص (مثلاً داخل Google Drive أو OneDrive على الكمبيوتر) فتصل النسخة إلى السحابة وحدها.'}</p>
          <div className="row row-start">
            <button className="btn" type="button" onClick={folder}><FolderOpen size={16} /> {dir ? 'تغيير المجلد' : 'اختيار مجلد'}</button>
            {dir && <button className="btn" type="button" onClick={async () => { await forgetFolder(business); refresh(); }}>العودة إلى التنزيلات</button>}
          </div>
        </> : <p>تُحفظ النسخ في مجلد «التنزيلات» على هذا الجهاز. اختيار مجلد خاص متاح في Chrome أو Edge على الكمبيوتر.</p>}
      </section>

      <section className="section card panel">
        <form className="form" onSubmit={savePlan} noValidate>
          <h3>نسخة تلقائية على هذا الجهاز</h3>
          <Seg label="التكرار" value={plan.mode} onChange={setMode} options={[['off', 'متوقفة'], ['daily', 'يومياً'], ['weekly', 'أسبوعياً']]} />
          {plan.mode !== 'off' && (
            <div className="row row-start bk-when">
              {plan.mode === 'weekly' && <select className="input" aria-label="اليوم" value={plan.day} onChange={(e) => setPlanState({ ...plan, day: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>}
              <label className="field-inline">الساعة <input className="input num" type="time" dir="ltr" value={plan.time} onChange={(e) => setPlanState({ ...plan, time: e.target.value })} /></label>
              <button className="btn btn-primary" type="submit"><Save size={16} /> حفظ الموعد</button>
            </div>
          )}
          <p className="muted small">{saved.mode === 'off' ? 'النسخة التلقائية متوقفة.'
            : <>تعمل عندما يكون التطبيق مفتوحاً على هذا الجهاز بحساب المالك. إذا كان مغلقاً في الموعد، تُؤخذ النسخة عند فتحه.{due && <b> نسخة مستحقة الآن، وستُؤخذ خلال لحظات.</b>}</>}</p>
        </form>
      </section>

      <section className="section card panel">
        <h3>آخر النسخ على هذا الجهاز</h3>
        {log.length ? <ul className="bk-log">{log.map((x) => (
          <li key={x.at}><span>{fmtAt(x.at)}{x.auto && <> <span className="badge">تلقائية</span></>}</span><small className="muted">{x.where} · {fmtSize(x.size)}</small></li>
        ))}</ul> : <p className="muted">لم تُؤخذ أي نسخة من هذا الجهاز بعد.</p>}
      </section>

      <RestoreBackup names={NAMES} />
    </div>
  );
}
