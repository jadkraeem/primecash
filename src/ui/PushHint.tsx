// تذكير واحد على الجوال بأن الإشعارات متاحة. يختفي بعد التفعيل أو الإغلاق، ولا يعود
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { BellRing, X } from 'lucide-react';
import { isIOS, isInstalled, pushSupported } from '../lib/push';

const KEY = 'pc-push-hint';
const show = () => {
  try { if (localStorage.getItem(KEY)) return false; } catch { return false; }
  if (!matchMedia('(pointer: coarse)').matches) return false;
  return pushSupported() ? Notification.permission === 'default' : isIOS() && !isInstalled();
};
export function PushHint() {
  const [on, setOn] = useState(show);
  const here = useLocation().pathname === '/settings';
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* نكمل */ } setOn(false); };
  if (!on || here) return null;
  return (
    <div className="banner is-info push-hint"><BellRing size={18} aria-hidden />
      <span>تصلك الطلبات والموافقات على جوالك والبرنامج مغلق. <Link to="/settings#push" onClick={close}>فعّل الإشعارات</Link></span>
      <button className="icon-btn icon-btn-sm" type="button" aria-label="إغلاق التذكير" onClick={close}><X size={16} /></button>
    </div>
  );
}
