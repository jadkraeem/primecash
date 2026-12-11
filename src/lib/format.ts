// الأرقام والتواريخ والعملة (توقيت دمشق، أرقام لاتينية داخل نص عربي)
import { TZ } from './config';

const NUM = new Intl.NumberFormat('ar-SY-u-nu-latn');
export const fmtNum = (n: number | null | undefined) => NUM.format(Number(n) || 0);
export const fmtPrice = (n: number | null | undefined) => `${fmtNum(n)} ل.س`;

/** رقم مختصر للرسوم: 1.5M، 250K */
export const short = (n: number) =>
  n >= 1e6 ? `${fmtNum(+(n / 1e6).toFixed(1))}M` : n >= 1e3 ? `${fmtNum(Math.round(n / 1e3))}K` : fmtNum(n);

export const fmtTime = (ts: string | number | Date) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

export const fmtDay = (ts: string | number | Date) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: TZ, dateStyle: 'long' }).format(new Date(ts));

/** تاريخ بصيغة YYYY-MM-DD ← «الخميس 11 كانون الأول» */
export const fmtDate = (d: string, opt: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'UTC', ...opt }).format(new Date(`${d}T12:00:00Z`));

/** نسبة التغيّر بين قيمتين: { text, tone } أو null */
export function change(now: number, prev: number): { text: string; tone: 'ok' | 'bad' | '' } | null {
  if (!prev) return now ? { text: 'جديد', tone: 'ok' } : null;
  const p = Math.round(((now - prev) / prev) * 100);
  return { text: `${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${fmtNum(Math.abs(p))}٪`, tone: p > 0 ? 'ok' : p < 0 ? 'bad' : '' };
}

/** يقبل الأرقام العربية الهندية والفواصل، ويعيد عدداً صحيحاً أو null */
export function parseNumber(v: unknown): number | null {
  const s = String(v ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[,،٬\s]/g, '');
  return /^\d{1,10}$/.test(s) ? Number(s) : null;
}
