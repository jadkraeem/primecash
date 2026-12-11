// =========================================================
// الجلسة: المستخدم، حساباته (المقهى وفروعه)، الحساب النشط، ونوع نشاطه.
// نفس جلسة تطبيق PrimeView: من دخل هناك يدخل هنا مباشرة.
// =========================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb, errText } from '../lib/supabase';
import { ACTIVE_CAFE_KEY } from '../lib/config';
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

const readActive = () => { try { return localStorage.getItem(ACTIVE_CAFE_KEY) || ''; } catch { return ''; } };
const saveActive = (id: string) => { try { localStorage.setItem(ACTIVE_CAFE_KEY, id); } catch { /* المتصفح يمنع التخزين: نكمل دونه */ } };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeId, setActiveId] = useState(readActive);

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('my_cafes');
    if (e) { setError(errText(e)); setStatus('error'); return; }
    const list = (data || []) as Business[];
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
      if (event === 'SIGNED_OUT' || !s) { setBusinesses([]); setStatus('signed-out'); }
      else if (event === 'SIGNED_IN') { setStatus('loading'); load(); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [load]);

  const business = useMemo(
    () => businesses.find((b) => b.id === activeId) || businesses[0] || null,
    [businesses, activeId],
  );

  const value = useMemo<SessionValue>(() => ({
    status, error, session, businesses, business,
    profile: profileOf(business?.kind),
    switchTo: (id) => { saveActive(id); setActiveId(id); },
    reload: async () => { setStatus('loading'); await load(); },
    refresh: load,
    signOut: async () => { await sb.auth.signOut(); },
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
