// =========================================================
// الهيكل: قائمة جانبية (الأدوات حسب الدور والاشتراك ونوع النشاط) + شريط علوي + المحتوى.
// =========================================================
import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { CircleHelp, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useSession, useBusiness } from '../session/session';
import { ROLE_LABEL, type Business } from '../session/types';
import { groupLabel, toolsFor, type Group, type Tool } from '../lib/tools';
import { SUPABASE_URL } from '../lib/config';
import { ClaimAccount, PushAlways } from './StaffApp';
import type { PushKind } from '../lib/push';
import { applyBrand } from '../lib/brandTheme';
import { Credit, Logo } from './brand';
import { useTheme } from './theme';
import { SubBanner } from './SubBanner';
import { useProductSettings } from '../lib/settings';
import { Megaphone } from 'lucide-react';
import { runDueBackup } from '../lib/backup';
import { useToast } from './toast';
import { Spinner } from './states';
import { sb } from '../lib/supabase';
import { cacheSet, useOutbox } from '../lib/offline';
import { PushHint } from './PushHint';
import { nativePushListen } from '../lib/native';
import { DutyBar, OffDuty } from './Duty';

const mediaUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/cafe-media/${path.split('/').map(encodeURIComponent).join('/')}`;
// شريط التنقل السفلي (الجوال واللوحي): أهم ثلاث أدوات للدور، بالرموز فقط، وزر رابع يفتح القائمة كاملة
const DOCK_ORDER = ['dashboard', 'orders', 'school', 'cash', 'calls', 'kitchen', 'catalog', 'inventory', 'reports', 'credit'];
const dockOf = (tools: Tool[]) => DOCK_ORDER.map((id) => tools.find((t) => t.id === id)).filter((t): t is Tool => !!t).slice(0, 3);

const branchLabel = (b: Business) => (b.parent_id ? `فرع ${b.branch_label || b.name}` : `${b.name} (الرئيسي)`);

function BusinessCard() {
  const { businesses, switchTo } = useSession();
  const { business, profile } = useBusiness();
  const initial = [...business.name.trim()][0] || '؟';
  return (
    <div className="biz">
      <span className="biz-mark" style={{ '--biz': business.brand_color } as CSSProperties}>
        {business.logo_url ? <img src={mediaUrl(business.logo_url)} alt="" /> : initial}
      </span>
      <div className="biz-text">
        <b>{business.name}</b>
        <small>{profile.label}</small>
      </div>
      {businesses.length > 1 && (
        <select className="input input-sm biz-switch" aria-label="الفرع الحالي" value={business.id} onChange={(e) => switchTo(e.target.value)}>
          {businesses.map((b) => <option key={b.id} value={b.id}>{branchLabel(b)}</option>)}
        </select>
      )}
    </div>
  );
}

/** يرسل الطلبات المحفوظة على الجهاز من أي صفحة (شاشة الطلبات ترسلها بنفسها) */
function OutboxSync({ cafeId }: { cafeId: string }) {
  const toast = useToast();
  useOutbox<{ no: number | string }>(cafeId, {
    onSent: (o) => toast(`وصل الطلب المحفوظ: #${o.no}`),
    onFailed: (_it, msg) => toast(`لم يُقبل طلب محفوظ: ${msg}. راجعه في شاشة الطلبات.`, true),
    onAuxSent: (it) => toast(`وصل إلى النظام: ${it.title}`),
    onAuxFailed: (it, msg) => toast(`لم يُقبل «${it.title}»: ${msg}. راجعه في شاشة ${it.op === 'pay' ? 'الطلبات' : 'الصندوق'}.`, true),
  });
  return null;
}

/** حالة الصندوق تُحفظ على الجهاز مسبقاً، كي تفتح صفحته وتُسجَّل المصاريف إن انقطع الإنترنت */
function CashCache({ cafeId }: { cafeId: string }) {
  useEffect(() => {
    sb.rpc('shift_current', { p_cafe: cafeId }).then(({ data, error }) => { if (!error) cacheSet(`shift-${cafeId}`, data); });
  }, [cafeId]);
  return null;
}

