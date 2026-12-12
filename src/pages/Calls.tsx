// =========================================================
// «نداءات المنيو»: الكاشير (والمالك والمدير) يختار أزرار النداء التي تظهر للزبون في صفحة الطاولة:
// نداء الكرسون، طلب الحساب، تغيير الفحم. الحفظ فوري ويظهر في المنيو خلال نصف دقيقة.
// وتحتها النداءات المفتوحة الآن مع زر «تم». القفل في القاعدة (calls_settings_save / calls_list).
// =========================================================
import { useState } from 'react';
import { Link } from 'react-router';
import { BellRing, Flame, Hand, KeyRound, ReceiptText, type LucideIcon } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum } from '../lib/format';
import { CALL, CALL_LATE, minutesSince, useCalls, type Call, type CallsData } from '../lib/orders';
import { useBusiness } from '../session/session';
import { PageHead } from '../ui/kit';
import { Spinner } from '../ui/states';
import { useToast } from '../ui/toast';
import { SoundBtn, Timer } from './orders/Orders';

type K = Call['kind'];
const ORDER: K[] = ['waiter', 'bill', 'charcoal'];
const META: Record<K, { icon: LucideIcon; menu: string; hint: string }> = {
  waiter: { icon: Hand, menu: 'نادِ الكرسون', hint: 'يصل النداء إلى الكرسون وعامل الصالة، وإلى شاشة الطلبات.' },
  bill: { icon: ReceiptText, menu: 'اطلب الحساب', hint: 'يصل إلى الكرسون وإلى الكاشير ليجهّز الفاتورة.' },
  charcoal: { icon: Flame, menu: 'غيّر الفحم', hint: 'للأماكن التي تقدّم الأراكيل: يصل إلى عامل الأراكيل.' },
};

export default function Calls() {
  const { business } = useBusiness();
  const toast = useToast();
  const { calls, setCalls, callsReady } = useCalls(business.id, true, (d, ids) => {
    const first = d.calls.find((c) => c.id === ids[0]);
    if (first) toast(`${CALL[first.kind].label}: طاولة ${first.table}`);
  }, (e) => toast(errText(e), true));
  const [busy, setBusy] = useState<K | null>(null);

  async function toggle(k: K) {
    const next: CallsData['settings'] = { ...calls.settings, [k]: !calls.settings[k] };
    setBusy(k);
    const { data, error } = await sb.rpc('calls_settings_save', { p_cafe: business.id, p_waiter: next.waiter, p_charcoal: next.charcoal, p_bill: next.bill });
    setBusy(null);
    if (error) { toast(errText(error), true); return; }
    setCalls({ ...calls, settings: (data as CallsData['settings']) ?? next });
    toast(next[k] ? `ظهر زر «${META[k].menu}» في المنيو` : `أُخفي زر «${META[k].menu}» من المنيو`);
  }
  async function done(c: Call) {
    const { error } = await sb.rpc('call_done', { p_cafe: business.id, p_id: c.id });
    if (error) toast(errText(error), true);
    else setCalls({ ...calls, calls: calls.calls.map((x) => (x.id === c.id ? { ...x, done_at: new Date().toISOString() } : x)) });
  }

  if (!callsReady) return <Spinner />;
  const on = ORDER.filter((k) => calls.settings[k]);
  const open = calls.calls.filter((c) => !c.done_at);
  return (
    <div>
      <PageHead title="نداءات المنيو" sub="اختر الأزرار التي يراها الزبون في صفحة طاولته. يظهر التغيير عند الزبائن خلال نصف دقيقة على الأكثر، دون إعادة طباعة الرموز." />
      <section className="section">
        <h3>أزرار النداء في المنيو</h3>
        <div className="call-toggles">
          {ORDER.map((k) => {
            const Icon = META[k].icon;
            const v = !!calls.settings[k];
            return (
              <label key={k} className={`call-toggle${v ? ' is-on' : ''}`}>
                <span className="ct-ico" aria-hidden="true"><Icon size={20} /></span>
                <span><b>{CALL[k].label}</b><small className="muted">{META[k].hint}</small></span>
                <input type="checkbox" checked={v} disabled={busy !== null} onChange={() => toggle(k)} aria-label={CALL[k].label} />
              </label>
            );
          })}
        </div>
      </section>
      <section className="section">
        <h3>هكذا يراها الزبون</h3>
        {on.length ? (
          <div className="call-preview" aria-label="معاينة الأزرار">
            {on.map((k) => { const Icon = META[k].icon; return <span key={k}><Icon size={16} aria-hidden="true" />{META[k].menu}</span>; })}
          </div>
        ) : <p className="muted">لا توجد أزرار نداء ظاهرة. فعّل زراً واحداً على الأقل ليطلب الزبون الخدمة من طاولته.</p>}
        <p className="muted small">تظهر الأزرار فقط لمن مسح رمز طاولة، وعند تفعيل استقبال الطلبات.</p>
      </section>
      <section className="section" aria-live="polite">
        <div className="row row-start"><h3 style={{ margin: 0 }}><BellRing size={18} aria-hidden="true" /> النداءات الآن {open.length > 0 && <span className="badge is-gold num">{fmtNum(open.length)}</span>}</h3><SoundBtn /></div>
        {open.length ? (
          <div className="calls-list">
            {open.map((c) => (
              <article key={c.id} className={`call-card${minutesSince(c.at) >= CALL_LATE ? ' is-late' : ''}`}>
                <div><b>طاولة <span className="num">{fmtNum(c.table)}</span>{c.table_label ? ` — ${c.table_label}` : ''}</b><small className="muted">{CALL[c.kind].label}</small></div>
                <Timer since={c.at} />
                <button className="btn btn-sm" type="button" onClick={() => done(c)}>تم</button>
              </article>
            ))}
          </div>
        ) : <p className="muted">لا توجد نداءات مفتوحة.</p>}
      </section>
      {business.role === 'owner' && (
        <p className="muted small"><KeyRound size={13} aria-hidden="true" /> لتصل النداءات إلى جوال الكرسون أو عامل الأراكيل، أعطه رمزاً من <Link to="/codes">«رموز الموظفين»</Link>.</p>
      )}
    </div>
  );
}
