// الوضع الليلي والنهاري (الاختيار الأول يتم في public/theme-init.js قبل رسم الصفحة)
import { useState } from 'react';
import { THEME_KEY } from '../lib/config';

export function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#0c1719' : '#f6efe3');
    try { localStorage.setItem(THEME_KEY, next); } catch { /* نكمل دون حفظ */ }
    setTheme(next);
  };
  return { theme, toggle };
}
