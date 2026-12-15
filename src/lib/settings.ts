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
  /** باقات جاهزة بسعر واحد، لأنواع نشاط محددة */
  plans: Plan[];
  plans_note: string;
  /** مدد الاشتراك المتاحة وخصم كل مدة (نسبة %) */
  periods: Period[];
  /** التجربة المجانية التي يبدؤها الزائر بنفسه */
  trial: { on: boolean; days: number };
}
/** «7 أيام»، «14 يوماً» */
export const daysText = (n: number) => (n === 1 ? 'يوماً واحداً' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوماً`);
export interface Period { months: number; off: number }
/** نفس الافتراضي في القاعدة (private.pc_periods) */
export const DEFAULT_PERIODS: Period[] = [{ months: 1, off: 0 }, { months: 3, off: 0 }, { months: 6, off: 5 }, { months: 12, off: 15 }];
/** «شهر»، «3 أشهر»، «سنة» */
export const periodText = (m: number) => (m === 1 ? 'شهر' : m === 12 ? 'سنة' : m === 24 ? 'سنتان' : m === 2 ? 'شهران' : m <= 10 ? `${m} أشهر` : `${m} شهراً`);
export interface Plan { id: string; name: string; monthly: number; setup: number; featured?: boolean; kinds: BusinessKind[]; modules: string[]; features: string[] }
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
  plans: [],
  plans_note: '',
  periods: DEFAULT_PERIODS,
  trial: { on: false, days: 7 },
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
          // إضافة ناقصة الحقول (مثل requires) لا تُسقط صفحة الاشتراك: تُكمَّل بقيم آمنة
          addons: Array.isArray(p?.addons) ? (p.addons as Addon[]).filter((a) => a && typeof a.id === 'string' && Array.isArray(a.kinds)).map((a) => ({ ...a, requires: Array.isArray(a.requires) ? a.requires : [] })) : [],
          plans: Array.isArray(p?.plans) ? (p.plans as Plan[]).filter((x) => x && typeof x.id === 'string' && Array.isArray(x.kinds) && Array.isArray(x.modules)).map((x) => ({ ...x, features: Array.isArray(x.features) ? x.features : [] })) : [],
          plans_note: typeof p?.plans_note === 'string' ? p.plans_note : '',
          periods: (() => {
            const l = (Array.isArray(p?.periods) ? p.periods as Array<Period & { enabled?: boolean }> : [])
              .filter((x) => x && x.enabled !== false && Number.isInteger(Number(x.months)) && Number(x.months) >= 1 && Number(x.months) <= 36)
              .map((x) => ({ months: Number(x.months), off: Math.min(90, Math.max(0, Number(x.off) || 0)) }));
            return l.length ? l.sort((a, b) => a.months - b.months) : DEFAULT_PERIODS;
          })(),
          trial: { on: p?.trial?.on === true, days: Math.min(30, Math.max(1, Math.round(Number(p?.trial?.days)) || 7)) },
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
