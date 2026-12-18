// =========================================================
// برايم كاش — نقطة البداية: الجلسة، والتوجيه بين الشاشات.
// =========================================================
import { lazy, StrictMode, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, Navigate, RouterProvider } from 'react-router';
import { SessionProvider, useSession } from './session/session';
import { ToastProvider } from './ui/toast';
import { Spinner, StateBox } from './ui/states';
import { Credit, Logo } from './ui/brand';
import Shell from './ui/Shell';
import Login from './pages/Login';
import Home from './pages/Home';
import { DialogProvider } from './ui/dialog';
import { ToolGate } from './ui/kit';
import { RouteError } from './ui/RouteError';
import { sb } from './lib/supabase';
import { watchErrors } from './lib/errors';
import { APP_BASE, AUTH_STORAGE_KEY, BASE, OLD_STAFF, STAFF_APP, STAFF_URL } from './lib/config';
import { isNative } from './lib/native';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';

watchErrors();

// كل أداة تُحمَّل عند فتحها فقط (فتح أول أسرع)، ثم تُجهَّز البقية بهدوء في الخلفية فيصير التنقل فورياً
const loaders: Array<() => Promise<unknown>> = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lz<T extends ComponentType<any>>(f: () => Promise<{ default: T }>) { loaders.push(f); return lazy(f); }
const Cash = lz(() => import('./pages/Cash'));
const Reports = lz(() => import('./pages/Reports'));
const Items = lz(() => import('./pages/Items'));
const Payroll = lz(() => import('./pages/Payroll'));
const Fx = lz(() => import('./pages/Fx'));
const Ledger = lz(() => import('./pages/Ledger'));
const School = lz(() => import('./pages/School'));
const Preorders = lz(() => import('./pages/Preorders'));
const Team = lz(() => import('./pages/Team'));
const TeamLogin = lz(() => import('./pages/TeamLogin'));
const Calls = lz(() => import('./pages/Calls'));
const Tables = lz(() => import('./pages/Tables'));
const Catalog = lz(() => import('./pages/Catalog'));
const Inventory = lz(() => import('./pages/Inventory'));
const Orders = lz(() => import('./pages/orders/Orders'));
const Kitchen = lz(() => import('./pages/orders/Kitchen'));
const Printer = lz(() => import('./pages/Printer'));
const Loyalty = lz(() => import('./pages/Loyalty'));
const Backup = lz(() => import('./pages/Backup'));
const SettingsPage = lz(() => import('./pages/Settings'));
const Nfc = lz(() => import('./pages/Nfc'));
const Wifi = lz(() => import('./pages/Wifi'));
const Schedule = lz(() => import('./pages/Schedule'));
const Branches = lz(() => import('./pages/Branches'));
const Promo = lz(() => import('./pages/Promo'));
const PrintLog = lz(() => import('./pages/PrintLog'));
const Signup = lz(() => import('./pages/Signup'));
const Help = lz(() => import('./pages/Help'));
const Support = lz(() => import('./pages/Support'));
const Trial = lz(() => import('./pages/Trial'));
const Activate = lz(() => import('./pages/Activate'));
const Forgot = lz(() => import('./pages/Password').then((m) => ({ default: m.Forgot })));
const Reset = lz(() => import('./pages/Password').then((m) => ({ default: m.Reset })));
const Pin = lz(() => import('./pages/Pin'));
const Hall = lz(() => import('./pages/Hall'));
const Approvals = lz(() => import('./pages/Approvals'));
const Audit = lz(() => import('./pages/Audit'));
const Permissions = lz(() => import('./pages/Permissions'));
const warm = () => loaders.forEach((f) => { f().catch(() => undefined); });
if ('requestIdleCallback' in window) window.requestIdleCallback(() => setTimeout(warm, 1500)); else setTimeout(warm, 3000);


/** حساب دون نشاط: مدير PrimeView، أو عامل صالة دخل برمز (له شاشته)، أو حساب ينتظر التفعيل */
function useWho(userId?: string) {
  const [who, setWho] = useState<'wait' | 'admin' | 'hall' | 'none'>('wait');
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    Promise.all([sb.from('pv_admins').select('user_id').eq('user_id', userId).maybeSingle(), sb.rpc('hall_me')])
      .then(([a, h]) => { if (alive) setWho(a.data ? 'admin' : h.data ? 'hall' : 'none'); })
      // تعذّر الفحص (اتصال ضعيف): لا نترك الشاشة تدور بلا نهاية
      .catch(() => { if (alive) setWho('none'); });
    return () => { alive = false; };
  }, [userId]);
  return who;
}

