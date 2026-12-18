// =========================================================
// اقتراح الاسم الإنكليزي للصنف من اسمه العربي (المساعد الذكي، وضع translate).
// اقتراح فقط: لا يُكتب في الخانة إلا إذا ضغط المستخدم عليه.
// =========================================================
import { useEffect, useState } from 'react';
import { ASSISTANT_URL } from './config';
import { sb } from './supabase';

const cache = new Map<string, string>();
const AR = /[؀-ۿ]/;

async function suggestEnglish(cafe: string, name: string): Promise<string> {
  const key = name.trim();
  if (cache.has(key)) return cache.get(key)!;
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(ASSISTANT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session?.access_token || ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafe, mode: 'translate', name: key }),
  }).catch(() => null);
  const out = await res?.json().catch(() => null);
  const en = res?.ok && typeof out?.en === 'string' ? out.en : '';
  if (en) cache.set(key, en);
  return en;
}

/** يقترح ترجمة بعد توقف الكتابة قليلاً؛ يُرجع '' إن لم يوجد اقتراح جديد */
export function useEnSuggest(cafe: string, name: string, current: string): { text: string; busy: boolean } {
  const [state, setState] = useState({ for: '', text: '', busy: false });
  const key = name.trim();
  useEffect(() => {
    if (!AR.test(key) || key.length < 2) return;
    let alive = true;
    const t = setTimeout(async () => {
      setState({ for: key, text: '', busy: true });
      const en = await suggestEnglish(cafe, key);
      if (alive) setState({ for: key, text: en, busy: false });
    }, cache.has(key) ? 0 : 800);
    return () => { alive = false; clearTimeout(t); };
  }, [cafe, key]);
  if (state.for !== key || !AR.test(key)) return { text: '', busy: false };
  return { text: state.text && state.text.toLowerCase() !== current.trim().toLowerCase() ? state.text : '', busy: state.busy };
}
