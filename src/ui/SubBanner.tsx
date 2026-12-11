// شريط حالة الاشتراك: يظهر عند قرب الانتهاء أو بعده فقط
import { useBusiness } from '../session/session';
import { fmtDay } from '../lib/format';

export function SubBanner() {
  const { business: b } = useBusiness();
  const boss = b.role === 'owner' || b.role === 'manager';
  const end = b.ends_at ? new Date(b.ends_at) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - Date.now()) / 864e5) : 0;
  const graceLeft = end ? Math.ceil((end.getTime() + b.grace_days * 864e5 - Date.now()) / 864e5) : 0;

  if (b.state === 'active' && (daysLeft > 7 || !boss)) return null;
  if (!boss) {
    return <div className="banner is-warn">انتهى الاشتراك{b.state === 'grace' ? ' وسيُقفل قريباً' : ' وأُقفلت الأدوات'}. أخبر صاحب العمل ليجدّده.</div>;
  }
  if (b.state === 'active') {
    return <div className="banner is-warn">ينتهي اشتراكك في <b>{end && fmtDay(end)}</b>، بقي {daysLeft} {daysLeft === 1 ? 'يوم' : 'أيام'}. جدّده من تطبيق PrimeView أو تواصل معنا.</div>;
  }
  if (b.state === 'grace') {
    return <div className="banner is-warn">انتهى اشتراكك في <b>{end && fmtDay(end)}</b>. تبقى أدواتك مفتوحة {graceLeft} {graceLeft === 1 ? 'يوماً' : 'أيام'} أخرى، فجدّد قبل أن تُقفل.</div>;
  }
  return <div className="banner is-bad">انتهى اشتراكك وأُقفلت الأدوات. <b>بياناتك محفوظة</b>، جدّد ليعود كل شيء كما كان.</div>;
}
