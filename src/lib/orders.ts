// =========================================================
// مشترك بين شاشة الطلبات (الكاشير) وشاشة المطبخ: أنواع البيانات، المؤقتات، أسماء الطاولات،
// تغذية الطلبات اللحظية (orders_board) ونداءات الطاولات (calls_list). الصلاحيات في القاعدة (pv_0006).
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from './supabase';
import { cacheGet, cacheSet, isNetError } from './offline';
import { beep } from './sound';
import type { Conn } from './live';

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'done' | 'cancelled';
export type OrderKind = 'table' | 'counter' | 'takeaway';
export interface OrderLine { id: number; name: string; price: number; qty: number; note: string | null; manual?: boolean; menu_price?: number | null }
export interface Order {
  id: number; no: number; kind: OrderKind; table: number | null; table_label?: string | null; name: string | null; phone?: string | null; note: string | null;
  status: OrderStatus; created_at: string; ready_at?: string | null; total: number; paid: boolean; pay_method: string | null;
  ticket_at: string | null; printed_at: string | null; cancel_reason?: string | null; merged_into?: number | null;
  card?: { id?: number; name: string | null; phone: string; stamped?: boolean; stamps?: number; free_spins?: number } | null; lines: OrderLine[];
  /** خصم الدفع وسببه، وجائزة عجلة الحظ المعلّقة على الطلب (pv_0074) */
  discount?: number; discount_pct?: number | null; discount_reason?: string | null; wheel_pct?: number | null;
  location?: { lat?: number; lng?: number; acc?: number; note?: string } | null;
}
export interface TableRow { no: number; label: string | null; active: boolean }
export interface BoardSettings { tables: number; accepting: boolean; takeaway: boolean; cashier_price?: boolean; can_price?: boolean; table_list?: TableRow[] }
export interface Board { role: string; settings: BoardSettings; orders: Order[] }

export const LATE_MIN = 15;
export const STATUS: Record<OrderStatus, { label: string; badge: string }> = {
  new: { label: 'جديد', badge: 'is-gold' },
  preparing: { label: 'قيد التحضير', badge: 'is-warn' },
  ready: { label: 'جاهز', badge: 'is-ok' },
  done: { label: 'تم التسليم', badge: '' },
  cancelled: { label: 'ملغى', badge: 'is-bad' },
};
export const METHODS: Record<string, string> = { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' };

/** المدة المنقضية بصيغة 05:32 أو 1:05:32 */
export function elapsed(from: string, to = Date.now()) {
  let s = Math.max(0, Math.floor((to - new Date(from).getTime()) / 1000));
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const p = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}
export const minutesSince = (ts: string) => (Date.now() - new Date(ts).getTime()) / 60000;
/** يعيد رسم المكوّن كل ثانية (للمؤقتات) */
export function useNow(every = 1000) {
  const [now, set] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
/** لون التأخير: late بعد ربع ساعة، warn بعد 70٪ منها */
export const lateClass = (o: Pick<Order, 'status' | 'created_at'>) => {
  if (o.status !== 'new' && o.status !== 'preparing') return '';
  const m = minutesSince(o.created_at);
  return m >= LATE_MIN ? 'is-late' : m >= LATE_MIN * 0.7 ? 'is-warnt' : '';
};

// ---------- الطاولات ----------
// اسم الطاولة بالأحرف والأرقام (A1، VIP2) هو ما يظهر؛ وإن لم يكن لها اسم يظهر رقمها (pv_0070)
export const tableName = (no: number | null | undefined, label?: string | null) => `طاولة ${label || (no ?? '')}`;
export function tablesOf(s: BoardSettings | undefined) {
  const map = new Map<number, TableRow>((s?.table_list || []).map((t) => [Number(t.no), t]));
  return {
    label: (no: number) => map.get(no)?.label || '',
    off: (no: number) => map.get(no)?.active === false,
    text: (no: number) => tableName(no, map.get(no)?.label),
  };
}
/** مكان الطلب: طاولة A1 / سفري · سامر / كاونتر */
export function placeOf(o: Pick<Order, 'kind' | 'table' | 'table_label' | 'name'>, flow?: { counter: string; take: string }) {
  if (o.kind === 'table') return `${tableName(o.table, o.table_label)}${o.name ? ` · ${o.name}` : ''}`;
  if (o.kind === 'takeaway') return `${flow?.take ?? 'سفري'}${o.name ? ` · ${o.name}` : ''}`;
  return `${flow?.counter ?? 'كاونتر'}${o.name ? ` · ${o.name}` : ''}`;
}

export async function setStatus(cafeId: string, id: number, status: OrderStatus, reason = '') {
  const { data, error } = await sb.rpc('order_set_status', { p_cafe: cafeId, p_id: id, p_status: status, p_reason: reason });
  if (error) throw error;
  return data as Order;
}

/** تغذية الطلبات: تحميل + إشارة لحظية + تحديث احتياطي كل 20 ثانية. onFresh = طلبات جديدة وصلت */
export function useOrdersFeed(cafeId: string, scope: 'active' | 'today', opts: { onFresh?: (b: Board, ids: number[]) => void; onCall?: () => void; onError?: (e: unknown) => void } = {}) {
  const [board, setBoard] = useState<Board | null>(null);
  const [conn, setConn] = useState<Conn>('');
  const known = useRef<Set<number> | null>(null);
  const o = useRef(opts); o.current = opts;
  const sc = useRef(scope); sc.current = scope;
  const busy = useRef(false), again = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const key = `board-${cafeId}-${sc.current}`;
      const res = await sb.rpc('orders_board', { p_cafe: cafeId, p_scope: sc.current });
      let data = res.data as Board | null, error = res.error as unknown;
      if (error && isNetError(error)) {
        // دون اتصال: آخر لوحة محفوظة على الجهاز
        setConn('off');
        if (!known.current && (data = cacheGet<Board>(key))) error = null;
      } else if (!error) cacheSet(key, data);
      if (error && !isNetError(error)) throw error;
      if (!error && data) {
        const fresh = known.current ? data.orders.filter((x) => !known.current!.has(x.id) && x.status === 'new').map((x) => x.id) : [];
        known.current = new Set([...(known.current || []), ...data.orders.map((x) => x.id)]);
        setBoard(data);
        if (fresh.length) { beep(3); o.current.onFresh?.(data, fresh); }
      }
    } catch (e) { o.current.onError?.(e); }
    busy.current = false;
    if (again.current) { again.current = false; load(); }
  }, [cafeId]);
  useEffect(() => { load(); }, [load, scope]);
  useEffect(() => {
    let t = 0;
    const soon = () => { clearTimeout(t); t = window.setTimeout(load, 250); };
    const ch = sb.channel(`orders:${cafeId}`).on('broadcast', { event: 'changed' }, soon)
      .on('broadcast', { event: 'call' }, () => o.current.onCall?.())
      .subscribe((s) => {
        setConn(s === 'SUBSCRIBED' ? 'on' : s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? 'off' : '');
        if (s === 'SUBSCRIBED' && known.current) soon();   // عاد الاتصال: نجلب ما فاتنا
      });
    const poll = window.setInterval(load, 20000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener('visibilitychange', vis); sb.removeChannel(ch); };
  }, [cafeId, load]);
  /** تحديث طلب واحد محلياً (بعد تغيير حالته أو دفعه) */
  const replace = useCallback((d: Order) => setBoard((b) => (b ? { ...b, orders: b.orders.some((x) => x.id === d.id) ? b.orders.map((x) => (x.id === d.id ? d : x)) : [...b.orders, d] } : b)), []);
  return { board, setBoard, conn, reload: load, replace };
}

