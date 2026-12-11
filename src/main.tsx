// =========================================================
// برايم كاش — نقطة البداية: الجلسة، والتوجيه بين الشاشات.
// =========================================================
import { lazy, StrictMode, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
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
import { PRIMEVIEW_APP, PRIMEVIEW_SITE } from './lib/config';
import { sb } from './lib/supabase';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';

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
const Staff = lz(() => import('./pages/Staff'));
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
const Branches = lz(() => import('./pages/Branches'));
const Promo = lz(() => import('./pages/Promo'));
const PrintLog = lz(() => import('./pages/PrintLog'));
const Signup = lz(() => import('./pages/Signup'));
const Approvals = lz(() => import('./pages/Approvals'));
const Audit = lz(() => import('./pages/Audit'));
const warm = () => loaders.forEach((f) => { f().catch(() => undefined); });
if ('requestIdleCallback' in window) window.requestIdleCallback(() => setTimeout(warm, 1500)); else setTimeout(warm, 3000);


/** حساب مدير PrimeView ليس له نشاط: نرشده إلى صفحة إعدادات برايم كاش */
function useIsPvAdmin(userId?: string) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!userId) return;
    sb.from('pv_admins').select('user_id').eq('user_id', userId).maybeSingle().then(({ data }) => setAdmin(!!data));
  }, [userId]);
  return admin;
}

/** البوابة: تحميل ← دخول ← حساب ← الهيكل */
function Gate() {
  const { status, error, reload, signOut, session } = useSession();
  const isAdmin = useIsPvAdmin(status === 'no-business' ? session?.user.id : undefined);
  if (status === 'loading') return <div className="boot"><Logo size="lg" /><Spinner /></div>;
  if (status === 'signed-out') return <Login />;
  if (status === 'error') {
    return (
      <div className="boot"><Logo size="lg" />
        <StateBox title="تعذّر تحميل حسابك"><p>{error}</p><button className="btn" type="button" onClick={reload}>إعادة المحاولة</button></StateBox>
      </div>
    );
  }
  if (status === 'no-business') {
    return (
      <div className="boot"><Logo size="lg" />
        {isAdmin ? (
          <StateBox title="أهلاً بك، هذا حساب إدارة PrimeView">
            <p>إعدادات برايم كاش (الوصف، والرسالة لكل المستخدمين، وأنواع النشاط، ونوع نشاط كل عميل) في صفحة الإعدادات، قسم «برايم كاش».</p>
            <div className="row"><a className="btn btn-primary" href={`${PRIMEVIEW_SITE}admin.html#sec-primecash`}>فتح إعدادات برايم كاش</a><button className="btn btn-ghost" type="button" onClick={signOut}>خروج</button></div>
          </StateBox>
        ) : (
          <StateBox title="لا يوجد نشاط مرتبط بحسابك بعد">
            <p>فعّل اشتراكك برمز التفعيل من تطبيق PrimeView، ثم عد إلى هنا.</p>
            <div className="row"><a className="btn btn-primary" href={PRIMEVIEW_APP}>لديّ رمز تفعيل</a><button className="btn btn-ghost" type="button" onClick={signOut}>خروج</button></div>
          </StateBox>
        )}
        <Credit />
      </div>
    );
  }
  return <Shell />;
}

const router = createBrowserRouter([
  { path: '/signup', element: <Suspense fallback={<Spinner />}><Signup /></Suspense>, errorElement: <RouteError /> },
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
      { path: 'preorders', element: <ToolGate id="preorders"><Preorders /></ToolGate> },
      { path: 'staff', element: <ToolGate id="staff"><Staff /></ToolGate> },
      { path: 'catalog', element: <ToolGate id="catalog"><Catalog /></ToolGate> },
      { path: 'inventory', element: <ToolGate id="inventory"><Inventory /></ToolGate> },
      { path: 'orders', element: <ToolGate id="orders"><Orders /></ToolGate> },
      { path: 'kitchen', element: <ToolGate id="kitchen"><Kitchen /></ToolGate> },
      { path: 'printer', element: <ToolGate id="printer"><Printer /></ToolGate> },
      { path: 'printlog', element: <ToolGate id="printlog"><PrintLog /></ToolGate> },
      { path: 'loyalty', element: <ToolGate id="loyalty"><Loyalty /></ToolGate> },
      { path: 'promo', element: <ToolGate id="promo"><Promo /></ToolGate> },
      { path: 'backup', element: <ToolGate id="backup"><Backup /></ToolGate> },
      { path: 'settings', element: <ToolGate id="settings"><SettingsPage /></ToolGate> },
      { path: 'nfc', element: <ToolGate id="nfc"><Nfc /></ToolGate> },
      { path: 'wifi', element: <ToolGate id="wifi"><Wifi /></ToolGate> },
      { path: 'branches', element: <ToolGate id="branches"><Branches /></ToolGate> },
      { path: '*', element: <Navigate to="/" replace /> },
    ] }],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });

createRoot(document.getElementById('root')!).render(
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
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => { /* التطبيق يعمل دونه */ });
}
