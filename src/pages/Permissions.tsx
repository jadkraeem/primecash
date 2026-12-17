// =========================================================
// «الصلاحيات» (للمالك): يفتح للكاشير عمليات كانت للمالك والمدير فقط.
// الحفظ في القاعدة (perms_save في pv_0092)، والقفل الحقيقي في كل عملية (private.perm_ok).
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { PERMS, type Perm } from '../lib/perms';
import { useBusiness } from '../session/session';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

export default function Permissions() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const [saved, setSaved] = useState<Perm[] | null>(null);
  const [on, setOn] = useState<Set<Perm>>(new Set());
  const [cashiers, setCashiers] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error: e } = await sb.rpc('perms_get', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    const d = data as { perms: Perm[]; cashiers: number };
    setError(''); setSaved(d.perms); setOn(new Set(d.perms)); setCashiers(d.cashiers);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  // ما يناسب اشتراك هذا النشاط ونوعه فقط
  const groups = useMemo(() => PERMS.map((g) => ({ ...g, items: g.items.filter((i) => (!i.module || business.modules?.[i.module]) && (!i.dineIn || profile.dineIn)) })).filter((g) => g.items.length), [business.modules, profile.dineIn]);
  const dirty = !!saved && (saved.length !== on.size || saved.some((k) => !on.has(k)));

  const toggle = (k: Perm) => setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  async function save() {
    setBusy(true);
    const { error: e } = await sb.rpc('perms_save', { p_cafe: business.id, p_perms: [...on] });
    setBusy(false);
    if (e) { toast(errText(e), true); return; }
    toast('حُفظت الصلاحيات. تظهر عند الكاشير عند فتح التطبيق من جديد.');
    load();
  }

  if (!saved) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  return (
    <div>
      <PageHead title="الصلاحيات" sub="اختر ما يستطيع الكاشير فعله إضافة إلى البيع اليومي. المدير يملك كل هذه الصلاحيات دائماً.">
        <button className="btn btn-primary" type="button" disabled={!dirty || busy} onClick={save}><Save size={16} aria-hidden /> {busy ? 'لحظة…' : 'حفظ'}</button>
      </PageHead>
      {!cashiers && <p className="banner">لا يوجد كاشير في فريقك بعد. ما تختاره هنا يُطبَّق على كل كاشير تضيفه لاحقاً.</p>}
      <div className="perm-groups">
        {groups.map((g) => (
          <section key={g.group} className="card perm-group">
            <h3>{g.group}</h3>
            <ul>
              {g.items.map((i) => (
                <li key={i.key}>
                  <label className="switch-row">
                    <input type="checkbox" checked={on.has(i.key)} onChange={() => toggle(i.key)} />
                    <span><b>{i.label}</b><small className="muted">{i.hint}</small></span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="card perm-note">
        <p><ShieldCheck size={16} aria-hidden /> الصلاحيات تُفحص في الخادم مع كل عملية، فلا يمكن تجاوزها من الجهاز.</p>
        <p className="muted"><Lock size={16} aria-hidden /> تبقى لك وحدك: الفريق والدوام، والفروع، وسعر الدولار، والنسخة الاحتياطية، وهذه الصفحة.</p>
      </section>
    </div>
  );
}
