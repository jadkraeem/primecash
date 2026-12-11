// =========================================================
// الجلسة: المستخدم، حساباته (المقهى وفروعه)، الحساب النشط، ونوع نشاطه.
// نفس جلسة تطبيق PrimeView: من دخل هناك يدخل هنا مباشرة.
// =========================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb, errText } from '../lib/supabase';
import { ACTIVE_CAFE_KEY } from '../lib/config';
import { cacheGet, cacheSet, isNetError } from '../lib/offline';
import { pushForget, pushSync } from '../lib/push';
import { profileOf, type BusinessProfile } from '../business/profiles';
import type { Business } from './types';

type Status = 'loading' | 'signed-out' | 'no-business' | 'ready' | 'error';

interface SessionValue {
  status: Status;
  error: string;
  session: Session | null;
  businesses: Business[];
  business: Business | null;
  profile: BusinessProfile;
  switchTo: (id: string) => void;
  reload: () => Promise<void>;
  /** تحديث هادئ لبيانات الحسابات دون إظهار شاشة التحميل */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

const readActive = () => {
  // فُتح من إشعار يخص فرعاً بعينه (?b=): نبدأ به، وننظّف العنوان
  const q = new URLSearchParams(location.search), b = q.get('b');
  if (b && /^[0-9a-f-]{36}$/i.test(b)) { saveActive(b); q.delete('b'); history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}`); }
  try { return localStorage.getItem(ACTIVE_CAFE_KEY) || ''; } catch { return ''; }
};
const saveActive = (id: string) => { try { localStorage.setItem(ACTIVE_CAFE_KEY, id); } catch { /* المتصفح يمنع التخزين: نكمل دونه */ } };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeId, setActiveId] = useState(readActive);

  // المستخدم الذي حُمّلت بياناته: العودة إلى الصفحة تُطلق SIGNED_IN من جديد، ولا يجوز أن تعيد تحميل البرنامج (يضيع الطلب الجاري)
  const loadedFor = useRef('');

  const load = useCallback(async (quiet = false) => {
    const { data: a } = await sb.auth.getSession();
    const uid = a.session?.user.id || '';
    const { data, error: e } = await sb.rpc('my_cafes');
    let list = (data || []) as Business[];
    if (e) {
      if (quiet) return;   // تحديث هادئ فشل: تبقى الشاشة كما هي
      // دون إنترنت: آخر نسخة محفوظة لهذا المستخدم، كي تعمل نقطة البيع بعد إعادة فتح الصفحة
      const saved = uid && isNetError(e) ? cacheGet<Business[]>(`cafes-${uid}`) : null;
      if (!saved?.length) { setError(errText(e)); setStatus('error'); return; }
      list = saved;
    } else if (uid) cacheSet(`cafes-${uid}`, list);
    loadedFor.current = list.length ? uid : '';
    setBusinesses(list);
    setStatus(list.length ? 'ready' : 'no-business');
  }, []);

  useEffect(() => {
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) load(); else setStatus('signed-out');
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT' || !s) { loadedFor.current = ''; setBusinesses([]); setStatus('signed-out'); }
      // setTimeout: لا يجوز استدعاء Supabase من داخل هذا المستمع مباشرة (قفل الجلسة)
      else if (event === 'SIGNED_IN') {
        const same = s.user.id === loadedFor.current;
        if (!same) setStatus('loading');
        setTimeout(() => load(same), 0);
      }
    });
    const back = () => { if (loadedFor.current) load(true); };   // عاد الاتصال: تحديث هادئ
    window.addEventListener('online', back);
    return () => { alive = false; sub.subscription.unsubscribe(); window.removeEventListener('online', back); };
  }, [load]);

  const business = useMemo(
    () => businesses.find((b) => b.id === activeId) || businesses[0] || null,
    [businesses, activeId],
  );

  const uid = session?.user.id;
  useEffect(() => { if (uid) pushSync(); }, [uid]);

  // عند لحظة انتهاء الاشتراك والصفحة مفتوحة: تحديث هادئ كي تُقفل الأدوات هنا كما أُقفلت في الخادم
  const endsAt = business?.trial ? business.ends_at : null;
  useEffect(() => {
    const ms = endsAt ? new Date(endsAt).getTime() - Date.now() : 0;
    if (ms <= 0 || ms > 2 ** 31 - 1) return;
    const t = setTimeout(() => load(true), ms + 1500);
    return () => clearTimeout(t);
  }, [endsAt, load]);

  const value = useMemo<SessionValue>(() => ({
    status, error, session, businesses, business,
    profile: profileOf(business?.kind),
    switchTo: (id) => { saveActive(id); setActiveId(id); },
    reload: async () => { setStatus('loading'); await load(); },
    refresh: () => load(true),
    signOut: async () => { await pushForget(); await sb.auth.signOut(); },
  }), [status, error, session, businesses, business, load]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession خارج SessionProvider');
  return v;
}

/** للشاشات التي تعمل داخل الهيكل فقط (الحساب موجود دائماً هناك) */
export function useBusiness() {
  const { business, profile } = useSession();
  if (!business) throw new Error('لا يوجد حساب نشط');
  return { business, profile };
}
