// =========================================================
// الكاشير دون إنترنت (pv_0015). الطلب الجديد يحمل رقماً مرجعياً من الجهاز؛ إذا انقطع الإنترنت يُحفظ في
// «صندوق الصادر» على الجهاز ويُرسل تلقائياً بالرقم نفسه عند عودة الاتصال، فلا يتكرر (الخادم يُرجع الطلب السابق).
// المفاتيح نفسها في تطبيق PrimeView (pv-outbox-<النشاط>، pv-cache-*) كي لا يضيع طلب عند الانتقال بين الواجهتين.
// =========================================================
import { useEffect, useRef, useState } from 'react';
import { sb } from './supabase';

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const OUT = (cafeId: string) => `pv-outbox-${cafeId}`;

export const cacheGet = <T,>(key: string) => store.get<T | null>(`pv-cache-${key}`, null);
export const cacheSet = (key: string, v: unknown) => store.set(`pv-cache-${key}`, v);

/** خطأ شبكة (لا اتصال، أو انقطع أثناء الطلب)، وليس رفضاً من الخادم */
export function isNetError(error: unknown) {
  if (!navigator.onLine) return true;
  if (!error) return false;
  const e = error as { message?: string; status?: number };
  const m = String(e.message || error);
  if (/[؀-ۿ]/.test(m)) return false;   // رسائل الخادم عربية: رفض حقيقي
  return /fetch|network|load failed|timeout|timed out|offline|ERR_/i.test(m) || e.status === 0;
}

export interface OutView { kind: string; table: number | null; name: string; note: string; lines: Array<{ name: string; qty: number; note: string; price: number }>; total: number }
export interface OutItem { ref: string; at: number; args: Record<string, unknown>; view: OutView; printed: boolean; error?: string }

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const outbox = (cafeId: string) => store.get<OutItem[]>(OUT(cafeId), []);
function save(cafeId: string, list: OutItem[]) {
  if (!store.set(OUT(cafeId), list)) throw new Error('ذاكرة الجهاز ممتلئة');
  emit();
}
const patch = (cafeId: string, ref: string, fn: (x: OutItem) => OutItem) => save(cafeId, outbox(cafeId).map((x) => (x.ref === ref ? fn(x) : x)));
export const dropFromOutbox = (cafeId: string, ref: string) => save(cafeId, outbox(cafeId).filter((x) => x.ref !== ref));
export const markPrinted = (cafeId: string, ref: string) => patch(cafeId, ref, (x) => ({ ...x, printed: true }));
export const retryItem = (cafeId: string, ref: string) => patch(cafeId, ref, (x) => { const { error: _e, ...rest } = x; return rest; });

const call = (cafeId: string, it: OutItem) => sb.rpc('staff_place_order_ref', { p_ref: it.ref, p_cafe: cafeId, p_printed: !!it.printed, ...it.args });

/** إرسال طلب من نقطة البيع: { data } عند النجاح، { error } عند الرفض، { queued } إن حُفظ على الجهاز */
export async function placeOrder<T>(cafeId: string, args: Record<string, unknown>, view: OutView): Promise<{ data?: T; error?: unknown; queued?: OutItem }> {
  const it: OutItem = { ref: crypto.randomUUID(), at: Date.now(), args, view, printed: false };
  if (navigator.onLine) {
    const { data, error } = await call(cafeId, it);
    if (!error) return { data: data as T };
    if (!isNetError(error)) return { error };
  }
  try { save(cafeId, [...outbox(cafeId), it]); } catch (error) { return { error }; }   // ذاكرة الجهاز ممتلئة: يبقى الطلب على الشاشة
  return { queued: it };
}

let flushing = false;
export async function flushOutbox<T>(cafeId: string, h: { onSent?: (o: T, it: OutItem) => void; onFailed?: (it: OutItem, msg: string) => void } = {}) {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const it of outbox(cafeId)) {
      if (it.error) continue;   // رفضه الخادم: ينتظر قرار الكاشير
      const { data, error } = await call(cafeId, it);
      if (error && isNetError(error)) break;
      if (error) {
        const msg = /[؀-ۿ]/.test(error.message || '') ? error.message : 'رفض الخادم الطلب';
        patch(cafeId, it.ref, (x) => ({ ...x, error: msg }));
        h.onFailed?.(it, msg);
        continue;
      }
      dropFromOutbox(cafeId, it.ref);
      h.onSent?.(data as T, it);
    }
  } finally { flushing = false; }
}

/** صندوق الصادر وحالة الاتصال، مع الإرسال التلقائي (عند عودة الاتصال، وكل 15 ثانية، وعند العودة إلى الشاشة) */
export function useOutbox<T>(cafeId: string, h: { onSent?: (o: T, it: OutItem) => void; onFailed?: (it: OutItem, msg: string) => void }) {
  const hr = useRef(h);
  hr.current = h;
  const [list, setList] = useState(() => outbox(cafeId));
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const paint = () => { setList(outbox(cafeId)); setOnline(navigator.onLine); };
    const go = () => flushOutbox<T>(cafeId, { onSent: (o, it) => hr.current.onSent?.(o, it), onFailed: (it, m) => hr.current.onFailed?.(it, m) });
    const net = () => { paint(); go(); };
    const st = (e: StorageEvent) => { if (e.key === OUT(cafeId)) paint(); };
    const vis = () => { if (!document.hidden) go(); };
    subs.add(paint);
    window.addEventListener('online', net); window.addEventListener('offline', net);
    window.addEventListener('storage', st);
    document.addEventListener('visibilitychange', vis);
    const t = window.setInterval(go, 15000);
    paint(); go();
    return () => { subs.delete(paint); window.removeEventListener('online', net); window.removeEventListener('offline', net); window.removeEventListener('storage', st); document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, [cafeId]);
  return { list, online, flush: () => flushOutbox<T>(cafeId, { onSent: (o, it) => hr.current.onSent?.(o, it), onFailed: (it, m) => hr.current.onFailed?.(it, m) }) };
}