// تطبيق الموظفين: ملفّه التعريفي وأيقونته واسمه (حتى لو فُتح من رابط داخلي، فيُثبَّت التطبيق الصحيح)
if (STAFF_APP) {
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', `${APP_BASE}manifest.webmanifest`);
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', `${BASE}icons/staff-apple-touch-icon.png`);
  document.title = 'برايم تيم — فريق العمل';
}

/** البوابة: تحميل ← دخول ← حساب ← الهيكل */
function Gate() {
  const { status, error, reload, signOut, session } = useSession();
  const who = useWho(status === 'no-business' ? session?.user.id : undefined);
  // حسابات إدارة PrimeView لا تدخل برايم كاش ولا نكشف نوع الحساب: خروج صامت ورسالة الخطأ العامة نفسها
  useEffect(() => {
    if (status !== 'no-business' || who !== 'admin') return;
    try { sessionStorage.setItem('pc-deny', '1'); } catch { /* تجاهل */ }
    void signOut();
  }, [status, who, signOut]);
  if (status === 'loading') return <div className="boot"><Logo size="lg" /><Spinner /></div>;
  if (status === 'signed-out') return STAFF_APP ? <Suspense fallback={<div className="boot"><Spinner /></div>}><TeamLogin /></Suspense> : <Login />;
  if (status === 'error') {
    return (
      <div className="boot"><Logo size="lg" />
        <StateBox title="تعذّر تحميل حسابك"><p>{error}</p><button className="btn" type="button" onClick={reload}>إعادة المحاولة</button></StateBox>
      </div>
    );
  }
  if (status === 'no-business') {
    if (who === 'hall') return <Navigate to="/hall" replace />;
    return (
      <div className="boot"><Logo size="lg" />
        {who === 'wait' || who === 'admin' ? <Spinner /> : (
          <StateBox title="لا يوجد نشاط مرتبط بحسابك بعد">
            {STAFF_APP
              ? <p>ربما أُوقف حسابك أو أُزيل من الفريق، أو لم تنضم بعد. اطلب من الإدارة رمز دعوة جديداً.</p>
              : <p>أدخل رمز التفعيل الذي وصلك، أو رمز الموظف الذي أعطاك إياه صاحب العمل.</p>}
            <div className="row">
              <Link className="btn btn-primary" to={STAFF_APP ? '/join' : '/activate'}>{STAFF_APP ? 'الانضمام برمز دعوة' : 'لديّ رمز'}</Link>
              <button className="btn btn-ghost" type="button" onClick={signOut}>خروج</button>
            </div>
          </StateBox>
        )}
        <Credit />
      </div>
    );
  }
  return <Shell />;
}