// ---------- نداءات الطاولات ----------
export interface Call { id: number; kind: 'waiter' | 'charcoal' | 'bill'; table: number; table_label?: string | null; at: string; done_at: string | null; by?: string | null }
export interface CallsData { settings: { waiter: boolean; charcoal: boolean; bill: boolean }; calls: Call[] }
export const CALL: Record<Call['kind'], { label: string; short: string }> = {
  waiter: { label: 'نداء الكرسون', short: 'كرسون' },
  charcoal: { label: 'تغيير الفحم', short: 'فحم' },
  bill: { label: 'طلب الحساب', short: 'الحساب' },
};
export const CALL_LATE = 3;
export function useCalls(cafeId: string, enabled: boolean, onFresh?: (d: CallsData, ids: number[]) => void, onError?: (e: unknown) => void) {
  const [data, setData] = useState<CallsData>({ settings: { waiter: true, charcoal: false, bill: true }, calls: [] });
  // ready: الإعدادات الحقيقية وصلت (قبلها القيم افتراضية فلا تُحفظ فوقها)
  const [ready, setReady] = useState(!enabled);
  const known = useRef<Set<number> | null>(null);
  const cb = useRef(onFresh); cb.current = onFresh;
  const fail = useRef(onError); fail.current = onError;
  const load = useCallback(async () => {
    if (!enabled) return;
    const { data: d, error } = await sb.rpc('calls_list', { p_cafe: cafeId });
    if (error) { setReady(true); fail.current?.(error); return; }   // النداءات اختيارية: لا نزعج الكاشير بخطئها
    const cd = d as CallsData;
    const open = cd.calls.filter((c) => !c.done_at);
    const fresh = known.current ? open.filter((c) => !known.current!.has(c.id)).map((c) => c.id) : [];
    known.current = new Set(open.map((c) => c.id));
    setData(cd);
    setReady(true);
    if (fresh.length) { beep(2); cb.current?.(cd, fresh); }
  }, [cafeId, enabled]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  return { calls: data, setCalls: setData, reloadCalls: load, callsReady: ready };
}