/** نقرة على إشعار والبرنامج مفتوح: إلى فرع الحدث وشاشته */
function PushOpen() {
  const nav = useNavigate();
  const { businesses, business, switchTo } = useSession();
  const at = useRef({ businesses, id: business?.id });
  useEffect(() => { at.current = { businesses, id: business?.id }; });
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.data?.type !== 'pc-open') return;
      const { path, cafe } = e.data as { path?: string; cafe?: string };
      if (cafe && cafe !== at.current.id && at.current.businesses.some((b) => b.id === cafe)) switchTo(cafe);
      if (path) nav(`/${path}`);
    };
    navigator.serviceWorker?.addEventListener('message', on);
    // تطبيق أندرويد: نقرة على التنبيه تفتح شاشته
    const off = nativePushListen((path, cafe) => on(new MessageEvent('message', { data: { type: 'pc-open', path, cafe } })));
    return () => { navigator.serviceWorker?.removeEventListener('message', on); off(); };
  }, [nav, switchTo]);
  return null;
}

export default function Shell() {
  const { signOut, refresh } = useSession();
  const { business, profile } = useBusiness();
  // الدوام: لغير المالك فقط؛ خارج الدوام المقفل تظهر شاشة القفل بدل الأدوات
  const duty = business.role !== 'owner' ? business.duty : null;
  const locked = !!duty && !duty.on;
  // بداية الدوام ونهايته والسماح المؤقت تتغير مع الوقت: تحديث هادئ كل دقيقة
  const hasDuty = !!duty;
  useEffect(() => {
    if (!hasDuty) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 60000);
    return () => clearInterval(t);
  }, [hasDuty, refresh]);
  // اللوحة بلون هوية النشاط المختار في الإعدادات، وتعود للون الأصلي عند الخروج
  // الكاشير والمطبخ: الإشعارات دائمة (تصل والتطبيق مغلق) ولا زر إيقاف لهم
  const staffPush: PushKind[] = business.role === 'cashier'
    ? [...(business.modules?.orders ? ['order' as const] : []), ...(business.modules?.orders && profile.dineIn ? ['call' as const] : []), 'approval' as const, 'team' as const]
    : business.role === 'kitchen' ? [...(business.modules?.orders ? ['order' as const] : []), 'team' as const] : [];
  useEffect(() => { applyBrand(business.brand_color); return () => applyBrand(null); }, [business.brand_color]);
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const settings = useProductSettings();
  const loc = useLocation();
  const tools = toolsFor(business, profile);
  const groups = [...new Set(tools.map((t) => t.group))] as Group[];
  const dock = tools.length > 1 && !locked ? dockOf(tools) : [];
  const dockOn = dock.findIndex((t) => t.path === loc.pathname);
  // الجزيرة تنكمش عند النزول في الصفحة وتتمدد عند الصعود أو اللمس
  const [mini, setMini] = useState(false);
  useEffect(() => {
    if (!dock.length) return;
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setMini(y > last && y > 120);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [dock.length]);
  useEffect(() => { setMini(false); }, [loc.pathname]);

  useEffect(() => { setOpen(false); }, [loc.pathname]);
  // النسخة الاحتياطية التلقائية على جهاز المالك: عند الفتح، ثم كل 10 دقائق
  const toast = useToast();
  useEffect(() => {
    const run = () => runDueBackup(business, (m) => toast(m));
    const t0 = setTimeout(run, 5000), t = setInterval(run, 600000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [business, toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`shell${open ? ' side-open' : ''}${dock.length ? ' has-dock' : ''}`}>
      <aside className="side" aria-label="القائمة">
        <div className="side-head">
          <Logo size="sm" sub={false} />
          <button className="icon-btn side-close" type="button" onClick={() => setOpen(false)} aria-label="إغلاق القائمة"><X size={18} /></button>
        </div>
        <BusinessCard />
        <nav className="side-nav">
          {groups.map((g, gi) => (
            <div className="side-group" key={g} style={{ '--d': gi } as CSSProperties}>
              <div className="side-title">{groupLabel(g, profile)}</div>
              {tools.filter((t) => t.group === g).map((t) => {
                const Icon = t.icon;
                return (
                  <NavLink key={t.id} to={t.path} end className={({ isActive }) => `side-link${isActive ? ' is-on' : ''}`}>
                    <Icon size={18} aria-hidden /> <span>{t.label(profile)}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-user">
          <div><b>{business.member_name || business.name}</b><small>{ROLE_LABEL[business.role]}</small></div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={signOut}><LogOut size={16} /> خروج</button>
        </div>
        <Credit />
      </aside>
      <div className="side-overlay" onClick={() => setOpen(false)} aria-hidden />
      <div className="main">
        <header className="top">
          {tools.length > 1 && <button className="icon-btn burger" type="button" onClick={() => setOpen(true)} aria-label="فتح القائمة"><Menu size={20} /></button>}
          <h1 className="top-title">{business.name}</h1>
          <span className="spacer" />
          {loc.pathname !== '/help' && business.role !== 'kitchen' && <Link className="icon-btn" to={`/help?t=${tools.find((t) => t.path === loc.pathname)?.id || 'home'}`} aria-label="تعليمات هذه الصفحة"><CircleHelp size={18} /></Link>}
          <button className="icon-btn" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>
        <main className="page">
          {staffPush.length > 0 && <PushAlways kinds={staffPush} />}
          {business.role === 'kitchen' && <ClaimAccount />}
          {settings?.notice && <div className="banner is-info" role="status"><Megaphone size={18} /> {settings.notice}</div>}
          {!business.external && <SubBanner />}
          <PushOpen />
          <PushHint />
          {loc.pathname !== '/orders' && <OutboxSync key={business.id} cafeId={business.id} />}
          {!!business.modules?.accounting && business.role !== 'kitchen' && <CashCache cafeId={business.id} />}
          {/* المفتاح = الفرع والمسار: تبديل الفرع يبدأ الصفحة من جديد فلا تبقى بيانات الفرع السابق */}
          {duty && !locked && <DutyBar cafe={business.id} duty={duty} onChange={refresh} />}
          {locked && duty ? <OffDuty cafe={business.id} name={business.member_name || ''} duty={duty} onChange={refresh} onOut={signOut} /> : (
            <div key={`${business.id}:${loc.pathname}`} className="page-in">
              <Suspense fallback={<Spinner />}><Outlet /></Suspense>
            </div>
          )}
        </main>
      </div>
      {dock.length > 0 && (
        <nav className={`dock${mini && !open ? ' is-mini' : ''}`} aria-label="التنقل السريع"
          onClickCapture={(e) => { if (mini && !open) { e.preventDefault(); e.stopPropagation(); setMini(false); } }}>
          {dock.map((t) => {
            const Icon = t.icon;
            return (
              <NavLink key={t.id} to={t.path} end className={({ isActive }) => `dock-btn${isActive && !open ? ' is-on' : ''}`} aria-label={t.label(profile)} title={t.label(profile)} onClick={() => setOpen(false)}>
                <Icon size={22} aria-hidden />
              </NavLink>
            );
          })}
          <button type="button" className={`dock-btn dock-menu${open ? ' is-on' : ''}${dockOn < 0 ? ' dock-keep' : ''}`} aria-label={open ? 'إغلاق القائمة' : 'كل الأدوات'} title={open ? 'إغلاق القائمة' : 'كل الأدوات'} aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="dock-ico"><Menu size={22} aria-hidden /></span>
            <span className="dock-ico dock-x"><X size={22} aria-hidden /></span>
          </button>
        </nav>
      )}
    </div>
  );
}
