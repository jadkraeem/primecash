// شريط حالة الاشتراك: يظهر عند قرب الانتهاء أو بعده فقط. وللحساب التجريبي يظهر دائماً مع الوقت الباقي
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useBusiness } from '../session/session';
import { fmtDay } from '../lib/format';
import { fmtDT } from '../lib/dates';

const part = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
function TrialBanner({ end }: { end: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t); }, []);
  const m = Math.ceil((new Date(end).getTime() - now) / 60000);
  if (m <= 0) return <div className="banner is-bad"><span>انتهت الفترة التجريبية، وبياناتك محفوظة. <Link to="/signup">اطلب اشتراكك</Link> لتكمل من حيث توقفت.</span></div>;
  const d = Math.floor(m / 1440), h = Math.floor(m / 60);
  const left = d ? part(d, 'يوم', 'يومان', 'أيام', 'يوماً') : h ? part(h, 'ساعة', 'ساعتان', 'ساعات', 'ساعة') : part(m, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');
  return <div className="banner is-info"><span>حساب تجريبي، بقي <b>{left}</b> (حتى {fmtDT(end)}). <Link to="/signup">اطلب اشتراكك</Link></span></div>;
}

export function SubBanner() {
  const { business: b } = useBusiness();
  const boss = b.role === 'owner' || b.role === 'manager';
  const end = b.ends_at ? new Date(b.ends_at) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - Date.now()) / 864e5) : 0;
  const graceLeft = end ? Math.ceil((end.getTime() + b.grace_days * 864e5 - Date.now()) / 864e5) : 0;

  if (b.suspended) return <div className="banner is-bad" role="alert"><span>تم إيقاف هذا الحساب مؤقتاً، وبياناتك كلها محفوظة. تواصل معنا لإعادة تشغيله.</span></div>;
  if (b.trial && b.ends_at) return <TrialBanner end={b.ends_at} />;
  if (b.state === 'active' && (daysLeft > 7 || !boss)) return null;
  if (!boss) {
    return <div className="banner is-warn">انتهى الاشتراك{b.state === 'grace' ? ' وسيُقفل قريباً' : ' وأُقفلت الأدوات'}. أخبر صاحب العمل ليجدّده.</div>;
  }
  if (b.state === 'active') {
    return <div className="banner is-warn">ينتهي اشتراكك في <b>{end && fmtDay(end)}</b>، بقي {daysLeft} {daysLeft === 1 ? 'يوم' : 'أيام'}. تواصل معنا لتجديده.</div>;
  }
  if (b.state === 'grace') {
    return <div className="banner is-warn">انتهى اشتراكك في <b>{end && fmtDay(end)}</b>. تبقى أدواتك مفتوحة {graceLeft} {graceLeft === 1 ? 'يوماً' : 'أيام'} أخرى، فجدّد قبل أن تُقفل.</div>;
  }
  return <div className="banner is-bad">انتهى اشتراكك وأُقفلت الأدوات. <b>بياناتك محفوظة</b>، جدّد ليعود كل شيء كما كان.</div>;
}
