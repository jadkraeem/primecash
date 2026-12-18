// =========================================================
// «الصلاحيات» (للمالك): لكل الكاشيرية معاً (perms_save، pv_0092)، أو لحساب بعينه من الفريق (perms_member_set، pv_0099):
//   • الأقسام المفتوحة له حسب دوره: يستطيع المالك إطفاء أي منها (team_access.tools → الوحدات المسموحة في الخادم).
//   • صلاحيات إضافية فوق دوره: للكاشير كلها، وللمدير سعر الدولار، والمطبخ لا يأخذ إضافات.
// القفل الحقيقي في الخادم (private.perm_ok و team_module_ok).
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { PERMS, type Perm } from '../lib/perms';
import { TOOLS, toolsFor } from '../lib/tools';
import { useBusiness } from '../session/session';
import { ROLE_LABEL, type Role } from '../session/types';
import { PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';
import { useDialogs } from '../ui/dialog';

interface Member { id: string; role: Exclude<Role, 'owner'>; name: string; perms: Perm[]; tools: string[] | null }
interface Data { perms: Perm[]; cashiers: number; members: Member[] }

const ALWAYS = ['help', 'settings'];
const sameSet = <T,>(a: Set<T>, b: Set<T>) => a.size === b.size && [...a].every((k) => b.has(k));

export default function Permissions() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const dialogs = useDialogs();
  const [data, setData] = useState<Data | null>(null);
  const [who, setWho] = useState(''); // '' = كل الكاشيرية
  const [on, setOn] = useState<Set<Perm>>(new Set());
  const [toolsOn, setToolsOn] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const member = who ? data?.members.find((m) => m.id === who) : undefined;

  // أقسام الدور التلقائية (دون المساعدة والإعدادات، فهي مفتوحة دائماً)
  const defaultsOf = useCallback((role: Role) => toolsFor({ ...business, role, tools: null, perms: [], external: null }, profile).filter((t) => !ALWAYS.includes(t.id)), [business, profile]);
  const defaults = useMemo(() => (member ? defaultsOf(member.role) : []), [member, defaultsOf]);

  const initFor = useCallback((d: Data, m?: Member) => {
    setOn(new Set(m ? m.perms : d.perms));
    const all = m ? defaultsOf(m.role).map((t) => t.id) : [];
    setToolsOn(new Set(m && m.tools ? all.filter((id) => m.tools!.includes(id)) : all));
  }, [defaultsOf]);

  const load = useCallback(async (keep?: string) => {
    const { data: d, error: e } = await sb.rpc('perms_get', { p_cafe: business.id });
    if (e) { setError(errText(e)); return; }
    const v = d as Data;
    const m = keep ? v.members?.find((x) => x.id === keep) : undefined;
    setError(''); setData(v); setWho(m ? m.id : ''); initFor(v, m);
  }, [business.id, initFor]);
  useEffect(() => { load(); }, [load]);

  // الصلاحيات الإضافية المناسبة للاشتراك ونوع النشاط ولدور الحساب المختار
  const groups = useMemo(() => PERMS.map((g) => ({ ...g, items: g.items.filter((i) => (!i.module || business.modules?.[i.module]) && (!i.dineIn || profile.dineIn)
    && (!member || member.role === 'cashier' || (member.role === 'manager' && i.key === 'fx'))) })).filter((g) => g.items.length && member?.role !== 'kitchen'),
  [business.modules, profile.dineIn, member]);

  const inherited = useMemo(() => new Set<Perm>(member?.role === 'cashier' ? data?.perms ?? [] : []), [member, data]);
  const savedTools = useMemo(() => {
    if (!member) return new Set<string>();
    const all = defaults.map((t) => t.id);
    return new Set(member.tools ? all.filter((id) => member.tools!.includes(id)) : all);
  }, [member, defaults]);
  const dirty = !!data && (!sameSet(new Set(member ? member.perms : data.perms), on) || (!!member && !sameSet(savedTools, toolsOn)));

  async function pick(id: string) {
    if (!data || id === who) return;
    if (dirty && !await dialogs.confirm('لديك تغييرات غير محفوظة. هل تريد تركها؟', { ok: 'تركها' })) return;
    const m = data.members.find((x) => x.id === id);
    setWho(m ? m.id : ''); initFor(data, m);
  }
  const toggle = (k: Perm) => setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const toggleTool = (id: string) => setToolsOn((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function save() {
    setBusy(true);
    const list = [...on].filter((k) => !inherited.has(k));
    let res;
    if (member) {
      // كل أقسام الدور مفعّلة ← null (دون قيود). وإلا: المختارة + الأدوات التي تفتحها صلاحياته الإضافية (لتُسمح وحداتها في الخادم)
      const full = defaults.every((t) => toolsOn.has(t.id));
      const extra = new Set<string>([...on, ...inherited]);
      const tools = full ? null : [...new Set([...toolsOn, ...TOOLS.filter((t) => t.perm && extra.has(t.perm as Perm)).map((t) => t.id)])];
      res = await sb.rpc('perms_member_set', { p_cafe: business.id, p_user: member.id, p_perms: list, p_tools: tools });
    } else {
      res = await sb.rpc('perms_save', { p_cafe: business.id, p_perms: list });
    }
    setBusy(false);
    if (res.error) { toast(errText(res.error), true); return; }
    toast(member ? `حُفظت صلاحيات «${member.name}». تظهر عنده عند فتح التطبيق من جديد.` : 'حُفظت الصلاحيات. تظهر عند الكاشير عند فتح التطبيق من جديد.');
    load(who);
  }

  if (!data) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={() => load()}>إعادة المحاولة</button></StateBox> : <Spinner />;
  return (
    <div>
      <PageHead title="الصلاحيات" sub="اختر ما يستطيعه كل حساب في فريقك: أطفئ ما لا تريده من أقسام دوره، وافتح له صلاحيات إضافية.">
        <button className="btn btn-primary" type="button" disabled={!dirty || busy} onClick={save}><Save size={16} aria-hidden /> {busy ? 'لحظة…' : 'حفظ'}</button>
      </PageHead>
      {!data.members.length && <p className="banner">لا يوجد حساب في فريقك بعد. ما تختاره لـ«كل الكاشيرية» يُطبَّق على كل كاشير تضيفه لاحقاً.</p>}
      {data.members.length > 0 && (
        <section className="card perm-who">
          <label className="field">
            <span>لمن هذه الصلاحيات؟</span>
            <select className="input" value={who} onChange={(e) => pick(e.target.value)}>
              <option value="">كل الكاشيرية</option>
              {data.members.map((m) => <option key={m.id} value={m.id}>{m.name} · {ROLE_LABEL[m.role]}</option>)}
            </select>
          </label>
          <small className="muted">{!member ? 'الصلاحيات الإضافية هنا تصل إلى كل كاشير في فريقك.'
            : member.role === 'kitchen' ? `«${member.name}» حساب مطبخ: تستطيع إطفاء أقسامه فقط، ولا يأخذ صلاحيات إضافية.`
              : member.role === 'manager' ? `«${member.name}» مدير: يملك كل الصلاحيات عدا سعر الدولار. أطفئ ما لا تريده من أقسامه.`
                : `أقسام «${member.name}» وصلاحياته الإضافية، فوق ما هو مفتوح لكل الكاشيرية.`}</small>
        </section>
      )}
      <div className="perm-groups">
        {member && (
          <section className="card perm-group">
            <h3>الأقسام المفتوحة له</h3>
            <small className="muted">مفتوحة تلقائياً لدوره. أطفئ ما لا تريده أن يراه.</small>
            <ul>
              {defaults.map((t) => (
                <li key={t.id}>
                  <label className="switch-row">
                    <input type="checkbox" checked={toolsOn.has(t.id)} onChange={() => toggleTool(t.id)} />
                    <span><b>{t.label(profile)}</b></span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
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
        <p className="muted"><Lock size={16} aria-hidden /> تبقى لك وحدك: الفروع، والنسخة الاحتياطية، والاشتراك، وهذه الصفحة. والمساعدة والإعدادات الشخصية مفتوحة للجميع.</p>
      </section>
    </div>
  );
}
