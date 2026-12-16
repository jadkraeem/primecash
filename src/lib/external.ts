// =========================================================
// مشاريع برايم فيو الخاصة (مثل ديلي دوز) داخل تطبيق الفريق:
// فتح المشروع بجلسة الموظف (دالة الجسر في قاعدة المشروع تتحقق منه هنا ثم تعيد جلسة جاهزة)،
// ومزامنة الإيقاف والإزالة إلى قاعدة المشروع فوراً.
// =========================================================
import { sb } from './supabase';

export interface External { project: string; app_url: string; bridge_url: string }

async function bridge(ext: External, body: Record<string, unknown>) {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('انتهت جلستك. ادخل من جديد.');
  let r: Response;
  try {
    r = await fetch(ext.bridge_url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, hub_token: token }) });
  } catch { throw new Error('تعذّر الاتصال. تحقق من الإنترنت ثم حاول مجدداً.'); }
  const out = await r.json().catch(() => null) as Record<string, unknown> | null;
  if (!r.ok || !out || out.error) throw new Error(typeof out?.error === 'string' ? out.error : 'تعذّر فتح المشروع. حاول بعد قليل.');
  return out;
}

/** يفتح المشروع على صفحة دور الموظف (الجلسة تُحفظ بمفتاح تلك الصفحة، فالنطاق واحد) */
export async function openExternal(ext: External) {
  const out = await bridge(ext, { action: 'open' });
  const page = String(out.page || ''), store = String(out.store || '');
  if (!/^[a-z-]+\.html$/.test(page) || !/^[a-z-]+$/.test(store) || !out.session) throw new Error('ردّ غير متوقع من المشروع.');
  localStorage.setItem(store, JSON.stringify(out.session));
  location.href = new URL(page, ext.app_url).href;
}

/** بعد إيقاف موظف أو إزالته: يُقفل حسابه في قاعدة المشروع أيضاً */
export async function syncExternal(ext: External, userId: string) {
  await bridge(ext, { action: 'sync', user_id: userId });
}
