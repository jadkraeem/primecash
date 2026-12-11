// =========================================================
// برايم كاش — نقطة البداية: الجلسة، والتوجيه بين الشاشات.
// =========================================================
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { SessionProvider, useSession } from './session/session';
import { ToastProvider } from './ui/toast';
import { Spinner, StateBox } from './ui/states';
import { Credit, Logo } from './ui/brand';
import Shell from './ui/Shell';
import Login from './pages/Login';
import Home from './pages/Home';
import { PRIMEVIEW_APP } from './lib/config';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';

/** البوابة: تحميل ← دخول ← حساب ← الهيكل */
function Gate() {
  const { status, error, reload, signOut } = useSession();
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
        <StateBox title="لا يوجد نشاط مرتبط بحسابك بعد">
          <p>فعّل اشتراكك برمز التفعيل من تطبيق PrimeView، ثم عد إلى هنا.</p>
          <div className="row"><a className="btn btn-primary" href={PRIMEVIEW_APP}>لديّ رمز تفعيل</a><button className="btn btn-ghost" type="button" onClick={signOut}>خروج</button></div>
        </StateBox>
        <Credit />
      </div>
    );
  }
  return <Shell />;
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <Gate />,
    children: [
      { index: true, element: <Home /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </SessionProvider>
  </StrictMode>,
);

// تطبيق قابل للتثبيت: عامل الخدمة (الشبكة أولاً، والنسخة المحفوظة عند الانقطاع)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => { /* التطبيق يعمل دونه */ });
}
