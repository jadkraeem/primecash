// =========================================================
// صفحة طلب برايم كاش (للزوار، دون حساب): يختار نوع نشاطه، فتظهر له الإضافات التي تهمّه
// مع أسعارها، وللمقهى والمطعم باقات جاهزة يمكن الإضافة فوقها. ثم يرسل الطلب، والسعر يُعاد حسابه في القاعدة.
// بعد تواصل فريق PrimeView وتفعيل الطلب يصله رمز تفعيل، والنوع يُضبط تلقائياً.
// =========================================================
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { PRIMEVIEW_SITE, SUPPORT_WHATSAPP } from '../lib/config';
import { ArrowRight, Check, Coffee, Flower2, GraduationCap, Lock, Moon, Send, ShoppingBag, Sun, UtensilsCrossed, Warehouse, type LucideIcon, Pill, BookOpen, MessageCircle, Sparkles } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { daysText, periodText, useProductSettings, type Addon, type Plan } from '../lib/settings';
import { PROFILES, type BusinessKind } from '../business/profiles';
import { Credit, Logo } from '../ui/brand';
import { useTheme } from '../ui/theme';
import { Spinner } from '../ui/states';

const ICON: Record<BusinessKind, LucideIcon> = { cafe: Coffee, restaurant: UtensilsCrossed, shop: ShoppingBag, flowers: Flower2, pharmacy: Pill, library: BookOpen, warehouse: Warehouse, school: GraduationCap };
const PITCH: Record<BusinessKind, string> = {
  cafe: 'منيو QR، طلبات الطاولات، المطبخ، الصندوق والتقارير',
  restaurant: 'الطاولات والسفري والمطبخ، والطلبات المسبقة',
  shop: 'بيع سريع، ديون العملاء، الموردون والمخزون',
  flowers: 'طلبات المناسبات بموعد، التوصيل وبطاقات الإهداء',
  pharmacy: 'بيع الأدوية بالباركود، الموردون، المخزون وديون الزبائن',
  library: 'الكتب والقرطاسية، القوائم المدرسية، التصوير والطباعة',
  warehouse: 'المواد والمخزون، الموردون، وحسابات الجهات',
  school: 'الطلاب والأقساط والإيصالات والمتأخرات',
};
const money = (n: number) => `$${n}`;

