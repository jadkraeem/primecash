// =========================================================
// صفحة طلب برايم كاش (للزوار، دون حساب): يختار نوع نشاطه، فتظهر له الإضافات التي تهمّه
// مع أسعارها (من صفحة إعدادات PrimeView)، ثم يرسل الطلب. السعر يُعاد حسابه في القاعدة.
// بعد تواصل فريق PrimeView وتفعيل الطلب يصله رمز تفعيل، والنوع يُضبط تلقائياً.
// =========================================================
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, Coffee, Flower2, GraduationCap, Lock, Moon, Send, ShoppingBag, Sun, UtensilsCrossed, Warehouse, type LucideIcon } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_APP } from '../lib/config';
import { useProductSettings, type Addon } from '../lib/settings';
import { PROFILES, type BusinessKind } from '../business/profiles';
import { Credit, Logo } from '../ui/brand';
import { useTheme } from '../ui/theme';
import { Spinner } from '../ui/states';

const ICON: Record<BusinessKind, LucideIcon> = { cafe: Coffee, restaurant: UtensilsCrossed, shop: ShoppingBag, flowers: Flower2, warehouse: Warehouse, school: GraduationCap };
const PITCH: Record<BusinessKind, string> = {
  cafe: 'منيو QR، طلبات الطاولات، المطبخ، الصندوق والتقارير',
  restaurant: 'الطاولات والسفري والمطبخ، والطلبات المسبقة',
  shop: 'بيع سريع، ديون العملاء، الموردون والمخزون',
  flowers: 'طلبات المناسبات بموعد، التوصيل وبطاقات الإهداء',
  warehouse: 'المواد والمخزون، الموردون، وحسابات الجهات',
  school: 'الطلاب والأقساط والإيصالات والمتأخرات',
};
const money = (n: number) => `$${n}`;

