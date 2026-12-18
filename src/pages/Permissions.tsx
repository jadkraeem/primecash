// =========================================================
// «الصلاحيات» (للمالك): يفتح للكاشير عمليات كانت للمالك والمدير فقط،
// لكل الكاشيرية معاً (perms_save، pv_0092) أو لكاشير بعينه فوق ذلك (perms_member_save، pv_0098).
// القفل الحقيقي في كل عملية (private.perm_ok).
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { PERMS, type Perm } from '../lib/perms';
import { useBusiness } from '../session/session';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { useDialogs } from '../ui/dialog';

interface Member { id: string; name: string; perms: Perm[] }
interface Data { perms: Perm[]; cashiers: number; members: Member[] }

const same = (a: Perm[], b: Set<Perm>) => a.length === b.size && a.every((k) => b.has(k));

export default function Permissions() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<Data | null>(null);
  const [who, setWho] = useState(''); // '' = كل الكاشيرية
  const [on, setOn] = useState<Set<Perm>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (keep?: string) => {
    const { data: d, error: e } = await sb.rpc('perms_get', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    const v = d as Data;
    const m = keep ? v.members?.find((x) => x.id === keep) : undefined;
    setError(''); setData(v); setWho(m ? m.id : '');
    setOn(new Set(m ? m.perms : v.perms));
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  // ما يناسب اشتراك هذا النشاط ونوعه فقط
  const groups = useMemo(() => PERMS.map((g) => ({ ...g, items: g.items.filter((i) => (!i.module || business.modules?.[i.module]) && (!i.dineIn || profile.dineIn)) })).filter((g) => g.items.length), [business.modules, profile.dineIn]);

  const member = who ? data?.members.find((m) => m.id === who) : undefined;
  const inherited = useMemo(() => new Set<Perm>(who ? data?.perms ?? [] : []), [who, data]);
  const savedList = member ? member.perms : data?.perms ?? [];
  const dirty = !!data && !same(savedList, on);

  async function pick(id: string) {
    if (!data || id === who) return;
    if (dirty && !await dialogs.confirm('لديك تغييرات غير محفوظة. هل تريد تركها؟', { ok: 'تركها' })) return;
    const m = data.members.find((x) => x.id === id);
    setWho(m ? m.id : '');
    setOn(new Set(m ? m.perms : data.perms));
  }
  const toggle = (k: Perm) => setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function save() {
    setBusy(true);
    const list = [...on].filter((k) => !inherited.has(k));
    const { error: e } = who
      ? await sb.rpc('perms_member_save', { p_cafe: business.id, p_user: who, p_perms: list })
      : await sb.rpc('perms_save', { p_cafe: business.id, p_perms: list });
    setBusy(false);
    if (e) { toast(errText(e), true); return; }
    toast(member ? `حُفظت صلاحيات «${member.name}». تظهر عنده عند فتح التطبيق من جديد.` : 'حُفظت الصلاحيات. تظهر عند الكاشير عند فتح التطبيق من جديد.');
    load(who);
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={() => load()}>إعادة المحاولة</button></StateBox> : <Spinner />;
  return (
    <div>
      <PageHead title="الصلاحيات" sub="اختر ما يستطيع الكاشير فعله إضافة إلى البيع اليومي، لكل الكاشيرية معاً أو لكاشير بعينه. المدير يملك هذه الصلاحيات دائماً عدا سعر الدولار.">
        <button className="btn btn-primary" type="button" disabled={!dirty || busy} onClick={save}><Save size={16} aria-hidden /> {busy ? 'لحظة…' : 'حفظ'}</button>
      </PageHead>
      {!data.cashiers && <p className="banner">لا يوجد كاشير في فريقك بعد. ما تختاره هنا يُطبَّق على كل كاشير تضيفه لاحقاً.</p>}
      {data.members.length > 0 && (
        <section className="card perm-who">
          <label className="field">
            <span>لمن هذه الصلاحيات؟</span>
            <select className="input" value={who} onChange={(e) => pick(e.target.value)}>
              <option value="">كل الكاشيرية</option>
              {data.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.perms.length ? ` (${m.perms.length})` : ''}</option>)}
            </select>
          </label>
          <small className="muted">{member ? `صلاحيات إضافية لـ«${member.name}» وحده، فوق ما هو مفتوح لكل الكاشيرية.` : 'ما تفتحه هنا يصل إلى كل كاشير في فريقك.'}</small>
        </section>
      )}
      <div className="perm-groups">
        {groups.map((g) => (
          <section key={g.group} className="card perm-group">
            <h3>{g.group}</h3>
            <ul>
              {g.items.map((i) => {
                const inh = inherited.has(i.key);
                return (
                  <li key={i.key} className={inh ? 'is-inherited' : undefined}>
                    <label className="switch-row">
                      <input type="checkbox" checked={inh || on.has(i.key)} disabled={inh} onChange={() => toggle(i.key)} />
                      <span><b>{i.label}</b><small className="muted">{inh ? 'مفتوحة لكل الكاشيرية.' : i.hint}</small></span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <section className="card perm-note">
        <p><ShieldCheck size={16} aria-hidden /> الصلاحيات تُفحص في الخادم مع كل عملية، فلا يمكن تجاوزها من الجهاز.</p>
        <p className="muted"><Lock size={16} aria-hidden /> تبقى لك وحدك: الفريق والدوام، والفروع، والنسخة الاحتياطية، والاشتراك، وهذه الصفحة.</p>
      </section>
    </div>
  );
}
