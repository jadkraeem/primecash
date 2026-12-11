// بطاقة «إشعارات الجوال»: تفعيل على هذا الجهاز، واختيار ما يصل، وإشعار تجربة. تُستعمل في الإعدادات وشاشة الصالة
import { useCallback, useEffect, useState } from 'react';
import { BellRing, BellOff, Send } from 'lucide-react';
import { isInstalled, isIOS, pushDisable, pushEnable, pushSetKinds, pushState, pushSupported, pushTest, type PushKind } from '../lib/push';
import { useToast } from './toast';

export type PushOption = [PushKind, string, string];

export function PushPanel({ options }: { options: PushOption[] }) {
  const toast = useToast();
  const all = options.map(([k]) => k);
  const [on, setOn] = useState<PushKind[] | null | 'wait'>('wait');
  const [denied, setDenied] = useState(() => pushSupported() && Notification.permission === 'denied');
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
          <label key={k} className="switch-row"><input type="checkbox" checked={on.includes(k)} disabled={busy} onChange={(e) => { const next = e.target.checked ? [...on, k] : on.filter((x) => x !== k); run(() => pushSetKinds(next), () => setOn(next)); }} />
            <span><b>{l}</b><small className="muted">{hint}</small></span></label>
        ))}
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="row row-start">
        <button className="btn btn-sm" type="button" disabled={busy} onClick={() => run(pushTest, () => toast('أُرسل إشعار تجربة، يصلك خلال ثوانٍ'))}><Send size={15} /> إشعار تجربة</button>
        <button className="btn btn-sm btn-ghost" type="button" disabled={busy} onClick={() => run(pushDisable, () => { setOn(null); toast('أُوقفت الإشعارات على هذا الجهاز'); })}><BellOff size={15} /> إيقاف على هذا الجهاز</button>
      </div>
    </>
  );
}
