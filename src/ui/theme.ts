// الوضع الليلي والنهاري (الاختيار الأول يتم في public/theme-init.js قبل رسم الصفحة)
// ثلاثة أوضاع: تلقائي (يتبع إعداد الجهاز، ولا يُحفظ شيء)، نهاري، ليلي.
// التبديل ناعم: تلاشٍ بين الوضعين إن دعم المتصفح View Transitions، وإلا انتقال ألوان قصير.
import { useEffect, useState } from 'react';
import { THEME_KEY } from '../lib/config';

export type ThemeMode = 'auto' | 'light' | 'dark';
type VT = Document & { startViewTransition?: (cb: () => void) => unknown };
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const systemTheme = () => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const readMode = (): ThemeMode => {
  try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : 'auto'; } catch { return 'auto'; }
};
const EVT = 'pc-theme';

function paint(next: string) {
  const apply = () => {
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#0c1719' : '#f6efe3');
  };
  if (document.documentElement.dataset.theme === next) return;
  const d = document as VT;
  if (reduced()) apply();
  else if (d.startViewTransition) d.startViewTransition(apply);
  else {
    const root = document.documentElement;
    root.classList.add('theme-anim');
    apply();
    setTimeout(() => root.classList.remove('theme-anim'), 400);
  }
}

export function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  // كل أزرار الوضع في الصفحة تبقى متفقة، والوضع التلقائي يتبع تغيّر إعداد الجهاز
  useEffect(() => {
    const sync = (t?: string) => { setTheme(t || document.documentElement.dataset.theme || 'light'); setModeState(readMode()); };
    const onEvt = (e: Event) => sync((e as CustomEvent<string>).detail);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSys = () => { if (readMode() === 'auto') { paint(systemTheme()); sync(systemTheme()); } };
    window.addEventListener(EVT, onEvt);
    mq?.addEventListener?.('change', onSys);
    return () => { window.removeEventListener(EVT, onEvt); mq?.removeEventListener?.('change', onSys); };
  }, []);
  const setMode = (m: ThemeMode) => {
    try { if (m === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, m); } catch { /* نكمل دون حفظ */ }
    const next = m === 'auto' ? systemTheme() : m;
    paint(next);
    // الحدث يحمل الوضع الجديد لأن تطبيقه داخل View Transition يتأخر قليلاً
    window.dispatchEvent(new CustomEvent(EVT, { detail: next }));
  };
  const toggle = () => setMode(theme === 'dark' ? 'light' : 'dark');
  return { theme, mode, toggle, setMode };
}
