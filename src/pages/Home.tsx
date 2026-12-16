// =========================================================
// الصفحة الأولى: لوحة اليوم لمن يملك صلاحيتها، وإلا بطاقات الأدوات المتاحة للموظف.
// =========================================================
import { Link, Navigate } from 'react-router';
import { useBusiness } from '../session/session';
import { ExternalHome } from '../ui/ExternalHome';
import { toolsFor } from '../lib/tools';
import { StateBox } from '../ui/states';
import Dashboard from './Dashboard';

export default function Home() {
  const { business, profile } = useBusiness();
  if (business.external) return <ExternalHome name={business.name} logo={business.logo_url} color={business.brand_color} ext={business.external} boss={business.role === 'owner' || business.role === 'manager'} />;
  const tools = toolsFor(business, profile);
  if (tools.some((t) => t.id === 'dashboard')) return <Dashboard />;
  // أداة واحدة (المطبخ مثلاً): تُفتح مباشرة
  if (tools.length === 1) return <Navigate to={tools[0].path} replace />;
  if (!tools.length) {
    return (
      <StateBox icon="lock" title="لا توجد أدوات متاحة لك حالياً">
        <p>{business.suspended ? 'الحساب موقوف مؤقتاً. تواصل مع صاحب العمل، وكل البيانات محفوظة.' : business.state === 'expired' ? 'انتهى الاشتراك. أخبر صاحب العمل ليجدّده، وكل البيانات محفوظة.' : 'إذا كنت تحتاج إلى أداة، فاطلبها من صاحب العمل.'}</p>
      </StateBox>
    );
  }
  return (
    <div>
      <div className="page-head"><div><h2>أدواتك</h2><p className="muted">اختر ما تريد العمل عليه.</p></div></div>
      <div className="tiles">
        {tools.map((t) => {
          const Icon = t.icon;
          return <Link key={t.id} className="tile" to={t.path}><span className="tile-ico"><Icon size={22} /></span><b>{t.label(profile)}</b></Link>;
        })}
      </div>
    </div>
  );
}
