// =========================================================
// «شبكة الواي فاي»: قفل الطلب والنداء من صفحة الزبون على شبكة المحل فقط (بعنوان الإنترنت العام).
// التصفّح يبقى متاحاً للجميع، والكاشير يطلب من أي مكان. التحقق في الخادم (pv_0021).
// المالك والمدير يعدّلان، والكاشير يرى الحالة فقط.
// =========================================================
import { useCallback, useEffect, useState } from 'react';
import { Lock, LockOpen, Plus, Save, Wifi as WifiIcon, X } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum } from '../lib/format';
import { useBusiness } from '../session/session';
import { useDialogs } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface WifiData { can_edit: boolean; locked: boolean; networks: string[]; message: string | null; ip: string | null; suggested: string | null; ok_now: boolean }

export default function Wifi() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<WifiData | null>(null);
  const [error, setError] = useState('');
  const [nets, setNets] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [msg, setMsg] = useState('');
  const [manual, setManual] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (d: WifiData) => { setData(d); setNets([...d.networks]); setLocked(d.locked); setMsg(d.message || ''); };
  const load = useCallback(async () => {
    const { data: d, error: e } = await sb.rpc('wifi_admin', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); apply(d as WifiData);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const mineListed = !!data.suggested && nets.includes(data.suggested);
  const add = (v: string) => setNets((n) => (n.includes(v) || n.length >= 10 ? n : [...n, v]));

  function addManual() {
    const v = manual.trim();
    if (!/^[\d.:a-fA-F/]{3,50}$/.test(v)) { toast('اكتب عنواناً صحيحاً، مثل 185.12.34.56', true); return; }
    add(v); setManual('');
  }
  async function save() {
    setErr('');
    if (locked && !nets.length) { setErr('أضف عنوان شبكة واحداً على الأقل قبل تفعيل القفل.'); return; }
    if (locked && data?.ip && !mineListed && !nets.some((n) => n.split('/')[0] === data.ip)) {
      if (!await dialogs.confirm(`هذا الجهاز ليس ضمن العناوين المسموحة. إن كنت داخل ${profile.place} فربما عنوان الشبكة خطأ، وسيُمنع الزبائن من الطلب. هل تريد الحفظ مع ذلك؟`, { ok: 'حفظ مع ذلك' })) return;
    }
    setBusy(true);
    const { data: d, error: e } = await sb.rpc('wifi_save', { p_cafe: business.id, p_locked: locked, p_networks: nets, p_message: msg.trim() });
    setBusy(false);
    if (e) { setErr(errText(e)); return; }
    toast((d as WifiData).locked ? 'حُفظ: القفل مفعّل' : 'حُفظ: القفل متوقف'); apply(d as WifiData);
  }

  return (
    <div className="narrow">
      <PageHead title="شبكة الواي فاي" sub={`عند تفعيل القفل لا يستطيع الزبون الطلب أو النداء من جواله إلا وهو متصل بشبكة الواي فاي في ${profile.place}. يبقى التصفّح متاحاً للجميع، والكاشير يسجّل الطلبات من أي مكان.`}>
        {data.locked ? <span className="badge is-ok"><Lock size={12} /> القفل مفعّل</span> : <span className="badge"><LockOpen size={12} /> القفل متوقف</span>}
      </PageHead>

      <section className="card panel form">
        <h3><WifiIcon size={18} /> هذا الجهاز الآن</h3>
        {data.ip ? <>
          <p>عنوان الإنترنت: <b className="num" dir="ltr">{data.ip}</b></p>
          <p className={data.ok_now ? 'tone-ok' : 'tone-warn'}>{data.ok_now ? (data.locked ? 'هذا الجهاز على شبكة مسموحة.' : 'القفل متوقف: يستطيع أي زبون الطلب.')
            : 'هذا الجهاز ليس على شبكة مسموحة. إن كنت داخل المحل ومتصلاً بالواي فاي، فقد تغيّر عنوان الشبكة: أضفه من جديد.'}</p>
        </> : <p className="muted">تعذّر معرفة عنوان هذا الجهاز الآن. أعد تحميل الصفحة.</p>}
      </section>

      {data.can_edit ? <>
        <section className="section card panel form">
          <h3>العناوين المسموحة</h3>
          <p className="muted small">الطريقة الأسهل: اتصل بواي فاي {profile.place} من هذا الجهاز، ثم اضغط «أضف شبكة هذا الجهاز». حتى 10 عناوين.</p>
          {nets.length ? <div className="chips">{nets.map((n) => (
            <span key={n} className="chip wifi-net"><b className="num" dir="ltr">{n}</b>{n === data.suggested && <small className="muted"> (هذا الجهاز)</small>}
              <button className="icon-btn icon-btn-sm" type="button" aria-label={`إزالة ${n}`} title="إزالة" onClick={() => setNets((x) => x.filter((y) => y !== n))}><X size={13} /></button></span>
          ))}</div> : <p className="muted">لا توجد عناوين بعد.</p>}
          <div className="row row-start wifi-add">
            {data.suggested && !mineListed && <button className="btn btn-primary" type="button" onClick={() => add(data.suggested as string)}><Plus size={16} /> أضف شبكة هذا الجهاز</button>}
            <input className="input num" dir="ltr" placeholder="185.12.34.56" aria-label="عنوان يدوي" value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addManual(); } }} />
            <button className="btn" type="button" onClick={addManual}>إضافة عنوان</button>
          </div>
        </section>

        <section className="section card panel form">
          <label className="switch-row"><input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
            <span><b>تفعيل القفل: الطلب من شبكة {profile.place} فقط</b></span></label>
          <label className="field"><span>الرسالة التي يراها الزبون خارج الشبكة (اختياري)</span>
            <textarea className="input textarea" maxLength={200} rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="الطلب متاح فقط من شبكة الواي فاي في المحل. اتصل بالشبكة ثم أعد المحاولة." />
            <small className="muted">مثال: «اتصل بشبكة Yasmin-Cafe، وكلمة السر عند الكاشير».</small></label>
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn btn-primary" type="button" disabled={busy} onClick={save}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
        </section>
        <p className="muted small">ملاحظة: عنوان الإنترنت قد يتغيّر إذا أُعيد تشغيل الراوتر أو غيّرت شركة الإنترنت. إذا اشتكى زبون داخل {profile.place} أنه لا يستطيع الطلب، افتح هذه الصفحة من جهاز متصل بالواي فاي وأضف شبكته من جديد.</p>
      </> : (
        <section className="section card panel">
          <p>العناوين المسموحة: <b className="num">{fmtNum(nets.length)}</b></p>
          <p className="muted">تعديل الإعداد للمالك أو المدير. إذا لم يستطع زبون داخل {profile.place} الطلب، أخبر المدير ليضيف الشبكة من جديد.</p>
        </section>
      )}
    </div>
  );
}
