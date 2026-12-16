// =========================================================
// «الإعدادات»: لوحة واحدة تجمع إعدادات برايم كاش.
// - هوية النشاط (الاسم واللون والشعار): للمالك والمدير، وتظهر للزبون فوراً.
// - الطلبات والطاولات، والاشتراك، واختصارات بقية الإعدادات: حسب الدور والاشتراك.
// - المظهر وحسابي (كلمة المرور والخروج): لكل مستخدم.
// القفل الحقيقي في القاعدة (update_my_cafe وset_cafe_logo تتحققان من الدور).
// =========================================================
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { BellRing, ArrowLeft, Check, ImagePlus, KeyRound, LogOut, MessageCircle, Monitor, Moon, Palette, ReceiptText, Save, ShieldCheck, Sun, Trash2, UserRound, } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { SUPPORT_WHATSAPP } from '../lib/config';
import { mediaUrl, removeImages, uploadImage } from '../lib/media';
import { fmtDay } from '../lib/format';
import { useProductSettings } from '../lib/settings';
import { toolsFor } from '../lib/tools';
import { useBusiness, useSession } from '../session/session';
import { identityOf } from '../business/identity';
import type { BusinessProfile } from '../business/profiles';
import { ROLE_LABEL, type Business } from '../session/types';
import { useDialogs } from '../ui/dialog';
import { PageHead, Seg } from '../ui/kit';
import { useTheme, type ThemeMode } from '../ui/theme';
import { PushPanel, type PushOption } from '../ui/PushCard';
import { useToast } from '../ui/toast';

// ألوان جاهزة متوسطة الدرجة: النص الأبيض فوقها مقروء
const PRESETS = ['#0f766e', '#1d4ed8', '#7c3aed', '#be123c', '#b45309', '#15803d', '#334155', '#9d174d'];
// ألوان الهوية تأتي من صاحب النشاط، لذا نحسب وضوح النص الأبيض فوقها
const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const tooLight = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) && (1.05 / (luminance(hex) + 0.05)) < 3;

/** أسماء الوحدات للعرض (دليل الإضافات في PrimeView يغلب إن وُجد) */
const MODULE_LABEL: Record<string, string> = {
  accounting: 'المحاسبة والصندوق', orders: 'الطلبات والبيع', menu: 'القائمة وصفحة الزبائن', kitchen: 'شاشة المطبخ',
  preorders: 'الطلبات المسبقة والتوصيل', loyalty: 'بطاقة الولاء', school: 'الطلاب والأقساط', credit: 'العملاء والديون',
  suppliers: 'الموردون والمشتريات', inventory: 'المخزون والجرد', branch: 'الفروع', nfc: 'ملصقات NFC',
};

/** اختصارات بقية الإعدادات: تظهر فقط إن كانت الأداة مفتوحة لهذا الحساب ودوره */
// التلميح نص ثابت، أو دالة تختار كلماته حسب نوع النشاط
const SHORTCUTS: Array<{ id: string; hint: string | ((p: BusinessProfile) => string); to?: string }> = [
  { id: 'catalog', hint: (p) => (p.dineIn ? 'رموز QR للطاولات ورابط صفحة الزبائن' : identityOf(p.kind).page ? `${p.catalog} ورابط صفحة الزبائن` : `${p.catalog} وأسعارها`), to: '/catalog' },
  { id: 'printer', hint: 'شكل الفاتورة والورق والطباعة التلقائية' },
  { id: 'wifi', hint: 'قفل الطلب على شبكة المحل' },
  { id: 'loyalty', hint: 'إعدادات بطاقة الأختام' },
  { id: 'fx', hint: 'سعر الدولار للأصناف' },
  { id: 'team', hint: 'الموظفون وصلاحياتهم ودوامهم' },
  { id: 'branches', hint: 'إضافة فرع وإدارته' },
  { id: 'nfc', hint: 'روابط الملصقات لكل طاولة' },
  { id: 'backup', hint: 'نسخة يدوية أو تلقائية لكل البيانات' },
];

