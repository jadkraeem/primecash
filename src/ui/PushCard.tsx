// بطاقة «إشعارات الجوال»: تفعيل على هذا الجهاز، واختيار ما يصل، وإشعار تجربة. تُستعمل في الإعدادات وشاشة الصالة
import { useCallback, useEffect, useState } from 'react';
import { BellRing, BellOff, Download, Send, Smartphone } from 'lucide-react';
import { isInstalled, isIOS, pushDenied, pushDisable, pushEnable, pushSetKinds, pushState, pushSupported, pushTest, type PushKind } from '../lib/push';
import { errText, sb } from '../lib/supabase';
import { useToast } from './toast';
import { APK_URL, isAndroid, isNative } from '../lib/native';

export type PushOption = [PushKind, string, string];
const hourText = (h: number) => `${h % 12 || 12} ${h < 5 ? 'بعد منتصف الليل' : h < 12 ? 'صباحاً' : h < 16 ? 'ظهراً' : h < 19 ? 'عصراً' : 'مساءً'}`;

/** موعد التقرير اليومي (لكل أجهزة المستخدم)، وإرساله الآن للتجربة */
function ReportTime() {
  const toast = useToast();
  const [hour, setHour] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { sb.rpc('report_hour').then(({ data }) => { if (typeof data === 'number') setHour(data); }); }, []);
  async function change(h: number) {
    const old = hour; setHour(h);
    const { error } = await sb.rpc('report_hour', { p_hour: h });
    if (error) { setHour(old); toast(errText(error), true); } else toast(`يصلك التقرير كل يوم الساعة ${hourText(h)}`);
  }
  async function now() {
    setBusy(true);
    const { data, error } = await sb.rpc('report_now');
    setBusy(false);
    if (error) toast(errText(error), true); else toast(data ? 'أُرسل تقرير اليوم، يصلك خلال ثوانٍ' : 'لا توجد حركة اليوم بعد، ولذلك لا يوجد تقرير.');
  }
  if (hour === null) return null;
  return (
    <div className="push-time">
      <label className="field field-inline"><span>موعد التقرير</span><select className="input input-sm" value={hour} onChange={(e) => change(Number(e.target.value))}>{Array.from({ length: 24 }, (_, i) => (i + 18) % 24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}</select></label>
      <button className="btn btn-sm" type="button" disabled={busy} onClick={now}>أرسله الآن</button>
    </div>
  );
}

/** من متصفح أندرويد: تطبيق برايم كاش الشامل، إشعاراته تصل فوراً ودون تأخير */
function ApkOffer() {
  if (!isAndroid() || isNative()) return null;
  return (
    <div className="apk-offer">
      <Smartphone size={20} aria-hidden />
      <p className="small"><b>تطبيق برايم كاش لأندرويد</b> تصل فيه الإشعارات فوراً ودون تأخير. بعد التنزيل افتح الملف واختر «تثبيت».</p>
      <a className="btn btn-primary btn-sm" href={APK_URL} rel="noopener"><Download size={16} aria-hidden /> تنزيل</a>
    </div>
  );
}

export function PushPanel(p: { options: PushOption[]; locked?: boolean }) {
  return <><PushPanelBody {...p} /><ApkOffer /></>;
}

function PushPanelBody({ options, locked = false }: { options: PushOption[]; locked?: boolean }) {
  const toast = useToast();
  const all = options.map(([k]) => k);
  const [on, setOn] = useState<PushKind[] | null | 'wait'>('wait');
  const [denied, setDenied] = useState(pushDenied);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(() => { pushState().then(setOn, () => setOn(null)); }, []);
  useEffect(() => { load(); }, [load]);

  async function run(f: () => Promise<unknown>, done: () => void) {
    setBusy(true); setErr('');
    try { await f(); done(); } catch (e) { const m = (e as Error).message; if (m === 'denied') setDenied(true); else setErr(m); } finally { setBusy(false); }
  }

  if (!pushSupported()) {
    return isIOS() && !isInstalled()
      ? <div className="push-how"><p>على الآيفون والآيباد تعمل الإشعارات بعد تثبيت البرنامج:</p><ol className="steps"><li>افتح هذه الصفحة في Safari، واضغط زر المشاركة.</li><li>اختر «إضافة إلى الشاشة الرئيسية».</li><li>افتح البرنامج من أيقونته الجديدة، ثم ارجع إلى هنا واضغط «تفعيل».</li></ol><p className="muted small">يلزم iOS 16.4 أو أحدث.</p></div>
      : <p className="muted">هذا المتصفح لا يدعم الإشعارات. جرّب Chrome أو Edge أو Safari بآخر إصدار.</p>;
  }
  if (denied) return <p className="banner is-warn">الإشعارات محظورة في هذا المتصفح. اسمح بها من إعدادات الموقع (أيقونة القفل بجانب العنوان) أو من إعدادات الإشعارات في الجوال، ثم أعد فتح البرنامج.</p>;
  if (on === 'wait') return <p className="muted">جارٍ التحميل…</p>;
  if (!on) {
    return (
      <>
        <p className="muted small">تصلك على هذا الجهاز حتى والبرنامج مغلق والشاشة مقفلة: {options.map(([, l]) => l).join('، ')}.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row row-start"><button className="btn btn-primary" type="button" disabled={busy} onClick={() => run(() => pushEnable(all), () => { setOn(all); toast('فُعّلت الإشعارات على هذا الجهاز ✓'); })}><BellRing size={16} /> {busy ? 'جارٍ التفعيل…' : 'تفعيل الإشعارات'}</button></div>
      </>
    );
  }
  return (
    <>
      <div className="push-kinds">
        {options.map(([k, l, hint]) => (
          <label key={k} className="switch-row"><input type="checkbox" checked={on.includes(k)} disabled={busy || locked} onChange={(e) => { const next = e.target.checked ? [...on, k] : on.filter((x) => x !== k); run(() => pushSetKinds(next), () => setOn(next)); }} />
            <span><b>{l}</b><small className="muted">{hint}</small></span></label>
        ))}
        {on.includes('report') && <ReportTime />}
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="row row-start">
        <button className="btn btn-sm" type="button" disabled={busy} onClick={() => run(pushTest, () => toast('أُرسل إشعار تجربة، يصلك خلال ثوانٍ'))}><Send size={15} /> إشعار تجربة</button>
        {!locked && <button className="btn btn-sm btn-ghost" type="button" disabled={busy} onClick={() => run(pushDisable, () => { setOn(null); toast('أُوقفت الإشعارات على هذا الجهاز'); })}><BellOff size={15} /> إيقاف على هذا الجهاز</button>}
      </div>
      <details className="push-tips">
        <summary>لا تصل الإشعارات أحياناً؟</summary>
        <ul className="small">
          <li>لا تسجّل الخروج: الخروج يوقف الإشعارات على هذا الجهاز.</li>
          <li>الكاشير الذي يعمل كرسوناً أيضاً: يثبّت «تطبيق الموظفين» ويدخل فيه برمز الموظف، ويبقى مسجّلاً في برايم كاش. لكل تطبيق إشعاراته.</li>
          <li>أندرويد: من إعدادات الجوال ← التطبيقات ← Chrome (والتطبيق المثبّت): اسمح بالإشعارات، واجعل البطارية «بلا قيود».</li>
          <li>آيفون: افتح البرنامج من أيقونته على الشاشة الرئيسية، لا من Safari، وأوقف «التركيز» أو اسمح للتطبيق فيه.</li>
          <li>اضغط «إشعار تجربة» بعد أي تغيير للتأكد.</li>
        </ul>
      </details>
    </>
  );
}
