// =========================================================
// «الدخول والإشعارات» داخل الفريق (للمالك وحده، pv_0104): التحكم بتطبيق العمال كله.
// - العمال: رقم كل عامل أو بريده ورمزه السري وراتبه وحالة جواله، ومن يخضع للقفل.
// - الدخول والقفل، والدوام والراتب، والإشعارات والتذكير: مفاتيح تُحفظ فور تغييرها.
// القفل الحقيقي في القاعدة (team_on_duty).
// =========================================================
import { useCallback, useEffect, useState } from 'react';
import { BellRing, CalendarClock, Eye, EyeOff, Fingerprint, KeyRound, Users, Wallet } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtPrice } from '../lib/format';
import { PERIOD_NAME, TEAM_ROLE, type TeamRole } from '../lib/team';
import { useBusiness } from '../session/session';
import { useDialogs } from '../ui/dialog';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

type Flag = 'net_lock' | 'pin_lock' | 'bio' | 'close_end' | 'show_pay' | 'push_must' | 'sound_must' | 'remind' | 'nag' | 'nag_calls' | 'nag_orders';
type Num = 'grace_min' | 'remind_min' | 'nag_min' | 'nag_max';
type Settings = Record<Flag, boolean> & Record<Num, number>;
interface Worker {
  user_id: string; name: string; role: TeamRole; phone: string | null; email: string | null; registered: string | null; strict: boolean; door: 'off' | 'suspended' | null;
  pin: string | null; elsewhere: boolean; bio: number; push: boolean; salary: { amount: number; period: keyof typeof PERIOD_NAME; day: number } | null;
}
interface Data { settings: Settings; networks: number; my_net: boolean; people: Worker[] }
type Part = 'people' | 'login' | 'duty' | 'nag';

