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

const latin = (v: unknown) => String(v ?? '')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

/** يقبل الأرقام العربية الهندية والفواصل، ويعيد عدداً صحيحاً أو null */
export function parseNumber(v: unknown): number | null {
  const s = latin(v)
    .replace(/[,،٬\s]/g, '');
  return /^\d{1,10}$/.test(s) ? Number(s) : null;
}

/**
 * عدد عشري: «13,000» ثلاثة عشر ألفاً (فاصلة الآلاف)، و«2,5» اثنان ونصف، و«٢٫٥» كذلك.
 * يعيد null إن كان فارغاً، وNaN إن لم يكن رقماً.
 */
export function parseDecimal(v: unknown): number | null {
  let s = latin(v).replace(/[\s٬]/g, '').replace(/٫/g, '.').replace(/،/g, ',');
  if (!s) return null;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/**
 * مبالغ النقد السريع للدفع: المبلغ نفسه ثم تقريبه لأوراق نقدية مناسبة لحجمه.
 * تعمل مع الليرة الجديدة (1$ ≈ 155) ومع الأسعار القديمة الكبيرة دون إعداد: الورقة الأصغر من 1/50 من المبلغ لا تُستعمل.
 */
const NOTES = [10, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 25000, 50000, 100000];
export function cashSteps(total: number, max = 4): number[] {
  const out = new Set<number>([total]);
  for (const n of NOTES) if (n >= total / 50) out.add(Math.ceil(total / n) * n);
  return [...out].filter((x) => x >= total).sort((a, b) => a - b).slice(0, max);
}

// ===== تقريب أسعار المنيو (pv_0095: fx_settings.price_round = 5 أو 10) =====
let ROUND_STEP = 5;
/** تحفظ خطوة تقريب المحل كما قرأتها الصفحة من القاعدة */
export const setRoundStep = (s: unknown) => { ROUND_STEP = Number(s) === 10 ? 10 : 5; };
export const roundStep = () => ROUND_STEP;
/** نفس حساب القاعدة (syp_from_usd): لأقرب خطوة للأعلى (القاعدة هي المعتمدة) */
export const sypFromUsd = (usd: number, rate: number, step = ROUND_STEP) => Math.ceil(Number((usd * rate / step).toFixed(6))) * step;
