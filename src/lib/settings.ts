// =========================================================
// إعدادات برايم كاش من صفحة إعدادات PrimeView (قسم «برايم كاش»):
// الوصف في شاشة الدخول، ورسالة لكل المستخدمين، وأنواع النشاط المتاحة للبيع.
// تُقرأ من pv_content (قراءة عامة)، وتعود القيم الافتراضية إذا تعذّر التحميل.
// =========================================================
import { useEffect, useState } from 'react';
import { sb } from './supabase';
import type { BusinessKind } from '../business/profiles';

export interface ProductSettings {
  tagline: string;
  notice: string;
  kinds: Partial<Record<BusinessKind, boolean>>;
  /** دليل الإضافات وأسعارها (يعدّله مدير PrimeView) */
  addons: Addon[];
}
export interface Addon {
  id: string; name: string; desc: string; group: string;
  setup: number; monthly: number; max?: number; unit?: string;
  kinds: BusinessKind[]; requires: string[]; locked?: boolean;
}

export const DEFAULT_SETTINGS: ProductSettings = {
  tagline: 'نظام البيع والمحاسبة لأعمالك',
  notice: '',
  kinds: { cafe: true, restaurant: true },
  addons: [],
};

let cache: Promise<ProductSettings> | null = null;

function fetchSettings(): Promise<ProductSettings> {
  if (!cache) {
    cache = Promise.resolve(sb.from('pv_content').select('data').eq('id', 1).maybeSingle())
      .then(({ data }) => {
        const p = (data?.data as { primecash?: Partial<ProductSettings> } | null)?.primecash;
        return {
          tagline: typeof p?.tagline === 'string' && p.tagline.trim() ? p.tagline.trim() : DEFAULT_SETTINGS.tagline,
          notice: typeof p?.notice === 'string' ? p.notice.trim() : '',
          kinds: p?.kinds && typeof p.kinds === 'object' ? p.kinds : DEFAULT_SETTINGS.kinds,
          addons: Array.isArray(p?.addons) ? (p.addons as Addon[]).filter((a) => a && typeof a.id === 'string' && Array.isArray(a.kinds)) : [],
        };
      })
      .catch(() => { cache = null; return DEFAULT_SETTINGS; });
  }
  return cache;
}

export function useProductSettings() {
  const [s, setS] = useState<ProductSettings | null>(null);
  useEffect(() => { let alive = true; fetchSettings().then((v) => { if (alive) setS(v); }); return () => { alive = false; }; }, []);
  return s;
}
