// =========================================================
// الصفحة الأولى: لوحة اليوم لمن يملك صلاحيتها، وإلا بطاقات الأدوات المتاحة للموظف.
// =========================================================
import { ArrowUpLeft } from 'lucide-react';
import { Link } from 'react-router';
import { useBusiness } from '../session/session';
import { classicUrl, toolsFor } from '../lib/tools';
import { StateBox } from '../ui/states';
import Dashboard from './Dashboard';

export default function Home() {
  const { business, profile } = useBusiness();
  const tools = toolsFor(business, profile);
  if (tools.some((t) => t.id === 'dashboard')) return <Dashboard />;
  if (!tools.length) {
    return (
      <StateBox icon="lock" title="لا توجد أدوات متاحة لك حالياً">
        <p>{business.state === 'expired' ? 'انتهى الاشتراك. أخبر صاحب العمل ليجدّده، وكل البيانات محفوظة.' : 'إذا كنت تحتاج إلى أداة، فاطلبها من صاحب العمل.'}</p>
      </StateBox>
    );
  }
  return (
    <div>
      <div className="page-head"><div><h2>أدواتك</h2><p className="muted">اختر ما تريد العمل عليه.</p></div></div>
      <div className="tiles">
        {tools.map((t) => {
          const Icon = t.icon;
          const body = <><span className="tile-ico"><Icon size={22} /></span><b>{t.label(profile)}</b>{!t.path && <ArrowUpLeft className="tile-ext" size={14} aria-hidden />}</>;
          return t.path
            ? <Link key={t.id} className="tile" to={t.path}>{body}</Link>
            : <a key={t.id} className="tile" href={classicUrl(t)}>{body}</a>;
        })}
      </div>
    </div>
  );
}
