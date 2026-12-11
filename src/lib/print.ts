// =========================================================
// الطباعة الحرارية (80 أو 58 ملم) بلا هوامش، من إطار مخفي معزول عن تنسيقات الصفحة.
// - قياس الورق لكل جهاز (نفس إعداد تطبيق PrimeView: المفتاح pv-paper).
// - كل ورقة تُسجَّل في «سجل الطباعة»: تُحفظ على الجهاز أولاً ثم تُرفع (نفس قائمة pv-print-log).
// - طول الصفحة يُحسب بالضبط، لأن المتصفح يتجاهل «80mm auto».
// =========================================================
import { sb } from './supabase';
import { fmtNum, fmtPrice } from './format';
import { fmtDT } from './dates';

const store = {
  get<T>(k: string, d: T): T { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return (v ?? d) as T; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// ---------- قياس الورق ----------
interface PaperKind { font: number; min: number; extra: number }
interface Paper { width: 58 | 80; kitchen: PaperKind; invoice: PaperKind }
const PAPER_DEFAULT: Paper = { width: 80, kitchen: { font: 120, min: 81, extra: 2 }, invoice: { font: 100, min: 81, extra: 4 } };
const LIMITS: Record<keyof PaperKind, [number, number]> = { font: [70, 150], min: [59, 300], extra: [0, 40] };
function getPaper(): Paper {
  const p = store.get<Partial<Paper> | null>('pv-paper', null);
  const kind = (k: 'kitchen' | 'invoice'): PaperKind => {
    const src = (p?.[k] || {}) as Partial<PaperKind>;
    const out = { ...PAPER_DEFAULT[k] };
    (Object.keys(LIMITS) as Array<keyof PaperKind>).forEach((f) => {
      const v = Number(src[f]);
      if (Number.isFinite(v)) out[f] = Math.min(LIMITS[f][1], Math.max(LIMITS[f][0], Math.round(v)));
    });
    return out;
  };
  return { width: Number(p?.width) === 58 ? 58 : 80, kitchen: kind('kitchen'), invoice: kind('invoice') };
}

// ---------- اسم النشاط على الورقة ----------
let cafeName: { id: string; name: string } | null = null;
async function nameOf(cafeId: string) {
  if (cafeName?.id === cafeId) return cafeName.name;
  const { data } = await sb.rpc('print_settings', { p_cafe: cafeId });
  cafeName = { id: cafeId, name: (data as { cafe?: string } | null)?.cafe || '' };
  return cafeName.name;
}

// ---------- الأنماط ----------
const css = (body: number, k: number) => {
  const px = (n: number) => `${Math.round(n * k * 10) / 1000}px`;
  return `* { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; }
  body { width: ${body}mm; margin: 0 auto; padding: 1mm 0; display: flow-root; font-family: Tahoma, Arial, sans-serif; font-size: ${px(14)}; line-height: 1.5; overflow-wrap: anywhere; }
  h1 { font-size: ${px(24)}; text-align: center; }
  .small { font-size: ${px(12)}; } .center { text-align: center; }
  .big { text-align: center; font-size: ${px(22)}; font-weight: bold; }
  .copy { font-weight: bold; margin-top: 1mm; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  .line { display: flex; justify-content: space-between; gap: 3mm; padding: .6mm 0; }
  .line span:last-child { white-space: nowrap; }
  .total { font-size: ${px(19)}; font-weight: bold; }`;
};

function build(tpl: string, paper: Paper) {
  document.getElementById('pc-print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'pc-print-frame';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;inset-inline-start:-10000px;top:0;width:${paper.width}mm;height:10px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة</title></head><body></body></html>');
  doc.close();
  doc.body.innerHTML = tpl;   // القالب مبني بـ esc
  const set = paper.invoice;
  const style = doc.createElement('style');
  style.textContent = css(paper.width === 58 ? 48 : 72, set.font);
  doc.head.appendChild(style);
  // الورقة أطول من عرضها دائماً، وإلا تقلبها الطابعة بالعرض
  const height = Math.max(set.min, paper.width + 1, Math.ceil(doc.body.getBoundingClientRect().height * 25.4 / 96) + set.extra);
  const page = doc.createElement('style');
  page.textContent = `@page { size: ${paper.width}mm ${height}mm; margin: 0; }`;
  doc.head.appendChild(page);
  return frame;
}

const queue: string[] = [];
let printing = false;
function next() {
  const tpl = queue.shift();
  if (!tpl) { printing = false; return; }
  printing = true;
  const frame = build(tpl, getPaper());
  setTimeout(() => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } finally { setTimeout(next, 700); }
  }, 150);
}
/** كل ورقة تنتظر التي قبلها */
function printThermal(tpl: string) { queue.push(tpl); if (!printing) next(); }

