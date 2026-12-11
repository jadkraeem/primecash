// =========================================================
// مظهر الشريط المائل في منيو الزبون (نسخة من tape-style.js في PrimeView حتى تطابق المعاينة المنيو).
// الإعدادات: tape_speed 1..10 · tape_color #rrggbb أو null (لون النشاط) · tape_bright -30..30 · tape_glow 0..100
// =========================================================
export interface TapeStyle { tape_speed: number; tape_color: string | null; tape_bright: number; tape_glow: number }
export const TAPE_DEFAULT: TapeStyle = { tape_speed: 4, tape_color: null, tape_bright: 0, tape_glow: 0 };
const PX_PER_SEC = [22, 32, 44, 55, 68, 82, 98, 118, 142, 170];
export const TAPE_PRESETS: Array<[string, string]> = [
  ['زمردي', '#064e3b'], ['زمردي غامق', '#032e24'], ['ذهبي', '#c9a45c'], ['بترولي', '#0a5560'], ['كحلي', '#12335c'],
  ['بنفسجي', '#3d2163'], ['عنّابي', '#5c1a2c'], ['بني قهوة', '#4b2a16'], ['زيتي', '#43500f'], ['فحمي', '#1f2326'],
];

const num = (v: unknown, min: number, max: number, def: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
export function tapeClean(s: Partial<TapeStyle> | null | undefined): TapeStyle {
  const x = s || {};
  return {
    tape_speed: num(x.tape_speed, 1, 10, TAPE_DEFAULT.tape_speed),
    tape_color: /^#[0-9a-f]{6}$/i.test(x.tape_color || '') ? (x.tape_color as string).toLowerCase() : null,
    tape_bright: num(x.tape_bright, -30, 30, 0),
    tape_glow: num(x.tape_glow, 0, 100, 0),
  };
}

type RGB = [number, number, number];
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;
const lum = (c: RGB) => { const f = c.map((v) => { const u = v / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };

/** لون الشريط الافتراضي من لون الهوية (نفس درجة «--green» في منيو الزبون) */
export function brandTape(hex: string): string {
  const n = parseInt(String(hex || '#0e9f6e').replace('#', ''), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  }
  const S = Math.min(90, Math.max(22, Math.round(s * 100)));
  // hsl → hex (الإضاءة 16.5٪)
  const L = 0.165, C = (1 - Math.abs(2 * L - 1)) * (S / 100), X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - C / 2;
  const [r1, g1, b1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
  return `#${[r1, g1, b1].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function tapeColors(s: TapeStyle, base: string) {
  const c = rgb(s.tape_color || base), b = s.tape_bright / 100;
  const bg = b >= 0 ? mix(c, [255, 255, 255], b) : mix(c, [0, 0, 0], -b);
  const l = lum(bg);
  // نص غامق على الألوان الفاتحة، وكريمي على الغامقة (الأعلى تبايناً)
  const dark = (l + 0.05) / (lum(rgb('#032e24')) + 0.05) > (lum(rgb('#f7f1e7')) + 0.05) / (l + 0.05);
  const g = s.tape_glow / 100, light = mix(bg, [255, 255, 255], 0.28);
  return {
    bg: `rgb(${bg.join(',')})`,
    text: dark ? '#032e24' : '#f7f1e7',
    star: dark ? '#032e24' : '#e0bd7c',
    shadow: g ? `0 0 ${Math.round(10 + g * 26)}px ${Math.round(g * 6)}px rgba(${light.join(',')},${(0.25 + g * 0.6).toFixed(2)})` : 'none',
  };
}
/** مدة الحركة بسرعة ثابتة بالبكسل في الثانية مهما كان طول النص */
export const tapeDur = (width: number, level: number) => `${(width / 2 / PX_PER_SEC[num(level, 1, 10, 4) - 1]).toFixed(1)}s`;
