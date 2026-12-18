// =========================================================
// الطباعة الحرارية (80 أو 58 ملم) بلا هوامش: ورقة المطبخ، فاتورة الزبون، تقرير الوردية، إيصال عام.
// - قياس الورق لكل جهاز (المفتاح pv-paper، نفس تطبيق PrimeView)، وشكل الفاتورة للنشاط كله (print_settings).
// - الورقة تُطبع من إطار مخفي معزول عن تنسيقات الصفحة، وطولها يُقاس بالضبط (المتصفح يتجاهل «80mm auto»).
// - كل ورقة تُسجَّل في «سجل الطباعة»: تُحفظ على الجهاز أولاً ثم تُرفع (القائمة pv-print-log).
// - بلا إيموجي في الورق: الأيقونة الوحيدة رسم خطي.
// =========================================================
import { sb, errText } from './supabase';
import { cashSteps, fmtNum, fmtPrice, parseNumber } from './format';
import { fmtDT } from './dates';
import { TZ } from './config';
import { identityOf, flowOf } from '../business/identity';

const store = {
  get<T>(k: string, d: T): T { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return (v ?? d) as T; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtT = (ts: string | number | Date) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

// ---------- قياس الورق (لكل جهاز) ----------
export interface PaperKind { font: number; min: number; extra: number }
export interface Paper { width: 58 | 80; kitchen: PaperKind; invoice: PaperKind }
const PAPER_KEY = 'pv-paper';
export const PAPER_DEFAULT: Paper = { width: 80, kitchen: { font: 120, min: 81, extra: 2 }, invoice: { font: 100, min: 81, extra: 4 } };
export const LIMITS: Record<keyof PaperKind, [number, number]> = { font: [70, 150], min: [59, 300], extra: [0, 40] };
export function cleanPaper(p: Partial<Paper> | null | undefined): Paper {
  const kind = (k: 'kitchen' | 'invoice'): PaperKind => {
    const src = (p?.[k] || {}) as Partial<Record<keyof PaperKind, unknown>>;
    const out = { ...PAPER_DEFAULT[k] };
    (Object.keys(LIMITS) as Array<keyof PaperKind>).forEach((f) => {
      const raw = src[f];
      const v = typeof raw === 'number' ? raw : parseNumber(raw);
      if (raw !== '' && raw !== null && raw !== undefined && v !== null && Number.isFinite(v)) out[f] = Math.min(LIMITS[f][1], Math.max(LIMITS[f][0], Math.round(v)));
    });
    return out;
  };
  return { width: Number(p?.width) === 58 ? 58 : 80, kitchen: kind('kitchen'), invoice: kind('invoice') };
}
export const getPaper = () => cleanPaper(store.get<Partial<Paper> | null>(PAPER_KEY, null));
export const setPaper = (p: Paper) => store.set(PAPER_KEY, cleanPaper(p));

// ---------- الطباعة التلقائية لورقة المطبخ (لكل جهاز، متوقفة افتراضياً) ----------
const AUTO_KEY = 'pv-autoprint';
export const autoPrintOn = () => store.get<boolean>(AUTO_KEY, false) === true;
export const setAutoPrint = (on: boolean) => store.set(AUTO_KEY, !!on);

// ---------- شكل الفاتورة (للنشاط كله) ----------
export const RECEIPT_STYLES = { classic: 'الكلاسيكي', lines: 'خطوط عريضة', boxed: 'إطارات', simple: 'بسيط' } as const;
/** السعر بعد الخصم: تحت السعر الأصلي المشطوب، أو في عمود مستقل */
export const RECEIPT_DISC = { same: 'في العمود نفسه (الأصلي مشطوب)', col: 'في عمود ثالث «بعد الخصم»' } as const;
export interface ReceiptDesign {
  style: keyof typeof RECEIPT_STYLES; title: string; titleSize: 'normal' | 'big'; header: string; address: string; phone: string;
  footer: string; footer2: string; cup: boolean; price: boolean; count: boolean; totalDark: boolean; disc: keyof typeof RECEIPT_DISC;
}
export const RECEIPT_DEFAULT: ReceiptDesign = {
  style: 'classic', title: '', titleSize: 'normal', header: '', address: '', phone: '',
  footer: 'شكراً لزيارتكم', footer2: '', cup: true, price: true, count: true, totalDark: false, disc: 'same',
};
export const RECEIPT_MAX = { title: 40, header: 120, address: 120, phone: 40, footer: 200, footer2: 200 } as const;
/** الشكل الافتراضي لنوع النشاط: عبارة نهايته من هويته (فنجان القهوة وعبارة الزيارة ليسا لمحل الورد) */
export const receiptDefault = (kind?: string | null): ReceiptDesign => ({ ...RECEIPT_DEFAULT, footer: identityOf(kind).receipt.footer });
export function receiptDesign(raw: unknown, kind?: string | null): ReceiptDesign {
  const r = (raw || {}) as Record<string, unknown>;
  const d = { ...receiptDefault(kind) } as Record<string, unknown>;
  Object.keys(d).forEach((k) => { if (typeof r[k] === typeof d[k]) d[k] = r[k]; });
  // العبارة العامة القديمة كانت تُحفظ تلقائياً لكل الأنواع: تعدّ غير مكتوبة فتأخذ عبارة نوع النشاط
  if (r.footer === RECEIPT_DEFAULT.footer) d.footer = identityOf(kind).receipt.footer;
  (Object.keys(RECEIPT_MAX) as Array<keyof typeof RECEIPT_MAX>).forEach((k) => { d[k] = String(d[k]).slice(0, RECEIPT_MAX[k]); });
  if (!(String(d.style) in RECEIPT_STYLES)) d.style = 'classic';
  if (!(String(d.disc) in RECEIPT_DISC)) d.disc = 'same';
  if (d.titleSize !== 'big') d.titleSize = 'normal';
  return d as unknown as ReceiptDesign;
}

export interface PrintSettings { cafeId: string; cafe: string; role: string; kind: string; receipt: ReceiptDesign }
let settings: PrintSettings | null = null;
export async function loadPrintSettings(cafeId: string, force = false): Promise<PrintSettings> {
  if (settings && !force && settings.cafeId === cafeId) return settings;
  const { data, error } = await sb.rpc('print_settings', { p_cafe: cafeId });
  if (error) throw error;
  const d = data as { cafe: string; role: string; kind?: string; receipt: unknown };
  settings = { cafeId, cafe: d.cafe, role: d.role, kind: d.kind || 'cafe', receipt: receiptDesign(d.receipt, d.kind) };
  return settings;
}

// ---------- القوالب ----------
export interface PrintLine { name: string; price: number; qty: number; note?: string | null }
export interface PrintOrder {
  id?: number; no: number | string; kind: string; table?: number | null; table_label?: string | null;
  name?: string | null; phone?: string | null; note?: string | null; created_at?: string; total: number;
  paid?: boolean; pay_method?: string | null; got?: number | null; change?: number | null; copy?: boolean;
  ticket_at?: string | null; printed_at?: string | null; lines: PrintLine[];
  /** خصم الدفع (الإجمالي بعده) */
  discount?: number | null; discount_pct?: number | null;
}
const PAY: Record<string, string> = { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' };
const logoSvg = (inner: string) => `<svg viewBox="0 0 24 24">${inner}</svg>`;
const textLines = (t: string, cls: string) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => `<div class="${cls}">${esc(x)}</div>`).join('');
export const tableText = (no: number | null | undefined, label?: string | null) => `طاولة ${label || (no ?? '')}`;
/** مكان الطلب بلا رموز */
export function placeText(o: Pick<PrintOrder, 'kind' | 'table' | 'table_label' | 'name'>, biz: string | null | undefined = settings?.kind) {
  if (o.kind === 'table') return tableText(o.table, o.table_label);
  const f = flowOf(biz);
  // كلمة المكان حسب نوع النشاط: «سفري» للمقهى والمطعم فقط، و«استلام» للمحلات
  if (o.kind === 'takeaway') return `${f.take}${o.name ? ` · ${o.name}` : ''}`;
  return `${f.counter}${o.name ? ` · ${o.name}` : ''}`;
}
/** نفس الصنف بنفس السعر في سطر واحد، والملاحظات المختلفة تحته */
function groupLines(list: PrintLine[]) {
  const map = new Map<string, PrintLine & { notes: string[] }>();
  (list || []).forEach((l) => {
    const key = `${l.name}|${l.price}`;
    const g = map.get(key);
    if (!g) { map.set(key, { ...l, qty: Number(l.qty), notes: l.note ? [l.note] : [] }); return; }
    g.qty += Number(l.qty);
    if (l.note && !g.notes.includes(l.note)) g.notes.push(l.note);
  });
  return [...map.values()].map((g) => ({ ...g, note: g.notes.join(' · ') }));
}

/** خصم الفاتورة موزَّعاً على الأسطر: السعر قبله (price) وبعده (unit)، ومجموع الأسطر يساوي الإجمالي تماماً رغم التقريب */
function discounted(o: PrintOrder) {
  const cut = Number(o.discount) || 0, factor = cut > 0 ? Number(o.total) / (Number(o.total) + cut) : 1;
  let exact = 0, given = 0;
  return groupLines(o.lines).map((l) => {
    exact += l.price * l.qty * factor;
    const sum = Math.round(exact) - given; given += sum;
    return { ...l, unit: Math.round(sum / Math.max(1, l.qty)), sum };
  });
}
const wasTpl = (was: number, now: number) => (was > now ? `<del>${esc(fmtNum(was))}</del>` : '');

/** فاتورة الزبون (got/change إن كان الدفع نقداً مع حساب الباقي) */
export function receiptTpl(o: PrintOrder, s: Pick<PrintSettings, 'cafe' | 'receipt' | 'kind'> | null = settings) {
  const id = identityOf(s?.kind).receipt;
  const d = receiptDesign(s?.receipt, s?.kind);
  // المتجر والمستودع والمدرسة بلا طاولات: لا يُكتب «كاونتر»، ويُكتفى باسم الزبون إن وُجد
  const place = id.place ? placeText(o, s?.kind) : o.kind === 'takeaway' ? placeText(o, s?.kind) : (o.name || '');
  const g = discounted(o);
  const col = d.price && d.disc === 'col' && g.some((l) => l.price > l.unit);   // عمود «بعد الخصم» عند وجود خصم فقط
  const pct = o.discount_pct ? Number(o.discount_pct) : Math.round((Number(o.discount) / Math.max(1, Number(o.total) + Number(o.discount))) * 1000) / 10;
  const count = (o.lines || []).reduce((a, l) => a + Number(l.qty), 0);
  return `<div class="receipt st-${d.style}${d.totalDark ? ' total-dark' : ''}">
    <h1 class="${d.titleSize === 'big' ? 'huge' : ''}">${d.cup ? `<span class="cup">${logoSvg(id.icon)}</span> ` : ''}${esc(d.title || s?.cafe || '')}</h1>
    ${d.address ? `<div class="center small">${esc(d.address)}</div>` : ''}
    ${d.phone ? `<div class="center small" dir="ltr">${esc(d.phone)}</div>` : ''}
    ${textLines(d.header, 'center head-note')}
    ${place ? `<div class="big place">${esc(place)}</div>` : ''}
    <div class="center small">${esc(id.doc)} #${esc(o.no)} · ${esc(fmtDT(o.created_at || Date.now()))}</div>
    ${o.phone ? `<div class="center small" dir="ltr">${esc(o.phone)}</div>` : ''}
    <hr>
    <table class="items">
      <thead><tr><th>${esc(id.itemCol)}</th>${d.price ? '<th>السعر</th>' : ''}${col ? '<th>بعد الخصم</th>' : ''}<th>العدد</th><th>الإجمالي</th></tr></thead>
      <tbody>${g.map((l) => `<tr><td>${esc(l.name)}${l.note ? `<div class="note">ملاحظة: ${esc(l.note)}</div>` : ''}</td>
        ${d.price ? `<td class="n">${col ? esc(fmtNum(l.price)) : `${wasTpl(l.price, l.unit)}${esc(fmtNum(l.unit))}`}</td>` : ''}${col ? `<td class="n">${esc(fmtNum(l.unit))}</td>` : ''}<td class="n">${esc(fmtNum(l.qty))}</td><td class="n">${d.price ? '' : wasTpl(l.price * l.qty, l.sum)}${esc(fmtNum(l.sum))}</td></tr>`).join('')}</tbody>
    </table>
    <hr>
    ${d.count ? `<div class="line"><span>${esc(id.countLabel)}</span><span>${esc(fmtNum(count))}</span></div>` : ''}
    ${Number(o.discount) > 0 ? `<div class="line"><span>المجموع قبل الخصم</span><span>${esc(fmtPrice(Number(o.total) + Number(o.discount)))}</span></div>
      <div class="line"><span>الخصم</span><span>(${esc(fmtNum(pct))}%) −${esc(fmtPrice(Number(o.discount)))}</span></div>` : ''}
    <div class="line total"><span>${esc(id.totalLabel)}</span><span>${esc(fmtPrice(o.total))}</span></div>
    ${o.paid && o.pay_method ? `<div class="line"><span>الدفع</span><span>${esc(PAY[o.pay_method] || o.pay_method)}</span></div>
      ${o.pay_method === 'cash' && o.got != null ? `<div class="line"><span>المستلم</span><span>${esc(fmtPrice(o.got))}</span></div>
        <div class="line"><span>الباقي</span><span>${esc(fmtPrice(o.change ?? 0))}</span></div>` : ''}`
    : '<div class="line"><span>الحالة</span><span>غير مدفوع</span></div>'}
    ${o.copy ? '<div class="center small copy">نسخة</div>' : ''}
    ${d.footer.trim() || d.footer2.trim() ? `<div class="end">${textLines(d.footer, 'thanks')}${textLines(d.footer2, 'small')}</div>` : ''}
  </div>`;
}

/** ورقة المطبخ: المكان والأصناف والملاحظات، بلا أسعار */
export function kitchenTpl(o: PrintOrder) {
  return `<div class="ticket">
    <div class="big">${esc(placeText(o))}</div>
    <div class="center small">ورقة المطبخ · طلب #${esc(o.no)} · ${esc(fmtT(o.created_at || Date.now()))}${o.copy ? ' · نسخة' : ''}</div>
    <hr>
    ${(o.lines || []).map((l) => `<div class="item">${esc(fmtNum(l.qty))}× ${esc(l.name)}${l.note ? `<div class="note">ملاحظة: ${esc(l.note)}</div>` : ''}</div>`).join('')}
    ${o.note ? `<hr><div class="note">ملاحظة الطلب: ${esc(o.note)}</div>` : ''}
  </div>`;
}

export interface ShiftDoc {
  id: number; opened_at: string; opened_by: string | null; closed_at?: string | null; closed_by?: string | null;
  opening_cash: number; cash: number; card: number; transfer: number; sales: number; orders?: number;
  drawer_expenses: number; other_in?: number; expected_cash: number; counted_cash?: number | null; diff?: number | null; note?: string | null; copy?: boolean;
}
const SHIFT_KEYS: Array<keyof ShiftDoc> = ['id', 'opened_at', 'opened_by', 'closed_at', 'closed_by', 'opening_cash', 'cash', 'card', 'transfer', 'sales', 'orders', 'drawer_expenses', 'other_in', 'expected_cash', 'counted_cash', 'diff', 'note'];
export function shiftTpl(sh: ShiftDoc, name = settings?.cafe || '') {
  const row = (l: string, v: string) => `<div class="line"><span>${l}</span><span>${v}</span></div>`;
  const p = (n: number | null | undefined) => esc(fmtPrice(n ?? 0));
  return `<div class="receipt"><h1>${esc(name)}</h1><div class="big">تقرير وردية</div>
    ${row('الفتح', esc(fmtDT(sh.opened_at)))}${row('فتحها', esc(sh.opened_by || '—'))}
    ${row('الإغلاق', sh.closed_at ? esc(fmtDT(sh.closed_at)) : '—')}${row('أغلقها', esc(sh.closed_by || '—'))}<hr>
    ${row('رصيد البداية', p(sh.opening_cash))}${row('مبيعات نقدية', p(sh.cash))}${row('بطاقة', p(sh.card))}${row('تحويل', p(sh.transfer))}
    ${row('مجموع المبيعات', p(sh.sales))}${row('عدد الطلبات', esc(fmtNum(sh.orders ?? 0)))}${sh.other_in ? row('مقبوضات أخرى', p(sh.other_in)) : ''}${row('مصاريف من الدرج', p(sh.drawer_expenses))}<hr>
    ${row('المتوقع في الدرج', p(sh.expected_cash))}${row('المعدود', sh.counted_cash != null ? p(sh.counted_cash) : '—')}
    <div class="line total"><span>الفرق</span><span>${sh.diff != null ? `${sh.diff > 0 ? '+' : sh.diff < 0 ? '−' : ''}${p(Math.abs(sh.diff))}` : '—'}</span></div>
    ${sh.note ? `<p class="small">ملاحظة: ${esc(sh.note)}</p>` : ''}
    ${sh.copy ? '<div class="center small copy">نسخة</div>' : ''}</div>`;
}

/** إيصال عام (قسط، تسديد دَين، عربون…) */
export interface ReceiptDoc {
  title: string; no: string; at: string; lines: Array<[string, string]>; total: [string, number];
  after?: Array<[string, string]>; note?: string; by?: string | null; copy?: boolean;
}
export function docTpl(d: ReceiptDoc, name = settings?.cafe || '') {
  const row = (l: string, v: string) => `<div class="line"><span>${esc(l)}</span><span>${esc(v)}</span></div>`;
  return `<div class="receipt"><h1>${esc(name)}</h1><div class="big">${esc(d.title)}</div>
    ${row('رقم الإيصال', d.no)}${row('التاريخ', fmtDT(d.at))}${d.by ? row('المستلم', d.by) : ''}<hr>
    ${(d.lines || []).map(([l, v]) => row(l, v)).join('')}
    <div class="line total"><span>${esc(d.total?.[0])}</span><span>${esc(fmtPrice(d.total?.[1]))}</span></div>
    ${d.after?.length ? `<hr>${d.after.map(([l, v]) => row(l, v)).join('')}` : ''}
    ${d.note ? `<p class="small">ملاحظة: ${esc(d.note)}</p>` : ''}
    <div class="center small" style="margin-top:3mm">التوقيع: ..................</div>
    ${d.copy ? '<div class="center small copy">نسخة</div>' : ''}</div>`;
}

// ---------- بناء الورقة ----------
const css = (body: number, k: number) => {
  const px = (n: number) => `${Math.round(n * k * 10) / 1000}px`;
  return `* { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; }
  body { width: ${body}mm; margin: 0 auto; padding: 1mm 0; display: flow-root; font-family: Tahoma, Arial, sans-serif; font-size: ${px(14)}; line-height: 1.5; overflow-wrap: anywhere; }
  svg { width: 1em; height: 1em; vertical-align: -.15em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  h1 { font-size: ${px(24)}; text-align: center; }
  .center { text-align: center; } .small { font-size: ${px(12)}; }
  .big { text-align: center; font-size: ${px(22)}; font-weight: bold; }
  .copy { font-weight: bold; margin-top: 1mm; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  .line { display: flex; justify-content: space-between; gap: 3mm; padding: .6mm 0; }
  .line span:last-child { white-space: nowrap; }
  .note { font-size: ${px(13)}; padding-inline-start: 4mm; }
  .total { font-size: ${px(19)}; font-weight: bold; }
  .items { width: 100%; border-collapse: collapse; }
  .items th { font-size: ${px(12)}; font-weight: bold; border-bottom: 1px solid #000; padding: .4mm .8mm; text-align: center; }
  .items th:first-child, .items td:first-child { text-align: start; padding-inline-start: 0; }
  .items td { padding: .8mm .8mm; vertical-align: top; border-bottom: 1px dotted #000; }
  .items td.n { text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .items td.n:last-child { font-weight: bold; padding-inline-end: 0; }
  .items tr:last-child td { border-bottom: 0; }
  .items del { display: block; font-size: ${px(12)}; font-weight: normal; text-decoration: line-through; text-decoration-thickness: 1.5px; }
  .items .note { padding-inline-start: 0; }
  .ticket { line-height: 1.35; } .ticket hr { margin: 1mm 0; }
  .ticket .item { font-size: ${px(17)}; font-weight: bold; padding: .4mm 0; }
  .ticket .note { font-size: ${px(14)}; }
  .end { text-align: center; margin-top: 3mm; padding-top: 2mm; border-top: 1px dashed #000; }
  .receipt h1.huge { font-size: ${px(31)}; line-height: 1.3; }
  .head-note { font-size: ${px(13)}; font-weight: bold; margin-top: 1mm; }
  .thanks { font-weight: bold; }
  .st-lines hr { border-top: 2px solid #000; } .st-lines .items th { border-bottom: 2px solid #000; }
  .st-lines .items td { border-bottom: 1px solid #000; } .st-lines .items tr:last-child td { border-bottom: 0; } .st-lines .end { border-top: 2px solid #000; }
  .st-boxed .place { border: 2px solid #000; border-radius: 2mm; padding: .8mm; margin: 1.5mm 0 1mm; }
  .st-boxed .total { border: 2px solid #000; border-radius: 2mm; padding: 1.2mm 1.5mm; margin: 1mm 0; }
  .st-boxed .end { border: 1px solid #000; border-radius: 2mm; padding: 1.5mm; }
  .st-simple hr { border-top: 0; margin: 1.5mm 0; } .st-simple .items th { border-bottom: 1px solid #000; }
  .st-simple .items td { border-bottom: 0; } .st-simple .end { border-top: 0; }
  .total-dark .total { background: #000; color: #fff; padding: 1.2mm 1.5mm; border-radius: 1.5mm; margin: 1mm 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`;
};

function build(tpl: string, paper: Paper, id: string, host?: HTMLElement) {
  document.getElementById(id)?.remove();
  const frame = document.createElement('iframe');
  frame.id = id;
  frame.tabIndex = -1;
  if (host) {
    frame.title = 'معاينة الورقة';
    frame.className = 'receipt-frame';
    frame.style.width = `${paper.width}mm`;
    host.replaceChildren(frame);
  } else {
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:fixed;inset-inline-start:-10000px;top:0;width:${paper.width}mm;height:10px;border:0;visibility:hidden`;
    document.body.appendChild(frame);
  }
  const doc = frame.contentDocument!;
  doc.open();
  doc.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة</title></head><body></body></html>');
  doc.close();
  doc.body.innerHTML = tpl;   // القوالب كلها مبنية بـ esc
  const set = paper[doc.body.querySelector('.ticket') ? 'kitchen' : 'invoice'];
  const style = doc.createElement('style');
  style.textContent = css(paper.width === 58 ? 48 : 72, set.font);
  doc.head.appendChild(style);
  // الورقة أطول من عرضها دائماً، وإلا تقلبها الطابعة بالعرض وتصغّر الكتابة
  const height = Math.max(set.min, paper.width + 1, Math.ceil(doc.body.getBoundingClientRect().height * 25.4 / 96) + set.extra);
  const page = doc.createElement('style');
  page.textContent = `@page { size: ${paper.width}mm ${height}mm; margin: 0; }`;
  doc.head.appendChild(page);
  return { frame, height };
}
/** معاينة داخل عنصر في الصفحة */
export function previewThermal(tpl: string, paper: Paper, host: HTMLElement) {
  const { frame } = build(tpl, paper, `pc-preview-${host.dataset.previewId || 'x'}`, host);
  frame.style.height = `${Math.ceil(frame.contentDocument!.body.getBoundingClientRect().height) + 12}px`;
}
export function measureThermal(tpl: string, paper: Paper) {
  const { frame, height } = build(tpl, paper, 'pc-measure');
  frame.remove();
  return height;
}

const queue: string[] = [];
let printing = false;
function next() {
  const tpl = queue.shift();
  if (!tpl) { printing = false; return; }
  printing = true;
  const { frame } = build(tpl, getPaper(), 'pc-print-frame');
  setTimeout(() => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } finally { setTimeout(next, 700); }
  }, 150);
}
/** كل ورقة تنتظر التي قبلها، كي لا تضيع ورقة المطبخ عندما تأتي معها فاتورة */
export function printThermal(tpl: string) { queue.push(tpl); if (!printing) next(); }

// ---------- سجل الطباعة ----------
const LOG_KEY = 'pv-print-log';
export type LogKind = 'invoice' | 'kitchen' | 'shift';
interface LogEntry { ref: string; by: string | null; cafe: string; kind: LogKind; order: number | null; doc_no: string; total: number | null; snap: unknown; at: string; tries?: number }
const readQ = () => { const q = store.get<LogEntry[]>(LOG_KEY, []); return Array.isArray(q) ? q : []; };
const writeQ = (q: LogEntry[]) => store.set(LOG_KEY, q.slice(-300));
/** عدد الأوراق التي لم تُرفع بعد إلى السجل */
export const pendingLog = () => readQ().length;
let sending = false;

export async function flushPrintLog() {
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
      const tries = (e.tries || 0) + 1;   // خطأ في البيانات نفسها: بضع محاولات ثم تُترك
      writeQ(readQ().flatMap((x) => (x.ref !== e.ref ? [x] : tries < 10 ? [{ ...x, tries }] : [])));
    }
  } catch { /* تُعاد لاحقاً */ } finally { sending = false; }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flushPrintLog(); });
  setInterval(() => { if (readQ().length) flushPrintLog(); }, 30000);
  setTimeout(() => { if (readQ().length) flushPrintLog(); }, 3000);
}
const slimOrder = (o: PrintOrder) => ({
  no: o.no, kind: o.kind, table: o.table ?? null, table_label: o.table_label ?? null, name: o.name ?? '', phone: o.phone || '', note: o.note || '', created_at: o.created_at,
  total: o.total, paid: !!o.paid, pay_method: o.pay_method || null, got: o.got ?? null, change: o.change ?? null,
  discount: o.discount || 0, discount_pct: o.discount_pct ?? null,
  lines: (o.lines || []).map((l) => ({ name: l.name, price: l.price, qty: l.qty, note: l.note || '' })),
});
async function logPrint(cafeId: string, kind: LogKind, entry: Pick<LogEntry, 'order' | 'doc_no' | 'total' | 'snap'>) {
  try {
    const { data } = await sb.auth.getSession();
    writeQ([...readQ(), { ref: crypto.randomUUID(), by: data.session?.user?.id || null, cafe: cafeId, kind, at: new Date().toISOString(), ...entry, doc_no: entry.doc_no.slice(0, 40) }]);
  } catch { return; }
  flushPrintLog();
}
const orderLog = (o: PrintOrder) => ({ order: typeof o.id === 'number' ? o.id : null, doc_no: String(o.no ?? ''), total: o.total ?? null, snap: slimOrder(o) });

// ---------- الأوامر الجاهزة للشاشات ----------
/** ورقة المطبخ: تُطبع وتُعلَّم على الطلب (كي لا تُطبع تلقائياً مرة ثانية). تُرجع الطلب المحدّث أو null */
export async function printKitchen<T extends PrintOrder>(cafeId: string, o: T, { mark = true } = {}): Promise<T | null> {
  printThermal(kitchenTpl(o));
  logPrint(cafeId, 'kitchen', orderLog(o));
  if (!mark || o.ticket_at || typeof o.id !== 'number') return null;
  const { data, error } = await sb.rpc('order_mark_ticket', { p_cafe: cafeId, p_id: o.id });
  if (error) throw new Error(errText(error));
  return data as T;
}
/** فاتورة الزبون: تُعلَّم على الطلب ثم تُطبع. o قد يحمل got/change */
export async function printInvoice<T extends PrintOrder>(cafeId: string, o: T): Promise<T> {
  await loadPrintSettings(cafeId);
  const { data, error } = await sb.rpc('order_mark_printed', { p_cafe: cafeId, p_id: o.id });
  if (error) throw new Error(errText(error));
  const doc = { ...(data as T), got: o.got ?? null, change: o.change ?? null };
  printThermal(receiptTpl(doc));
  logPrint(cafeId, 'invoice', orderLog(doc));
  return data as T;
}
/** فاتورة دُفعت دون إنترنت: تُطبع من بيانات الجهاز، ولا تُعلَّم على الطلب */
export async function printInvoiceLocal(cafeId: string, o: PrintOrder) {
  try { await loadPrintSettings(cafeId); } catch { /* تُطبع دون الاسم */ }
  printThermal(receiptTpl(o));
  logPrint(cafeId, 'invoice', orderLog(typeof o.id === 'number' && o.id > 0 ? o : { ...o, id: undefined }));
}
export async function printShift(cafeId: string, sh: ShiftDoc) {
  try { await loadPrintSettings(cafeId); } catch { /* تُطبع دون الاسم */ }
  printThermal(shiftTpl(sh));
  logPrint(cafeId, 'shift', { order: null, doc_no: `وردية ${sh.id}`, total: sh.sales ?? null, snap: Object.fromEntries(SHIFT_KEYS.map((k) => [k, sh[k] ?? null])) });
}
export async function printReceipt(cafeId: string, d: ReceiptDoc) {
  try { await loadPrintSettings(cafeId); } catch { /* تُطبع دون الاسم */ }
  printThermal(docTpl(d));
  logPrint(cafeId, 'invoice', { order: null, doc_no: `${d.title} ${d.no}`, total: d.total[1], snap: { ...d, doc: true } });
}

// ---------- سجل الطباعة: إعادة الطباعة والمعاينة ----------
export interface LogRow { id: number; kind: LogKind; order_id: number | null; doc_no: string; total: number | null; snapshot: Record<string, unknown>; at: string; by: string | null }
export function tplOf(row: Pick<LogRow, 'kind' | 'snapshot'>, copy = false) {
  const s = { ...row.snapshot, copy } as Record<string, unknown>;
  if (row.kind === 'shift') return shiftTpl(s as unknown as ShiftDoc);
  if (row.kind === 'kitchen') return kitchenTpl(s as unknown as PrintOrder);
  return s.doc || s.title ? docTpl(s as unknown as ReceiptDoc) : receiptTpl(s as unknown as PrintOrder);
}
/** إعادة طباعة ورقة من السجل (تُكتب عليها «نسخة» وتُسجَّل نسخة جديدة) */
export async function reprint(cafeId: string, row: LogRow) {
  try { await loadPrintSettings(cafeId); } catch { /* تجاهل */ }
  printThermal(tplOf(row, true));
  logPrint(cafeId, row.kind, { order: row.order_id, doc_no: row.doc_no, total: row.total, snap: row.snapshot });
}
/** طلب تجربة (لا يُحفظ) */
export function sampleOrder(kind?: string | null): PrintOrder {
  const s = identityOf(kind).receipt.sample;
  const full = s.lines.reduce((t, l) => t + l.price * l.qty, 0);
  const discount = Math.round(full * 0.1), total = full - discount;   // خصم للتجربة، كي تظهر طريقة عرضه
  const got = cashSteps(total).at(-1) ?? total;
  return {
    no: 'تجربة', kind: s.kind, table: s.table ?? null, name: s.name ?? '', created_at: new Date().toISOString(), total, discount, discount_pct: 10, paid: true, pay_method: 'cash', got, change: got - total,
    lines: s.lines.map((l) => ({ ...l, note: l.note ?? '' })),
  };
}
