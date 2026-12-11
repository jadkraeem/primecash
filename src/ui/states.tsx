// حالات عامة: التحميل، الخطأ، القفل، والحساب الفارغ
import type { ReactNode } from 'react';
import { Lock, TriangleAlert } from 'lucide-react';

export const Spinner = ({ label = 'جارٍ التحميل…' }: { label?: string }) => (
  <div className="state" role="status"><span className="spinner" aria-hidden />{label}</div>
);

export function StateBox({ icon = 'alert', title, children }: { icon?: 'alert' | 'lock'; title: string; children?: ReactNode }) {
  const Icon = icon === 'lock' ? Lock : TriangleAlert;
  return (
    <div className="state">
      <span className="state-ico"><Icon size={26} /></span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
