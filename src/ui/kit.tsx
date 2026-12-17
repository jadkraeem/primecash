// =========================================================
// قطع مشتركة للشاشات: حارس الأداة (الدور والاشتراك)، رأس الصفحة، بطاقة رقم،
// شريط الفترات للتقارير، أزرار الاختيار، وحالة الاتصال اللحظي.
// =========================================================
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useBusiness } from '../session/session';
import { ROLE_LABEL } from '../session/types';
import { TOOLS } from '../lib/tools';
import { RANGES, rangeDates, type RangeKey } from '../lib/dates';
import type { Conn } from '../lib/live';
import { StateBox } from './states';
import { useToast } from './toast';

/** يعرض الأداة فقط إن كانت ضمن الاشتراك والدور؛ وإلا سبباً واضحاً */
export function ToolGate({ id, children }: { id: string; children: ReactNode }) {
  const { business } = useBusiness();
  const t = TOOLS.find((x) => x.id === id);
  if (!t) return null;
  if (!t.roles.includes(business.role) && !(business.role === 'cashier' && t.perm && business.perms?.includes(t.perm))) {
    return (
      <StateBox icon="lock" title="هذه الأداة ليست ضمن صلاحياتك">
        <p>مخصّصة لـ: {t.roles.map((r) => ROLE_LABEL[r]).join('، ')}. إذا احتجتها فاطلب من صاحب العمل تغيير دورك.</p>
        <Link className="btn" to="/">العودة</Link>
      </StateBox>
    );
  }
  if (t.module && !business.modules?.[t.module]) {
    const expired = business.state === 'expired' && business.subscribed?.[t.module];
    if (business.suspended) return <StateBox icon="lock" title="الحساب موقوف مؤقتاً"><p>بياناتك كلها محفوظة. تواصل معنا لإعادة تشغيله.</p><Link className="btn" to="/">العودة</Link></StateBox>;
    return (
      <StateBox icon="lock" title={expired ? (business.trial ? 'انتهت الفترة التجريبية' : 'انتهى اشتراكك') : 'هذه الأداة ليست ضمن اشتراكك'}>
        <p>{expired ? 'بياناتك كلها محفوظة. جدّد اشتراكك لتعود الأداة إلى العمل كما كانت.' : 'أضفها إلى اشتراكك لتتمكن من استخدامها.'}</p>
        <Link className="btn" to="/">العودة</Link>
      </StateBox>
    );
  }
  return <>{children}</>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h2>{title}</h2>{sub && <p className="muted">{sub}</p>}</div>
      {children && <div className="row row-start">{children}</div>}
    </div>
  );
}

export function Kpi({ label, value, tone, children, wide }: { label: string; value: ReactNode; tone?: 'brand' | 'ok' | 'warn' | 'bad'; children?: ReactNode; wide?: boolean }) {
  return (
    <div className={`kpi${tone ? ` is-${tone}` : ''}${wide ? ' is-span' : ''}`}>
      <small>{label}</small>
      <b className="money">{value}</b>
      {children}
    </div>
  );
}

export function ConnDot({ conn }: { conn: Conn }) {
  return <span className={`conn ${conn}`} title={conn === 'on' ? 'التحديث اللحظي يعمل' : conn === 'off' ? 'التحديث اللحظي متوقف، يتحدث كل 30 ثانية' : 'جارٍ الاتصال…'} />;
}

/** أزرار اختيار واحد من عدة (مثل طريقة الدفع) */
export function Seg<K extends string>({ value, options, onChange, label }: { value: K; options: Array<[K, string]>; onChange: (k: K) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? 'is-on' : ''} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

/** شريط الفترات: اليوم، أمس، 7 أيام، الشهر… أو فترة مخصصة */
export function RangeBar({ range, from, to, onChange }: { range: RangeKey; from: string; to: string; onChange: (r: RangeKey, from: string, to: string) => void }) {
  const toast = useToast();
  const [cf, setCf] = useState(from);
  const [ct, setCt] = useState(to);
  return (
    <div className="range-bar">
      <div className="chips">
        {RANGES.map(([k, l]) => (
          <button key={k} type="button" className={`chip${range === k ? ' is-on' : ''}`} aria-pressed={range === k}
            onClick={() => {
              if (k === 'custom') { setCf(from); setCt(to); onChange('custom', from, to); return; }
              const d = rangeDates(k)!; onChange(k, d.from, d.to);
            }}>{l}</button>
        ))}
      </div>
      {range === 'custom' && (
        <div className="range-custom">
          <label className="field field-inline"><span>من</span><input className="input input-sm" type="date" value={cf} onChange={(e) => setCf(e.target.value)} /></label>
          <label className="field field-inline"><span>إلى</span><input className="input input-sm" type="date" value={ct} onChange={(e) => setCt(e.target.value)} /></label>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => {
            if (!cf || !ct || cf > ct) { toast('اختر تاريخ بداية يسبق تاريخ النهاية.', true); return; }
            onChange('custom', cf, ct);
          }}>عرض</button>
        </div>
      )}
    </div>
  );
}