/** قفل تغييرات الهوية (من theme_state) */
type Lock = { free_left: number; extra: number; next_at: string | null };
/** تنبيه قبل استهلاك تغيير (فارغ إن كان التغيير الإضافي المدفوع مفتوحاً) */
function lockWarn(l: Lock | null, what: string) {
  if (!l || l.next_at || l.extra > 0) return '';
  return l.free_left > 1 ? `لديك تغييران مجانيان ${what}، وبعدهما مرة كل 60 يوماً.`
    : l.free_left === 1 ? `هذا آخر تغيير مجاني ${what}، وبعده مرة كل 60 يوماً.`
    : `بعد هذا التغيير لا يمكن التغيير ${what} قبل 60 يوماً.`;
}
/** سطر الحالة تحت الحقل: المتبقّي، أو تاريخ التغيير التالي مع واتساب للتغيير المبكر (3$) */
function LockNote({ lock, what, business }: { lock: Lock | null; what: string; business: Business }) {
  if (!lock) return null;
  if (lock.next_at) {
    const wa = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`مرحباً برايم فيو\nأريد تغيير ${what} قبل الموعد (3$).\nالنشاط: ${business.name} (${business.slug.slice(-6).toUpperCase()})`)}`;
    return (
      <div className="set-lock">
        <small className="muted">يمكنك تغيير {what} مرة أخرى بعد <b>{fmtDay(lock.next_at)}</b>. للتغيير قبل الموعد (3$) تواصل معنا.</small>
        <a className="btn btn-sm" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} /> تواصل عبر واتساب</a>
      </div>
    );
  }
  return <small className="muted">{lock.extra > 0 ? `لديك تغيير إضافي مفتوح من برايم فيو (${what}).` : lock.free_left > 0 ? `${what}: متبقٍّ لك ${lock.free_left === 1 ? 'تغيير مجاني واحد' : 'تغييران مجانيان'}، وبعدها مرة كل 60 يوماً.` : `${what}: يمكن التغيير مرة كل 60 يوماً.`}</small>;
}

function Identity() {
  const { business } = useBusiness();
  const { refresh } = useSession();
  const toast = useToast();
  const dialogs = useDialogs();
  const [name, setName] = useState(business.name);
  const [color, setColor] = useState(business.brand_color || PRESETS[0]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // قفلان مستقلان: لون الهوية، والاسم مع الشعار. أول تغييرين مفتوحان، ثم مرة كل 60 يوماً
  // (القفل الحقيقي في update_my_cafe وset_cafe_logo، pv_0068 وpv_0069)
  const [lock, setLock] = useState<Lock | null>(null);
  const [ident, setIdent] = useState<Lock | null>(null);
  const loadLock = useCallback(async () => {
    const { data } = await sb.rpc('theme_state', { p_cafe: business.id });
    const d = data as (Lock & { ident?: Lock }) | null;
    setLock(d); setIdent(d?.ident || null);
  }, [business.id]);
  useEffect(() => { loadLock(); }, [loadLock]);
  const locked = !!lock?.next_at;
  const identLocked = !!ident?.next_at;
  // عند تبديل الفرع تُقرأ قيمه هو
  useEffect(() => { setName(business.name); setColor(business.brand_color || PRESETS[0]); setErr(''); }, [business.id, business.name, business.brand_color]);
  const canLogo = !!business.modules?.menu;
  const dirty = name.trim() !== business.name || color.toLowerCase() !== (business.brand_color || '').toLowerCase();
  const initial = [...(name.trim() || business.name)][0] || '؟';

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (n.length < 2 || n.length > 80) { setErr('الاسم من حرفين إلى 80 حرفاً.'); return; }
    if (!/^#[0-9a-f]{6}$/i.test(color)) { setErr('اختر لوناً صالحاً.'); return; }
    const colorChanged = color.toLowerCase() !== (business.brand_color || '').toLowerCase();
    const notes = [colorChanged && lockWarn(lock, 'للون الهوية'), n !== business.name && lockWarn(ident, 'للاسم والشعار')].filter(Boolean);
    if (notes.length && !(await dialogs.confirm(`${notes.join(' ')} هل تحفظ؟`, { ok: 'حفظ', danger: false }))) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('update_my_cafe', { p_cafe: business.id, p_name: n, p_color: color });
    if (!error && color.toLowerCase() !== (business.brand_color || '').toLowerCase()) {
      // شريط العروض يتبع لون الهوية افتراضياً: نُعيد لونه إلى «لون الهوية» عند تغيير لون الواجهة، ونُبقي سرعته وإضاءته
      try {
        const { data: m } = await sb.rpc('public_menu', { p_slug: business.slug });
        const ts = ((m as { tape_style?: Record<string, unknown> } | null)?.tape_style) || {};
        await sb.rpc('tape_style_save', { p_cafe: business.id, p_style: { ...ts, tape_color: null } });
      } catch { /* لا يمنع حفظ الهوية */ }
    }
    setBusy(false);
    loadLock();
    if (error) { setErr(errText(error)); return; }
    await refresh();
    toast('حُفظت هوية النشاط، وظهرت للزبائن الآن (وشريط العروض بلون الهوية)');
  }
  async function pickLogo(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { toast('اختر صورة PNG أو JPG أو WEBP.', true); return; }
    // رفع أول شعار مجاني؛ تغييره يُحسب من تغييرات الاسم والشعار
    const warn = business.logo_url ? lockWarn(ident, 'للاسم والشعار') : '';
    if (warn && !(await dialogs.confirm(`${warn} هل تغيّر الشعار؟`, { ok: 'تغيير الشعار', danger: false }))) return;
    setLogoBusy(true);
    try {
      const path = await uploadImage(business.id, f, 512);
      const { data: prev, error } = await sb.rpc('set_cafe_logo', { p_cafe: business.id, p_path: path });
      if (error) { await removeImages([path]); throw new Error(errText(error)); }
      await removeImages([prev as string]);
      await refresh();
      toast('تم تحديث الشعار');
    } catch (e) { toast((e as Error).message, true); }
    setLogoBusy(false);
  }
  async function dropLogo() {
    const warn = lockWarn(ident, 'للاسم والشعار');
    if (!(await dialogs.confirm(`حذف الشعار؟ يظهر الحرف الأول من الاسم مكانه.${warn ? ` ${warn}` : ''}`, { ok: 'حذف', danger: true }))) return;
    setLogoBusy(true);
    const { data: prev, error } = await sb.rpc('set_cafe_logo', { p_cafe: business.id, p_path: '' });
    if (error) toast(errText(error), true);
    else { await removeImages([prev as string]); await refresh(); toast('حُذف الشعار'); }
    setLogoBusy(false);
  }

  return (
    <section className="card panel form set-card" aria-labelledby="set-id">
      <h3 id="set-id"><Palette size={18} /> هوية النشاط</h3>
      <p className="muted small">الاسم واللون والشعار تظهر في صفحة الزبائن والفواتير ورموز QR{business.parent_id ? '، وهي خاصة بهذا الفرع' : ''}.</p>
      <div className="set-id">
        <div className="set-preview" style={{ '--biz': color } as CSSProperties} aria-label="معاينة">
          <span className="biz-mark set-mark">{business.logo_url ? <img src={mediaUrl(business.logo_url)} alt="" /> : initial}</span>
          <b>{name.trim() || business.name}</b>
          <span className="set-pill">اطلب الآن</span>
        </div>
        {canLogo && (
          <div className="row row-start">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
            <button className="btn btn-sm" type="button" disabled={logoBusy || (identLocked && !!business.logo_url)} onClick={() => file.current?.click()}><ImagePlus size={15} /> {logoBusy ? 'جارٍ الرفع…' : business.logo_url ? 'تغيير الشعار' : 'رفع شعار'}</button>
            {business.logo_url && <button className="btn btn-sm btn-ghost" type="button" disabled={logoBusy || identLocked} onClick={dropLogo}><Trash2 size={15} /> حذف الشعار</button>}
          </div>
        )}
      </div>
      <form className="form" onSubmit={save} noValidate>
        <label className="field"><span>اسم النشاط</span>
          <input className="input" maxLength={80} value={name} disabled={identLocked} onChange={(e) => setName(e.target.value)} autoComplete="organization" />
        </label>
        <LockNote lock={ident} what="اسم النشاط والشعار" business={business} />
        <div className="field">
          <span id="set-color">لون الهوية</span>
          <div className="set-colors" role="radiogroup" aria-labelledby="set-color">
            {PRESETS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color.toLowerCase() === c} aria-label={c} className="set-swatch" disabled={locked} style={{ '--sw': c } as CSSProperties} onClick={() => setColor(c)}>
                {color.toLowerCase() === c && <Check size={16} aria-hidden />}
              </button>
            ))}
            <label className="set-swatch set-custom" title="لون آخر" style={{ '--sw': color } as CSSProperties}>
              <input type="color" disabled={locked} value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'} onChange={(e) => setColor(e.target.value)} aria-label="لون آخر" />
            </label>
          </div>
          <LockNote lock={lock} what="لون الهوية" business={business} />
          {tooLight(color) && <small className="tone-warn">هذا اللون فاتح: الكتابة البيضاء فوقه قد لا تُقرأ جيداً.</small>}
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row row-start">
          <button className="btn btn-primary" type="submit" disabled={busy || !dirty}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
          {dirty && <button className="btn btn-ghost" type="button" onClick={() => { setName(business.name); setColor(business.brand_color); setErr(''); }}>تراجع</button>}
        </div>
      </form>
    </section>
  );
}

function Subscription() {
  const { business: b, profile } = useBusiness();
  const product = useProductSettings();
  const names = new Map((product?.addons || []).map((a) => [a.id, a.name]));
  const kindTools = toolsFor(b, profile);
  // الوحدات التي لا تناسب نوع النشاط (مطبخ للمتجر، طلاب للمقهى…) لا تُعرض ضمن «المفتوح»
  const fits = (k: string) => kindTools.some((t) => t.module === k) || ['accounting', 'branch', 'ai', 'credit', 'suppliers'].includes(k);
  const open = Object.entries(b.modules || {}).filter(([k, v]) => v && fits(k)).map(([k]) => names.get(k) || MODULE_LABEL[k] || k);
  const end = b.ends_at ? new Date(b.ends_at) : null;
  const days = end ? Math.ceil((end.getTime() - Date.now()) / 864e5) : 0;
  const state = b.suspended ? { cls: 'is-bad', t: 'موقوف' } : b.trial && b.state === 'active' ? { cls: 'is-gold', t: 'تجريبي' } : b.state === 'active' ? { cls: 'is-ok', t: 'فعّال' } : b.state === 'grace' ? { cls: 'is-warn', t: 'في مهلة التجديد' } : { cls: 'is-bad', t: 'منتهٍ' };
  return (
    <section className="card panel form set-card" aria-labelledby="set-sub">
      <h3 id="set-sub"><ShieldCheck size={18} /> الاشتراك <span className={`badge ${state.cls}`}>{state.t}</span></h3>
      {b.suspended ? <p className="muted">الحساب موقوف مؤقتاً. تواصل معنا لإعادة تشغيله، وبياناتك كلها محفوظة.</p> : end ? <p>{b.state === 'active' ? 'ينتهي في' : 'انتهى في'} <b>{fmtDay(end)}</b>{b.state === 'active' && days > 0 && <span className="muted"> · بقي {days} {days === 1 ? 'يوم' : days <= 10 ? 'أيام' : 'يوماً'}</span>}</p> : <p className="muted">لا يوجد تاريخ انتهاء.</p>}
      {open.length > 0 && <div className="chips">{open.map((n) => <span key={n} className="chip set-chip">{n}</span>)}</div>}
      <p className="muted small">للتجديد أو لإضافة أداة جديدة تواصل معنا.</p>
    </section>
  );
}

function Appearance() {
  const { mode, setMode } = useTheme();
  const opts: Array<[ThemeMode, string]> = [['auto', 'تلقائي'], ['light', 'نهاري'], ['dark', 'ليلي']];
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  return (
    <section className="card panel form set-card" aria-labelledby="set-look">
      <h3 id="set-look"><Icon size={18} /> المظهر</h3>
      <Seg label="الوضع" value={mode} options={opts} onChange={setMode} />
      <p className="muted small">{mode === 'auto' ? 'يتبع إعداد هذا الجهاز: ليلي إن كان الجهاز على الوضع الداكن.' : 'يُحفظ اختيارك على هذا الجهاز.'}</p>
    </section>
  );
}

function Account() {
  const { session, signOut } = useSession();
  const { business } = useBusiness();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8) { setErr('كلمة المرور 8 أحرف على الأقل.'); return; }
    if (pw !== pw2) { setErr('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true); setErr('');
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      setErr(/different|same/i.test(error.message) ? 'اختر كلمة مرور مختلفة عن الحالية.'
        : /weak|short|characters/i.test(error.message) ? 'كلمة المرور ضعيفة: اجعلها أطول وامزج الحروف بالأرقام.'
        : /reauth|recent/i.test(error.message) ? 'لأمان حسابك: سجّل الخروج ثم ادخل من جديد، وبعدها غيّر كلمة المرور.'
        : errText(error));
      return;
    }
    setPw(''); setPw2(''); setOpen(false);
    toast('تم تغيير كلمة المرور');
  }
  return (
    <section className="card panel form set-card" aria-labelledby="set-me">
      <h3 id="set-me"><UserRound size={18} /> حسابي</h3>
      <div className="set-me">
        <div><b>{business.member_name || ROLE_LABEL[business.role]}</b>{business.member_name && <small className="muted">{ROLE_LABEL[business.role]}</small>}</div>
        {session?.user.email && <code className="set-mail" dir="ltr">{session.user.email}</code>}
      </div>
      {open ? (
        <form className="form" onSubmit={change} noValidate>
          <label className="field"><span>كلمة المرور الجديدة</span>
            <input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="field"><span>أعد كتابتها</span>
            <input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          {err && <p className="form-error" role="alert">{err}</p>}
          <div className="row row-start">
            <button className="btn btn-primary" type="submit" disabled={busy}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور'}</button>
            <button className="btn btn-ghost" type="button" onClick={() => { setOpen(false); setPw(''); setPw2(''); setErr(''); }}>إلغاء</button>
          </div>
        </form>
      ) : (
        <div className="row row-start">
          <button className="btn btn-sm" type="button" onClick={() => setOpen(true)}><KeyRound size={15} /> تغيير كلمة المرور</button>
          <button className="btn btn-sm btn-ghost" type="button" onClick={signOut}><LogOut size={15} /> تسجيل الخروج</button>
        </div>
      )}
    </section>
  );
}

const tableBiz = (b: Business, dineIn: boolean) => dineIn && !!b.modules?.orders;
function Notifications() {
  const { business: b, profile } = useBusiness();
  const boss = b.role === 'owner' || b.role === 'manager';
  const options: PushOption[] = [];
  if (b.modules?.orders) options.push(['order', 'الطلبات الجديدة', 'كل طلب يرسله الزبون من صفحته']);
  if (tableBiz(b, profile.dineIn) && b.role !== 'kitchen') options.push(['call', 'نداءات الطاولات', 'الكرسون، والحساب، والفحم']);
  if (b.role !== 'kitchen') options.push(['approval', 'الموافقات', boss ? 'عندما يطلب الكاشير إلغاءً أو تعديلاً' : 'قرار المدير على طلباتك']);
  if (boss) options.push(['team', 'الفريق', 'تأخر موظف عن دوامه، وحضور المتأخرين']);
  if (boss && b.modules?.accounting) options.push(['report', 'التقرير اليومي', 'المبيعات والصافي وفرق الصندوق، في الموعد الذي تختاره']);
  if (!options.length) return null;
  return (
    <section className="card panel form set-card" id="push" aria-labelledby="set-push">
      <h3 id="set-push"><BellRing size={18} /> إشعارات الجوال</h3>
      <PushPanel options={options} locked={!boss} />
    </section>
  );
}

export default function Settings() {
  const { business, profile } = useBusiness();
  const boss = business.role === 'owner' || business.role === 'manager';
  const tools = toolsFor(business, profile);
  const has = (id: string) => tools.some((t) => t.id === id);
  const links = SHORTCUTS.filter((s) => has(s.id)).map((s) => ({ ...s, tool: tools.find((t) => t.id === s.id)! }));
  const { hash } = useLocation();
  useEffect(() => { if (hash === '#push') document.getElementById('push')?.scrollIntoView({ block: 'center' }); }, [hash]);
  return (
    <div className="set-page">
      <PageHead title="الإعدادات" sub={boss ? `كل إعدادات ${profile.place} في مكان واحد.` : 'مظهر البرنامج وحسابك.'} />
      <div className="set-grid">
        {boss && <Identity />}
        {boss && has('orders') && (
          <section className="card panel form set-card" aria-labelledby="set-orders">
            <h3 id="set-orders"><ReceiptText size={18} /> {profile.dineIn ? 'الطاولات والطلبات' : 'الطلبات'}</h3>
            <p className="muted small">{profile.dineIn ? 'عدد الطاولات وأسماؤها، واستقبال الطلبات من صفحة الزبائن، والسفري، وأزرار النداء، وتغيير الكاشير للسعر.' : 'استقبال الطلبات من صفحة الزبائن، والاستلام والتوصيل، وتغيير الكاشير للسعر.'}</p>
            <div className="row row-start"><Link className="btn btn-sm" to="/orders?settings=1">فتح الإعدادات <ArrowLeft size={15} /></Link></div>
          </section>
        )}
        {boss && <Subscription />}
        <Notifications />
        <Appearance />
        <Account />
      </div>
      {links.length > 0 && (
        <section className="section" aria-labelledby="set-more">
          <h3 id="set-more">إعدادات أخرى</h3>
          <div className="set-links">
            {links.map(({ id, hint, to, tool }) => {
              const Icon = tool.icon;
              return (
                <Link key={id} to={to || tool.path!} className="card set-link">
                  <span className="set-link-ico"><Icon size={18} aria-hidden /></span>
                  <span className="set-link-text"><b>{tool.label(profile)}</b><small className="muted">{typeof hint === 'function' ? hint(profile) : hint}</small></span>
                  <ArrowLeft size={16} className="set-link-go" aria-hidden />
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