export default function Signup() {
  const settings = useProductSettings();
  const { theme, toggle } = useTheme();
  const [kind, setKind] = useState<BusinessKind | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [f, setF] = useState({ name: '', phone: '', business: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; setup: number; monthly: number; months?: number; period_total?: number } | null>(null);
  const [months, setMonths] = useState(1);

  const kinds = settings ? (Object.keys(PROFILES) as BusinessKind[]).filter((k) => settings.kinds[k]) : [];
  const addons = useMemo(() => (settings && kind ? settings.addons.filter((a) => a.kinds.includes(kind)) : []), [settings, kind]);
  const byId = useMemo(() => new Map(addons.map((a) => [a.id, a])), [addons]);
  const plans = settings && kind ? settings.plans.filter((p) => p.kinds.includes(kind)) : [];
  const inPlan = (id: string) => !!plan?.modules.includes(id);
  const isLocked = (a: Addon) => inPlan(a.id) || (!plan && !!a.locked);   // الباقة تحدّد أدواتها، ودونها الأساسية مطلوبة
  const groups = [...new Set(addons.map((a) => a.group))];
  const total = Object.entries(sel).reduce((t, [id, q]) => {
    const a = byId.get(id), n = inPlan(id) ? q - 1 : q;   // واحد من كل أداة في الباقة ضمن سعرها
    return a ? { setup: t.setup + a.setup * n, monthly: t.monthly + a.monthly * n } : t;
  }, { setup: plan?.setup || 0, monthly: plan?.monthly || 0 });
  // مدة الاشتراك: الدفع عن المدة كاملة مع خصمها
  const periods = settings?.periods || [];
  const period = periods.find((p) => p.months === months) || periods[0];
  const periodTotal = period ? Math.round(total.monthly * period.months * (1 - period.off / 100)) : total.monthly;

  // رابط بنوع النشاط (‎/signup?kind=pharmacy من خدمة العملاء) يفتح أسعار ذلك النوع مباشرة
  const fromUrl = useRef(new URLSearchParams(window.location.search).get('kind'));
  useEffect(() => {
    const k = fromUrl.current as BusinessKind | null;
    if (!settings || !k || !(k in PROFILES) || !settings.kinds[k]) return;
    fromUrl.current = null;
    setKind(k); setPlan(null);
    setSel(Object.fromEntries(settings.addons.filter((a) => a.locked && a.kinds.includes(k)).map((a) => [a.id, 1])));
  }, [settings]);

  function pick(k: BusinessKind) {
    setKind(k); setErr(''); choose(null, k);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  /** باقة، أو null لاختيار الأدوات منفردة (تبدأ بالأساسية) */
  function choose(p: Plan | null, k = kind) {
    setPlan(p);
    setSel(Object.fromEntries(p ? p.modules.map((id) => [id, 1]) : settings!.addons.filter((a) => a.locked && a.kinds.includes(k!)).map((a) => [a.id, 1])));
  }
  /** تفعيل إضافة يفعّل ما تحتاجه، وإلغاؤها يلغي ما يعتمد عليها */
  function toggleAddon(a: Addon) {
    if (isLocked(a)) return;
    setSel((s) => {
      const n = { ...s };
      if (n[a.id]) {
        const drop = (id: string) => { delete n[id]; addons.filter((x) => n[x.id] && x.requires.includes(id) && !isLocked(x)).forEach((x) => drop(x.id)); };
        drop(a.id);
      } else {
        const add = (x: Addon) => { n[x.id] = n[x.id] || 1; x.requires.forEach((r) => { const y = byId.get(r); if (y && !n[r]) add(y); }); };
        add(a);
      }
      return n;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (f.name.trim().length < 2) { setErr('اكتب اسمك.'); return; }
    if (f.phone.replace(/\D/g, '').length < 7) { setErr('اكتب رقم جوال صحيحاً (واتساب).'); return; }
    if (f.business.trim().length < 2) { setErr('اكتب اسم نشاطك.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc(plan ? 'pc_submit_plan' : 'pc_submit_request', {
      p_name: f.name.trim(), p_phone: f.phone.trim(), p_business: f.business.trim(), p_kind: kind, p_selection: sel, p_note: f.note.trim(), p_months: period?.months ?? 1, ...(plan ? { p_plan: plan.id } : {}),
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setDone(data as { ref: string; setup: number; monthly: number; months?: number; period_total?: number });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const head = (
    <header className="su-top">
      <Link to="/" aria-label="برايم كاش"><Logo /></Link>
      <button className="icon-btn" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
    </header>
  );

  /** رابط واتساب لطلب إضافة أو تخصيص غير موجود، مع نوع النشاط وما اختاره حتى الآن */
  const customWa = () => {
    const picked = [plan ? `باقة «${plan.name}»` : '', ...Object.keys(sel).map((id) => byId.get(id)?.name || '')].filter(Boolean);
    const text = `مرحباً برايم فيو\nأريد إضافة أو تخصيصاً غير موجود في برايم كاش.\nنوع النشاط: ${kind ? PROFILES[kind].label : ''}${picked.length ? `\nاخترت: ${picked.join('، ')}` : ''}\nما أحتاجه: `;
    return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;
  };

  if (!settings) return <div className="boot"><Logo size="lg" /><Spinner /></div>;

  if (done) {
    return (
      <div className="su">
        {head}
        <section className="card su-done">
          <span className="state-ico"><Check size={26} /></span>
          <h1>وصل طلبك ✓</h1>
          <p>رقم طلبك <b className="num">{done.ref}</b>. سيتواصل معك فريقنا على الرقم الذي كتبته لترتيب التجهيز.</p>
          <p className="muted">التكلفة: تجهيز لمرة واحدة <b className="money">{money(done.setup)}</b>، ثم {done.months && done.months > 1 ? <>اشتراك {periodText(done.months)} بـ<b className="money">{money(done.period_total ?? done.monthly * done.months)}</b></> : <><b className="money">{money(done.monthly)}</b> شهرياً</>}.</p>
          <p className="muted small">بعد التفعيل يصلك «رمز تفعيل»: أنشئ به حسابك، ويُجهَّز برايم كاش لنوع نشاطك تلقائياً.</p>
          <div className="row"><Link className="btn btn-primary" to="/activate">لديّ رمز تفعيل</Link><Link className="btn btn-ghost" to="/">صفحة الدخول</Link></div>
        </section>
        <Credit />
      </div>
    );
  }

  return (
    <div className="su">
      {head}
      {!kind ? (
        <>
          <section className="su-hero">
            <h1>برايم كاش لنشاطك</h1>
            <p className="muted">{settings.tagline}. اختر نوع نشاطك، فنعرض لك الإضافات التي تهمّك وأسعارها.</p>
          </section>
          <div className="su-kinds">
            {kinds.map((k) => {
              const Icon = ICON[k];
              return (
                <button key={k} type="button" className="card su-kind" onClick={() => pick(k)}>
                  <span className="su-kind-ico"><Icon size={26} /></span>
                  <b>{PROFILES[k].label}</b>
                  <small className="muted">{PITCH[k]}</small>
                </button>
              );
            })}
          </div>
          {settings.trial.on && <p className="su-try"><Link className="btn btn-primary" to="/trial">جرّب مجاناً {daysText(settings.trial.days)}</Link><small className="muted">تدخل البرنامج فوراً، دون دفع.</small></p>}
          <p className="su-have muted">لديك حساب؟ <Link to="/">ادخل من هنا</Link> · لديك رمز تفعيل؟ <Link to="/activate">فعّله</Link></p>
        </>
      ) : (
        <form className="su-grid" onSubmit={submit} noValidate>
          <div className="su-main">
            <button className="btn btn-ghost btn-sm su-back" type="button" onClick={() => { setKind(null); setPlan(null); setSel({}); }}><ArrowRight size={16} /> نوع آخر</button>
            <h1 className="su-title">{(() => { const Icon = ICON[kind]; return <Icon size={26} />; })()} برايم كاش لـ{PROFILES[kind].label}</h1>
            {plans.length > 0 && (
              <section className="su-group">
                <h2>باقات جاهزة</h2>
                <div className="su-plans">
                  {plans.map((p) => (
                    <button key={p.id} type="button" className={`card su-plan${plan?.id === p.id ? ' is-on' : ''}`} aria-pressed={plan?.id === p.id} onClick={() => choose(plan?.id === p.id ? null : p)}>
                      {p.featured && <span className="badge is-gold">الأكثر طلباً</span>}
                      <b>{p.name}</b>
                      <span className="su-plan-price">{money(p.monthly)} <small>شهرياً</small></span>
                      <small className="muted">تجهيز لمرة واحدة {money(p.setup)}</small>
                      <ul>{p.features.map((x) => <li key={x}><Check size={14} aria-hidden /> {x}</li>)}</ul>
                    </button>
                  ))}
                </div>
                {settings.plans_note && <p className="muted small">{settings.plans_note}</p>}
                <p className="muted small">{plan ? <>اخترت باقة «{plan.name}». أضف فوقها ما تريد، أو <button className="link-btn su-link" type="button" onClick={() => choose(null)}>اختر الأدوات منفردة</button>.</> : 'أو اختر الأدوات التي تحتاجها منفردة:'}</p>
              </section>
            )}
            {!addons.length ? <p className="banner is-warn">لا توجد إضافات لهذا النوع حالياً. اطلب ما تحتاجه عبر واتساب من البطاقة أدناه.</p> : groups.map((g) => (
              <section key={g} className="su-group">
                <h2>{g}</h2>
                {addons.filter((a) => a.group === g).map((a) => {
                  const on = !!sel[a.id], fixed = isLocked(a);
                  return (
                    <label key={a.id} className={`card su-addon${on ? ' is-on' : ''}${fixed ? ' is-locked' : ''}`}>
                      <input type="checkbox" checked={on} disabled={fixed} onChange={() => toggleAddon(a)} />
                      <span className="su-check" aria-hidden>{fixed ? <Lock size={14} /> : on ? <Check size={16} /> : null}</span>
                      <span className="su-addon-text">
                        <b>{a.name}{fixed && <small className="badge">{plan ? 'ضمن الباقة' : 'أساسي'}</small>}</b>
                        <small className="muted">{a.desc}</small>
                        {a.requires.length > 0 && !fixed && <small className="muted su-req">يحتاج: {a.requires.map((r) => byId.get(r)?.name || r).join('، ')}</small>}
                      </span>
                      {!inPlan(a.id) && <span className="su-price"><b className="money">{money(a.monthly)}</b><small className="muted">شهرياً</small><small className="muted">تجهيز {money(a.setup)}</small></span>}
                      {on && (a.max || 0) > 1 && (
                        <span className="su-qty" onClick={(e) => e.preventDefault()}>
                          <span className="muted small">العدد ({a.unit || 'وحدة'})</span>
                          <select className="input input-sm" value={sel[a.id]} onChange={(e) => setSel((s) => ({ ...s, [a.id]: Number(e.target.value) }))} aria-label={`عدد ${a.name}`}>
                            {Array.from({ length: a.max! }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </span>
                      )}
                    </label>
                  );
                })}
              </section>
            ))}
            <section className="card su-custom">
              <span className="su-custom-ico" aria-hidden><Sparkles size={22} /></span>
              <span className="su-custom-text">
                <b>تحتاج إضافة غير موجودة؟</b>
                <small className="muted">أخبرنا بما يحتاجه نشاطك من أدوات أو تخصيص خاص، فنجهّزه لك ونرسل لك السعر.</small>
              </span>
              <a className="btn btn-primary btn-sm" href={customWa()} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> تواصل عبر واتساب</a>
            </section>
          </div>
          <aside className="card su-side">
            <h2>طلبك</h2>
            <ul className="su-sum">{plan && <li><span>باقة «{plan.name}»</span><b className="money">{money(plan.monthly)}</b></li>}{Object.entries(sel).map(([id, q]) => { const a = byId.get(id); return a ? <li key={id}><span>{a.name}{q > 1 ? ` × ${q}` : ''}</span><b className="money">{inPlan(id) ? 'ضمن الباقة' : money(a.monthly * q)}</b></li> : null; })}</ul>
            <div className="su-total"><span>شهرياً</span><b className="money">{money(total.monthly)}</b></div>
            {periods.length > 1 && (
              <div className="su-period">
                <span className="muted small">مدة الاشتراك</span>
                <div className="su-period-opts" role="radiogroup" aria-label="مدة الاشتراك">
                  {periods.map((p) => (
                    <button key={p.months} type="button" role="radio" aria-checked={period?.months === p.months} className={period?.months === p.months ? 'is-on' : ''} onClick={() => setMonths(p.months)}>
                      <b>{periodText(p.months)}</b>{p.off > 0 && <small>وفّر {p.off}%</small>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {period && period.months > 1 && <div className="su-total"><span>المجموع لـ{periodText(period.months)}</span><b className="money">{money(periodTotal)}{period.off > 0 && <s className="muted small"> {money(total.monthly * period.months)}</s>}</b></div>}
            <div className="su-total is-small"><span>تجهيز لمرة واحدة</span><b className="money">{money(total.setup)}</b></div>
            <div className="form">
              <label className="field"><span>اسمك</span><input className="input" maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="field"><span>رقم الجوال (واتساب)</span><input className="input" maxLength={30} inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
              <label className="field"><span>اسم النشاط</span><input className="input" maxLength={80} value={f.business} onChange={(e) => setF({ ...f, business: e.target.value })} placeholder={kind === 'school' ? 'مثلاً: مدرسة النور' : 'مثلاً: ورود الشام'} /></label>
              <label className="field"><span>ملاحظة (اختياري)</span><textarea className="input textarea" rows={2} maxLength={600} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="عدد الفروع، عدد الموظفين، أي طلب خاص" /></label>
              {err && <p className="form-error" role="alert">{err}</p>}
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || !Object.keys(sel).length}><Send size={16} /> {busy ? 'جارٍ الإرسال…' : 'أرسل الطلب'}</button>
              <p className="legal-line">بإرسال الطلب، أنت توافق على <a href={`${PRIMEVIEW_SITE}terms.html`} target="_blank" rel="noopener">الشروط</a> و<a href={`${PRIMEVIEW_SITE}privacy.html`} target="_blank" rel="noopener">سياسة الخصوصية</a>. نستعمل رقمك للتواصل بشأن طلبك فقط.</p>
            </div>
          </aside>
        </form>
      )}
      <Credit />
    </div>
  );
}
