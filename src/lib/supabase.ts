// عميل Supabase الوحيد في التطبيق
import { createClient } from '@supabase/supabase-js';
import { AUTH_STORAGE_KEY, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_STORAGE_KEY },
});

/** رسالة الخطأ بالعربية: رسالة القاعدة إن كانت عربية، وإلا رسالة عامة واضحة */
export function errText(error: unknown): string {
  const m = (error as { message?: string } | null)?.message || '';
  if (/[؀-ۿ]/.test(m)) return m;
  if (/fetch|network|failed to/i.test(m)) return 'تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.';
  return 'حدث خطأ، حاول مرة أخرى.';
}
