// الوضع الليلي والنهاري (الاختيار الأول يتم في public/theme-init.js قبل رسم الصفحة)
// التبديل ناعم: تلاشٍ بين الوضعين إن دعم المتصفح View Transitions، وإلا انتقال ألوان قصير.
import { useState } from 'react';
import { THEME_KEY } from '../lib/config';

type VT = Document & { startViewTransition?: (cb: () => void) => unknown };
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = next;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#0c1719' : '#f6efe3');
    };
    try { localStorage.setItem(THEME_KEY, next); } catch { /* نكمل دون حفظ */ }
    const d = document as VT;
    if (reduced()) apply();
    else if (d.startViewTransition) d.startViewTransition(apply);
    else {
      const root = document.documentElement;
      root.classList.add('theme-anim');
      apply();
      setTimeout(() => root.classList.remove('theme-anim'), 400);
    }
    setTheme(next);
  };
  return { theme, toggle };
}