const PARTS: Array<[Part, string, typeof Users]> = [['people', 'العمال', Users], ['login', 'الدخول والقفل', KeyRound], ['duty', 'الدوام والراتب', CalendarClock], ['nag', 'الإشعارات والتذكير', BellRing]];
const SWITCHES: Record<Exclude<Part, 'people'>, Array<[Flag, string, string, Flag?]>> = {
  login: [
    ['net_lock', 'قفل الشبكة', 'لا يعمل تطبيق العمال إلا من شبكة الواي فاي في المحل.'],
    ['pin_lock', 'طلب الرمز السري عند فتح التطبيق', 'أو البصمة لمن فعّلها.'],
    ['bio', 'الدخول بالبصمة', 'يفعّلها العامل على جواله من «حسابي».'],
  ],
  duty: [
    ['close_end', 'إغلاق التطبيق عند انتهاء الدوام', 'يفتح قبل الدوام بنصف ساعة ويُغلق عند نهايته، لمن له جدول دوام. لا تصله طلبات ولا نداءات خارج دوامه.'],
    ['show_pay', 'يرى العامل راتبه', 'المبلغ والباقي له وموعد القبض، إن كان مربوطاً بحسابه في «الرواتب».'],
  ],
  nag: [
    ['push_must', 'الإشعارات إجبارية', 'لا يفتح تطبيق العمال قبل تفعيل الإشعارات على الجوال.'],
    ['sound_must', 'الصوت إجباري', 'لا يستطيع العامل إيقاف صوت النداءات.'],
    ['remind', 'تذكير قبل بدء الدوام', 'إشعار على جوال العامل قبل موعده.'],
    ['nag', 'تكرار الإشعار حتى الاستلام', 'يتوقف عند الضغط على «استلمت» أو «تمّ»، أو عند قبول الطلب.'],
    ['nag_calls', 'تكرار نداءات الطاولات', 'لعمال الصالة: النادل والحساب والفحم.', 'nag'],
    ['nag_orders', 'تكرار طلبات الزبائن التي لم تُقبل', 'للكاشير والمطبخ.', 'nag'],
  ],
};
const mins = (n: number) => (n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتان' : n <= 10 ? `${n} دقائق` : `${n} دقيقة`);
const NUMBERS: Partial<Record<Part, Array<[Num, string, number[], (n: number) => string, Flag]>>> = {
  duty: [['grace_min', 'مهلة بعد نهاية الدوام', [0, 5, 10, 15, 30, 60], (n) => (n ? mins(n) : 'بلا مهلة'), 'close_end']],
  nag: [
    ['remind_min', 'مدة التذكير قبل الدوام', [5, 10, 15, 30, 45, 60], mins, 'remind'],
    ['nag_min', 'المدة بين إشعار وآخر', [1, 2, 3, 5, 10], mins, 'nag'],
    ['nag_max', 'أقصى عدد للتكرار', [3, 5, 10, 15, 30], (n) => `${n} ${n <= 10 ? 'مرات' : 'مرة'}`, 'nag'],
  ],
};

function WorkerCard({ p, onStrict }: { p: Worker; onStrict: (on: boolean) => void }) {
  const [show, setShow] = useState(false);
  return (
    <article className={`card staff-card team-card${p.door === 'suspended' ? ' is-off' : ''}`}>
      <header><b>{p.name || TEAM_ROLE[p.role]}</b><span className="badge">{TEAM_ROLE[p.role]}</span></header>
      <div className="team-state">
        {p.door === 'suspended' && <span className="badge is-bad">موقوف</span>}
        {p.door === 'off' && <span className="badge is-warn">خارج الدوام</span>}
        <span className={`badge ${p.push ? 'is-ok' : 'is-warn'}`}><BellRing size={12} aria-hidden /> {p.push ? 'الإشعارات مفعّلة' : 'الإشعارات غير مفعّلة'}</span>
        {p.bio > 0 && <span className="badge"><Fingerprint size={12} aria-hidden /> بصمة</span>}
      </div>
      <dl className="door-info">
        {p.phone || p.email ? <>
          <div><dt>{p.phone ? 'الجوال' : 'البريد'}</dt><dd><bdi dir="ltr" className="num">{p.phone ? `+${p.phone}` : p.email}</bdi></dd></div>
          <div><dt>الرمز السري</dt><dd>{p.pin
            ? <button className="pin-show" type="button" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء الرمز السري' : 'إظهار الرمز السري'}><bdi dir="ltr" className="num">{show ? p.pin : '••••'}</bdi>{show ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}</button>
            : <span className="muted small">{p.elsewhere ? 'مخفي لأنه يعمل في مكان آخر أيضاً' : 'يظهر بعد دخوله القادم'}</span>}</dd></div>
        </> : <div><dt>الحساب</dt><dd className="muted small">حساب قديم بلا رقم. أرسل له دعوة جديدة.</dd></div>}
        {p.salary && <div><dt><Wallet size={13} aria-hidden /> الراتب</dt><dd><span className="num">{fmtPrice(p.salary.amount)}</span> {PERIOD_NAME[p.salary.period]}</dd></div>}
      </dl>
      <label className="switch-row"><input type="checkbox" checked={p.strict} onChange={(e) => onStrict(e.target.checked)} />
        <span><b>يخضع للقفل والإغلاق</b><small className="muted">{p.role === 'cashier' || p.role === 'manager' ? 'انتبه: قد يُغلق حسابه قبل إغلاق الصندوق.' : 'قفل الشبكة والإغلاق بعد الدوام، إن كانا مفعّلين.'}</small></span></label>
    </article>
  );
}

export function TeamDoor() {
  const { business } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [part, setPart] = useState<Part>('people');

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('team_door_info', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    setError(''); setD(data as Data);
  }, [business.id]);
  // عامل فتح حسابه للتو: تظهر بياناته دون إعادة فتح الصفحة
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30000); return () => clearInterval(t); }, [load]);

  async function save(patch: Partial<Settings>) {
    if (!d) return;
    if (patch.net_lock && d.networks && !d.my_net && !await dialogs.confirm('جهازك ليس على شبكة المحل المسجّلة. إن كنت داخل المحل الآن فالعنوان المسجّل خاطئ، ولن يستطيع العمال الدخول. هل تريد المتابعة؟', { ok: 'متابعة' })) return;
    const old = d.settings;
    setD({ ...d, settings: { ...old, ...patch } });
    const { data, error: e } = await sb.rpc('team_door_save', { p_cafe: business.id, p: patch });
    if (e) { toast(errText(e), true); setD((x) => x && { ...x, settings: old }); return; }
    setD((x) => x && { ...x, settings: data as Settings }); toast('حُفظ');
  }
  async function strict(p: Worker, on: boolean) {
    const put = (v: boolean) => setD((x) => x && { ...x, people: x.people.map((y) => (y.user_id === p.user_id ? { ...y, strict: v } : y)) });
    put(on);
    const { error: e } = await sb.rpc('team_strict_set', { p_cafe: business.id, p_user: p.user_id, p_on: on });
    if (e) { toast(errText(e), true); put(!on); } else toast('حُفظ');
  }

  if (!d) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const s = d.settings;
  return (
    <div className="door-layout">
      <nav className="card door-nav" aria-label="أقسام الدخول والإشعارات">
        {PARTS.map(([k, label, Icon]) => <button key={k} type="button" className={k === part ? 'is-on' : ''} aria-current={k === part} onClick={() => setPart(k)}><Icon size={17} aria-hidden /> <span>{label}</span></button>)}
      </nav>
      {part === 'people' ? (d.people.length
        ? <div className="card-grid">{d.people.map((p) => <WorkerCard key={p.user_id} p={p} onStrict={(on) => strict(p, on)} />)}</div>
        : <section className="card codes-empty"><Users size={28} aria-hidden /><h3>لا يوجد موظفون بعد</h3><p className="muted">حين يفتح الموظف حسابه برمز الدعوة يظهر هنا رقمه أو بريده ورمزه السري.</p></section>
      ) : (
        <section className="card panel door-set">
          {SWITCHES[part].map(([k, t, h, need]) => (
            <label key={k} className={`switch-row${need && !s[need] ? ' is-dim' : ''}`}><input type="checkbox" checked={s[k]} disabled={!!need && !s[need]} onChange={(e) => save({ [k]: e.target.checked })} />
              <span><b>{t}</b><small className="muted">{h}</small></span></label>
          ))}
          {NUMBERS[part]?.map(([k, t, list, f, need]) => (
            <label key={k} className={`door-num${s[need] ? '' : ' is-dim'}`}><b>{t}</b>
              <select className="input" value={s[k]} disabled={!s[need]} onChange={(e) => save({ [k]: Number(e.target.value) })}>
                {[...new Set([...list, s[k]])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{f(n)}</option>)}</select></label>
          ))}
          {part === 'login' && <p className="muted small">{!d.networks ? 'لم تُسجَّل شبكة المحل بعد. أضفها من «شبكة الواي فاي»، ثم فعّل القفل.'
            : d.my_net ? 'جهازك الآن على شبكة المحل المسجّلة.' : 'جهازك الآن ليس على شبكة المحل المسجّلة. تأكد من العنوان في «شبكة الواي فاي» قبل تفعيل القفل.'}</p>}
          {part !== 'nag' && <p className="muted small">لا يُقفل حسابك أبداً. والمدير والكاشير لا يخضعان للقفل إلا إذا اخترت ذلك في بطاقة كل منهما.</p>}
        </section>
      )}
    </div>
  );
}