export default function Signup() {
  const settings = useProductSettings();
  const { theme, toggle } = useTheme();
  const [kind, setKind] = useState<BusinessKind | null>(null);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [f, setF] = useState({ name: '', phone: '', business: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; setup: number; monthly: number } | null>(null);

  const kinds = settings ? (Object.keys(PROFILES) as BusinessKind[]).filter((k) => settings.kinds[k]) : [];
  const addons = useMemo(() => (settings && kind ? settings.addons.filter((a) => a.kinds.includes(kind)) : []), [settings, kind]);
  const byId = useMemo(() => new Map(addons.map((a) => [a.id, a])), [addons]);
  const groups = [...new Set(addons.map((a) => a.group))];
  const total = Object.entries(sel).reduce((t, [id, q]) => { const a = byId.get(id); return a ? { setup: t.setup + a.setup * q, monthly: t.monthly + a.monthly * q } : t; }, { setup: 0, monthly: 0 });

  function pick(k: BusinessKind) {
    setKind(k); setErr('');
    const list = settings!.addons.filter((a) => a.kinds.includes(k));
    setSel(Object.fromEntries(list.filter((a) => a.locked).map((a) => [a.id, 1])));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  /** تفعيل إضافة يفعّل ما تحتاجه، وإلغاؤها يلغي ما يعتمد عليها */
  function toggleAddon(a: Addon) {
    if (a.locked) return;
    setSel((s) => {
      const n = { ...s };
      if (n[a.id]) {
        const drop = (id: string) => { delete n[id]; addons.filter((x) => n[x.id] && x.requires.includes(id) && !x.locked).forEach((x) => drop(x.id)); };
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
    const { data, error } = await sb.rpc('pc_submit_request', { p_name: f.name.trim(), p_phone: f.phone.trim(), p_business: f.business.trim(), p_kind: kind, p_selection: sel, p_note: f.note.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setDone(data as { ref: string; setup: number; monthly: number });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const head = (
    <header className="su-top">
      <Link to="/" aria-label="برايم كاش"><Logo /></Link>
      <button className="icon-btn" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
    </header>
  );

  if (!settings) return <div className="boot"><Logo size="lg" /><Spinner /></div>;

  if (done) {
    return (
      <div className="su">
        {head}
        <section className="card su-done">
          <span className="state-ico"><Check size={26} /></span>
          <h1>وصل طلبك ✓</h1>
          <p>رقم طلبك <b className="num">{done.ref}</b>. سيتواصل معك فريق PrimeView على الرقم الذي كتبته لترتيب التجهيز.</p>
          <p className="muted">التكلفة: تجهيز لمرة واحدة <b className="money">{money(done.setup)}</b>، ثم <b className="money">{money(done.monthly)}</b> شهرياً.</p>
          <p className="muted small">بعد التفعيل يصلك «رمز تفعيل»: أنشئ به حسابك، ويُجهَّز برايم كاش لنوع نشاطك تلقائياً.</p>
          <div className="row"><a className="btn btn-primary" href={PRIMEVIEW_APP}>لديّ رمز تفعيل</a><Link className="btn btn-ghost" to="/">صفحة الدخول</Link></div>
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
          <p className="su-have muted">لديك حساب؟ <Link to="/">ادخل من هنا</Link> · لديك رمز تفعيل؟ <a href={PRIMEVIEW_APP}>فعّله</a></p>
        </>
      ) : (
        <form className="su-grid" onSubmit={submit} noValidate>
          <div className="su-main">
            <button className="btn btn-ghost btn-sm su-back" type="button" onClick={() => { setKind(null); setSel({}); }}><ArrowRight size={16} /> نوع آخر</button>
            <h1 className="su-title">{(() => { const Icon = ICON[kind]; return <Icon size={26} />; })()} برايم كاش لـ{PROFILES[kind].label}</h1>
            {!addons.length ? <p className="banner is-warn">لا توجد إضافات لهذا النوع حالياً. تواصل معنا مباشرة.</p> : groups.map((g) => (
              <section key={g} className="su-group">
                <h2>{g}</h2>
                {addons.filter((a) => a.group === g).map((a) => {
                  const on = !!sel[a.id];
                  return (
                    <label key={a.id} className={`card su-addon${on ? ' is-on' : ''}${a.locked ? ' is-locked' : ''}`}>
                      <input type="checkbox" checked={on} disabled={a.locked} onChange={() => toggleAddon(a)} />
                      <span className="su-check" aria-hidden>{a.locked ? <Lock size={14} /> : on ? <Check size={16} /> : null}</span>
                      <span className="su-addon-text">
                        <b>{a.name}{a.locked && <small className="badge">أساسي</small>}</b>
                        <small className="muted">{a.desc}</small>
                        {a.requires.length > 0 && !a.locked && <small className="muted su-req">يحتاج: {a.requires.map((r) => byId.get(r)?.name || r).join('، ')}</small>}
                      </span>
                      <span className="su-price"><b className="money">{money(a.monthly)}</b><small className="muted">شهرياً</small><small className="muted">تجهيز {money(a.setup)}</small></span>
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
          </div>
          <aside className="card su-side">
            <h2>طلبك</h2>
            <ul className="su-sum">{Object.entries(sel).map(([id, q]) => { const a = byId.get(id); return a ? <li key={id}><span>{a.name}{q > 1 ? ` × ${q}` : ''}</span><b className="money">{money(a.monthly * q)}</b></li> : null; })}</ul>
            <div className="su-total"><span>شهرياً</span><b className="money">{money(total.monthly)}</b></div>
            <div className="su-total is-small"><span>تجهيز لمرة واحدة</span><b className="money">{money(total.setup)}</b></div>
            <div className="form">
              <label className="field"><span>اسمك</span><input className="input" maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="field"><span>رقم الجوال (واتساب)</span><input className="input" maxLength={30} inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
              <label className="field"><span>اسم النشاط</span><input className="input" maxLength={80} value={f.business} onChange={(e) => setF({ ...f, business: e.target.value })} placeholder={kind === 'school' ? 'مثلاً: مدرسة النور' : 'مثلاً: ورود الشام'} /></label>
              <label className="field"><span>ملاحظة (اختياري)</span><textarea className="input textarea" rows={2} maxLength={600} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="عدد الفروع، عدد الموظفين، أي طلب خاص" /></label>
              {err && <p className="form-error" role="alert">{err}</p>}
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || !Object.keys(sel).length}><Send size={16} /> {busy ? 'جارٍ الإرسال…' : 'أرسل الطلب'}</button>
              <p className="legal-line">بإرسال الطلب، أنت توافق على <a href="https://jadkraeem.github.io/primeview/terms.html" target="_blank" rel="noopener">الشروط</a> و<a href="https://jadkraeem.github.io/primeview/privacy.html" target="_blank" rel="noopener">سياسة الخصوصية</a>. نستعمل رقمك للتواصل بشأن طلبك فقط.</p>
            </div>
          </aside>
        </form>
      )}
      <Credit />
    </div>
  );
}