// ---------- سجل الطباعة ----------
const LOG_KEY = 'pv-print-log';
interface LogEntry { ref: string; by: string | null; cafe: string; kind: string; order: number | null; doc_no: string; total: number | null; snap: unknown; at: string; tries?: number }
const readQ = () => { const q = store.get<LogEntry[]>(LOG_KEY, []); return Array.isArray(q) ? q : []; };
const writeQ = (q: LogEntry[]) => store.set(LOG_KEY, q.slice(-300));
let sending = false;

async function flush() {
  if (sending) return;
  const { data } = await sb.auth.getSession();
  const me = data.session?.user?.id;
  if (!me) return;
  sending = true;
  try {
    // كل حساب يرفع طبعاته هو فقط
    for (const e of readQ().filter((x) => x.by === me)) {
      const { error } = await sb.rpc('log_print', { p_cafe: e.cafe, p_ref: e.ref, p_kind: e.kind, p_order: e.order, p_doc_no: e.doc_no, p_total: e.total, p_snapshot: e.snap, p_at: e.at });
      if (!error) { writeQ(readQ().filter((x) => x.ref !== e.ref)); continue; }
      if (!navigator.onLine || /fetch|network|JWT|Gateway|Unavailable/i.test(error.message || '') || ['PGRST301', 'PGRST303'].includes(error.code)) break;
      const tries = (e.tries || 0) + 1;
      writeQ(readQ().flatMap((x) => (x.ref !== e.ref ? [x] : tries < 10 ? [{ ...x, tries }] : [])));
    }
  } catch { /* تُعاد لاحقاً */ } finally { sending = false; }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flush(); });
  setInterval(() => { if (readQ().length) flush(); }, 30000);
}

// ---------- تقرير الوردية ----------
export interface ShiftDoc {
  id: number; opened_at: string; opened_by: string | null; closed_at?: string | null; closed_by?: string | null;
  opening_cash: number; cash: number; card: number; transfer: number; sales: number; orders?: number;
  drawer_expenses: number; expected_cash: number; counted_cash?: number | null; diff?: number | null; note?: string | null;
}
const SHIFT_KEYS: Array<keyof ShiftDoc> = ['id', 'opened_at', 'opened_by', 'closed_at', 'closed_by', 'opening_cash', 'cash', 'card', 'transfer', 'sales', 'orders', 'drawer_expenses', 'expected_cash', 'counted_cash', 'diff', 'note'];