const router = createBrowserRouter([
  // شاشات خارج الهيكل: الطلب، التفعيل، كلمة المرور، والدخول برمز مع شاشة الصالة
  ...([['signup', Signup], ['trial', Trial], ['activate', Activate], ['forgot', Forgot], ['reset', Reset], ['pin', Pin], ['hall', Hall], ['login', Login], ['join', TeamLogin]] as const).map(([path, Page]) => (
    { path: `/${path}`, element: <Suspense fallback={<div className="boot"><Spinner /></div>}><Page /></Suspense>, errorElement: <RouteError /> }
  )),
  {
    path: '/',
    element: <Gate />,
    errorElement: <RouteError />,
    // الخطأ في صفحة يظهر مكانها، وتبقى القائمة تعمل
    children: [{ errorElement: <RouteError />, children: [
      { index: true, element: <Home /> },
      { path: 'cash', element: <ToolGate id="cash"><Cash /></ToolGate> },
      { path: 'reports', element: <ToolGate id="reports"><Reports /></ToolGate> },
      { path: 'items', element: <ToolGate id="items"><Items /></ToolGate> },
      { path: 'payroll', element: <ToolGate id="payroll"><Payroll /></ToolGate> },
      { path: 'fx', element: <ToolGate id="fx"><Fx /></ToolGate> },
      { path: 'credit', element: <ToolGate id="credit"><Ledger key="credit" mode="credit" /></ToolGate> },
      { path: 'suppliers', element: <ToolGate id="suppliers"><Ledger key="suppliers" mode="suppliers" /></ToolGate> },
      { path: 'school', element: <ToolGate id="school"><School /></ToolGate> },
      { path: 'approvals', element: <ToolGate id="approvals"><Approvals /></ToolGate> },
      { path: 'audit', element: <ToolGate id="audit"><Audit /></ToolGate> },
      { path: 'permissions', element: <ToolGate id="perms"><Permissions /></ToolGate> },
      { path: 'preorders', element: <ToolGate id="preorders"><Preorders /></ToolGate> },
      { path: 'team', element: <ToolGate id="team"><Team /></ToolGate> },
      // الصفحتان القديمتان صارتا ضمن «الفريق والدوام»
      { path: 'staff', element: <Navigate to="/team" replace /> },
      { path: 'codes', element: <Navigate to="/team" replace /> },
      { path: 'calls', element: <ToolGate id="calls"><Calls /></ToolGate> },
      { path: 'tables', element: <ToolGate id="tables"><Tables /></ToolGate> },
      { path: 'catalog', element: <ToolGate id="catalog"><Catalog /></ToolGate> },
      { path: 'inventory', element: <ToolGate id="inventory"><Inventory key="stock" /></ToolGate> },
      { path: 'recipes', element: <ToolGate id="recipes"><Inventory key="recipes" mode="recipes" /></ToolGate> },
      { path: 'orders', element: <ToolGate id="orders"><Orders /></ToolGate> },
      { path: 'kitchen', element: <ToolGate id="kitchen"><Kitchen /></ToolGate> },
      { path: 'printer', element: <ToolGate id="printer"><Printer /></ToolGate> },
      { path: 'printlog', element: <ToolGate id="printlog"><PrintLog /></ToolGate> },
      { path: 'loyalty', element: <ToolGate id="loyalty"><Loyalty /></ToolGate> },
      { path: 'promo', element: <ToolGate id="promo"><Promo /></ToolGate> },
      { path: 'backup', element: <ToolGate id="backup"><Backup /></ToolGate> },
      { path: 'settings', element: <ToolGate id="settings"><SettingsPage /></ToolGate> },
      { path: 'help', element: <ToolGate id="help"><Help /></ToolGate> },
      { path: 'support', element: <ToolGate id="support"><Support /></ToolGate> },
      { path: 'nfc', element: <ToolGate id="nfc"><Nfc /></ToolGate> },
      { path: 'wifi', element: <ToolGate id="wifi"><Wifi /></ToolGate> },
      { path: 'schedule', element: <ToolGate id="schedule"><Schedule /></ToolGate> },
      { path: 'branches', element: <ToolGate id="branches"><Branches /></ToolGate> },
      { path: '*', element: <Navigate to="/" replace /> },
    ] }],
  },
], { basename: APP_BASE.replace(/\/$/, '') || '/' });

// تطبيق أندرويد الشامل: العامل الداخل من «دخول العمال» (جلسة برايم تيم) يعود إلى شاشاته مباشرة عند فتح التطبيق
const WORKER_HOME = isNative() && !STAFF_APP && (() => { try { return !localStorage.getItem(AUTH_STORAGE_KEY) && !!localStorage.getItem('pv-staff-auth'); } catch { return false; } })();
if (WORKER_HOME) location.replace(STAFF_URL);

// الرابط القديم ‎/primecash/staff/: نلغي اشتراك إشعاراته (كي لا تصل مكررة) ثم ننتقل إلى «برايم تيم» بالمسار نفسه.
// الجلسة محفوظة لأن النطاق واحد، فلا يحتاج العامل إلى الدخول من جديد.
if (OLD_STAFF) {
  const to = STAFF_URL + location.pathname.slice(APP_BASE.length) + location.search + location.hash;
  const go = () => location.replace(to);
  (async () => {
    const r = await navigator.serviceWorker?.getRegistration(APP_BASE);
    await (await r?.pushManager.getSubscription())?.unsubscribe();
    await r?.unregister();
  })().catch(() => undefined).finally(go);
  setTimeout(go, 1500);
} else if (!WORKER_HOME) createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <ToastProvider>
        <DialogProvider>
          <RouterProvider router={router} />
        </DialogProvider>
      </ToastProvider>
    </SessionProvider>
  </StrictMode>,
);

// تطبيق قابل للتثبيت: عامل الخدمة (الشبكة أولاً، والنسخة المحفوظة عند الانقطاع)
if ('serviceWorker' in navigator && import.meta.env.PROD && !OLD_STAFF) {
  navigator.serviceWorker.register(`${BASE}sw.js`, { scope: APP_BASE }).catch(() => { /* التطبيق يعمل دونه */ });
}
