// =========================================================
// لون هوية النشاط في لوحة برايم كاش: الأزرار والروابط والعنصر المختار تأخذ لون النشاط
// بدل أخضر برايم كاش. درجتان محسوبتان من اللون نفسه لتبقى الكتابة مقروءة:
// غامقة في الوضع الفاتح (مع كتابة بيضاء)، وفاتحة في الوضع الداكن (مع كتابة غامقة).
// =========================================================

function hexToHsl(hex: string) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100) };
}

const STYLE_ID = 'pc-brand-vars';

/** يطبّق لون النشاط على اللوحة؛ بلا لون صالح يعود لون برايم كاش الأصلي */
export function applyBrand(hex?: string | null) {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) { el?.remove(); return; }
  const { h, s } = hexToHsl(hex);
  const S = Math.min(85, Math.max(28, s));   // لون رمادي تقريباً يأخذ قليلاً من اللون حتى لا يبدو باهتاً
  const css = `:root{--brand:hsl(${h} ${S}% 28%);--brand-soft:hsl(${h} ${S}% 40% / .13);--on-brand:#ffffff;}
:root[data-theme='dark']{--brand:hsl(${h} ${S}% 62%);--brand-soft:hsl(${h} ${S}% 62% / .16);--on-brand:hsl(${h} ${S}% 9%);}`;
  if (!el) { el = document.createElement('style'); el.id = STYLE_ID; document.head.appendChild(el); }
  if (el.textContent !== css) el.textContent = css;
}