function shiftTpl(sh: ShiftDoc, name: string) {
  const row = (l: string, v: string) => `<div class="line"><span>${l}</span><span>${v}</span></div>`;
  const p = (n: number | null | undefined) => esc(fmtPrice(n ?? 0));
  return `<h1>${esc(name)}</h1><div class="big">تقرير وردية</div>
    ${row('الفتح', esc(fmtDT(sh.opened_at)))}${row('فتحها', esc(sh.opened_by || '—'))}
    ${row('الإغلاق', sh.closed_at ? esc(fmtDT(sh.closed_at)) : '—')}${row('أغلقها', esc(sh.closed_by || '—'))}<hr>
    ${row('رصيد البداية', p(sh.opening_cash))}${row('مبيعات نقدية', p(sh.cash))}${row('بطاقة', p(sh.card))}${row('تحويل', p(sh.transfer))}
    ${row('مجموع المبيعات', p(sh.sales))}${row('عدد الطلبات', esc(fmtNum(sh.orders ?? 0)))}${row('مصاريف من الدرج', p(sh.drawer_expenses))}<hr>
    ${row('المتوقع في الدرج', p(sh.expected_cash))}${row('المعدود', sh.counted_cash != null ? p(sh.counted_cash) : '—')}
    <div class="line total"><span>الفرق</span><span>${sh.diff != null ? `${sh.diff > 0 ? '+' : sh.diff < 0 ? '−' : ''}${p(Math.abs(sh.diff))}` : '—'}</span></div>
    ${sh.note ? `<p class="small">ملاحظة: ${esc(sh.note)}</p>` : ''}
    <div class="center small" style="margin-top:2mm">برايم كاش · PrimeCash</div>`;
}

export async function printShift(cafeId: string, sh: ShiftDoc) {
  let name = '';
  try { name = await nameOf(cafeId); } catch { /* تُطبع دون الاسم */ }
  printThermal(shiftTpl(sh, name));
  try {
    const { data } = await sb.auth.getSession();
    writeQ([...readQ(), {
      ref: crypto.randomUUID(), by: data.session?.user?.id || null, cafe: cafeId, kind: 'shift', order: null,
      doc_no: `وردية ${sh.id}`.slice(0, 40), total: sh.sales ?? null,
      snap: Object.fromEntries(SHIFT_KEYS.map((k) => [k, sh[k] ?? null])), at: new Date().toISOString(),
    }]);
  } catch { return; }
  flush();
}

// ---------- إيصال عام (قسط، تسديد دَين، عربون…) ----------
export interface ReceiptDoc {
  title: string;
  /** رقم الإيصال كما يُطبع ويُحفظ في السجل */
  no: string;
  at: string;
  lines: Array<[string, string]>;
  total: [string, number];
  after?: Array<[string, string]>;
  note?: string;
  by?: string | null;
}
function receiptTpl(d: ReceiptDoc, name: string) {
  const row = (l: string, v: string) => `<div class="line"><span>${esc(l)}</span><span>${esc(v)}</span></div>`;
  return `<h1>${esc(name)}</h1><div class="big">${esc(d.title)}</div>
    ${row('رقم الإيصال', d.no)}${row('التاريخ', fmtDT(d.at))}${d.by ? row('المستلم', d.by) : ''}<hr>
    ${d.lines.map(([l, v]) => row(l, v)).join('')}
    <div class="line total"><span>${esc(d.total[0])}</span><span>${esc(fmtPrice(d.total[1]))}</span></div>
    ${d.after?.length ? `<hr>${d.after.map(([l, v]) => row(l, v)).join('')}` : ''}
    ${d.note ? `<p class="small">ملاحظة: ${esc(d.note)}</p>` : ''}
    <div class="center small" style="margin-top:3mm">التوقيع: ..................</div>
    <div class="center small" style="margin-top:2mm">برايم كاش · PrimeCash</div>`;
}
export async function printReceipt(cafeId: string, d: ReceiptDoc) {
  let name = '';
  try { name = await nameOf(cafeId); } catch { /* تُطبع دون الاسم */ }
  printThermal(receiptTpl(d, name));
  try {
    const { data } = await sb.auth.getSession();
    writeQ([...readQ(), {
      ref: crypto.randomUUID(), by: data.session?.user?.id || null, cafe: cafeId, kind: 'invoice', order: null,
      doc_no: `${d.title} ${d.no}`.slice(0, 40), total: d.total[1], snap: d, at: new Date().toISOString(),
    }]);
  } catch { return; }
  flush();
}
