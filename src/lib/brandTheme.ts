// =========================================================
// ثيمة النشاط في لوحة برايم كاش: الخلفيات والبطاقات والأزرار والروابط والرسوم تأخذ لون النشاط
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
  // اللوحة كلها تأخذ ثيمة النشاط: الخلفيات والبطاقات والخطوط والتدرّج والرسوم، لا الأزرار فقط.
  // درجات الخلفية خفيفة الإشباع حتى تبقى الكتابة مقروءة في الوضعين.
  const h2 = (h + 22) % 360;
  const css = `:root{--brand:hsl(${h} ${S}% 28%);--brand-soft:hsl(${h} ${S}% 40% / .13);--on-brand:#ffffff;
--bg:hsl(${h} 30% 94%);--bg-2:hsl(${h} 26% 90%);--card:hsl(${h} 40% 98.5%);--card-2:hsl(${h} 32% 96%);--line:hsl(${h} 22% 83%);
--text:hsl(${h} 25% 13%);--muted:hsl(${h} 8% 38%);
--emerald:hsl(${h} ${S}% 36%);--emerald-ink:hsl(${h} ${S}% 26%);--teal:hsl(${h2} ${S}% 42%);--sky:hsl(${h2} ${S}% 55%);
--grad:linear-gradient(120deg,hsl(${h} ${S}% 26%) 0%,hsl(${h} ${S}% 36%) 50%,hsl(${h2} ${S}% 44%) 100%);
--shadow:0 1px 2px hsl(${h} 30% 15% / .06),0 8px 24px hsl(${h} 30% 15% / .05);}
:root[data-theme='dark']{--brand:hsl(${h} ${S}% 62%);--brand-soft:hsl(${h} ${S}% 62% / .16);--on-brand:hsl(${h} ${S}% 9%);
--bg:hsl(${h} 28% 7%);--bg-2:hsl(${h} 28% 5.5%);--card:hsl(${h} 26% 10.5%);--card-2:hsl(${h} 24% 13%);--line:hsl(${h} 20% 19%);
--text:hsl(${h} 14% 94%);--muted:hsl(${h} 10% 67%);
--emerald:hsl(${h} ${S}% 52%);--emerald-ink:hsl(${h} ${S}% 62%);--teal:hsl(${h2} ${S}% 56%);--sky:hsl(${h2} ${S}% 68%);
--grad:linear-gradient(120deg,hsl(${h} ${S}% 30%) 0%,hsl(${h} ${S}% 38%) 50%,hsl(${h2} ${S}% 44%) 100%);}`;
  if (!el) { el = document.createElement('style'); el.id = STYLE_ID; document.head.appendChild(el); }
  if (el.textContent !== css) el.textContent = css;
}
