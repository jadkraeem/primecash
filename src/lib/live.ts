// =========================================================
// التحديث اللحظي: إشارة «تغيّر شيء» من القاعدة (نفس قناة شاشة الطلبات)،
// مع تحديث احتياطي دوري، وعند العودة إلى الصفحة.
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from './supabase';

export type Conn = 'on' | 'off' | '';

/** عند تغيير الفترة بسرعة: يُقبل جواب آخر طلب فقط. const fresh = begin(); … if (!fresh()) return; */
export function useLatest() {
  const n = useRef(0);
  return useCallback(() => { const id = ++n.current; return () => id === n.current; }, []);
}

export function useCafeChanges(cafeId: string, load: () => void, every = 30000): Conn {
  const [conn, setConn] = useState<Conn>('');
  const fn = useRef(load);
  fn.current = load;
  useEffect(() => {
    let t = 0, ready = false;
    const soon = () => { clearTimeout(t); t = window.setTimeout(() => fn.current(), 300); };
    const ch = sb.channel(`orders:${cafeId}`).on('broadcast', { event: 'changed' }, soon).subscribe((s) => {
      setConn(s === 'SUBSCRIBED' ? 'on' : s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? 'off' : '');
      if (s === 'SUBSCRIBED') { if (ready) soon(); ready = true; }
    });
    const iv = window.setInterval(() => fn.current(), every);
    const vis = () => { if (!document.hidden) fn.current(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', vis); sb.removeChannel(ch); };
  }, [cafeId, every]);
  return conn;
}
