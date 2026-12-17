// =========================================================
// خطأ غير متوقع داخل صفحة، أو تعذّر تحميل ملف الأداة (انقطاع، أو نُشرت نسخة أحدث والصفحة مفتوحة).
// أي خطأ: إعادة تحميل تلقائية مرة واحدة (كل دقيقة على الأكثر) تجلب النسخة الجديدة، لأن الصفحة المفتوحة
// من قبل النشر قد تعمل بملفات قديمة. إن تكرر الخطأ نعرض تفاصيله في سطر صغير ليسهل إصلاحه.
// =========================================================
import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { Spinner, StateBox } from './states';
import { reportError } from '../lib/errors';

const KEY = 'pc-chunk-reload';
const isChunk = (e: unknown) => /dynamically imported module|importing a module script|preload CSS/i.test((e as Error)?.message || '');
function mayReload() {
  try { return navigator.onLine && Date.now() - Number(sessionStorage.getItem(KEY) || 0) > 60000; } catch { return false; }
}

export function RouteError() {
  const error = useRouteError();
  const chunk = isChunk(error);
  const auto = mayReload();
  const detail = String((error as Error)?.message || (error as { statusText?: string })?.statusText || '').slice(0, 160);
  useEffect(() => {
    // تكرر الخطأ بعد إعادة التحميل: خطأ حقيقي، فنبلغ لوحة الإدارة
    if (!auto) { console.error(error); reportError(error); return; }
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { return; }
    location.reload();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (auto) return <Spinner label="جارٍ تحميل النسخة الجديدة…" />;
  return (
    <StateBox title={chunk ? 'تعذّر فتح هذه الصفحة' : 'حدث خطأ في هذه الصفحة'}>
      <p>{chunk ? 'تأكد من الإنترنت ثم أعد المحاولة. بياناتك محفوظة.' : 'بياناتك محفوظة. أعد تحميل الصفحة، وإن تكرر الخطأ فتواصل معنا.'}</p>
      <button className="btn btn-primary" type="button" onClick={() => location.reload()}>إعادة المحاولة</button>
      {detail && <p className="muted small" dir="ltr">{detail}</p>}
    </StateBox>
  );
}
