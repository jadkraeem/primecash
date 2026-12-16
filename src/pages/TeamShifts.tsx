// =========================================================
// «الورديات» داخل الفريق: ورديات مسمّاة (صباحية، مسائية…) ولوحة أسبوعية لكل موظف.
// تغيير الوردية لأي يوم بضغطة، ونسخ جدول موظف إلى آخر، ثم حفظ الكل دفعة واحدة (team_schedule_bulk).
// =========================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, Copy, Plus, Save, Trash2 } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { fmtNum } from '../lib/format';
import { DAYS, fmtHM, WEEK, type Schedule } from '../lib/team';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';
import { Spinner } from '../ui/states';
import { useToast } from '../ui/toast';

export interface ShiftPerson { user_id: string; name: string; role: string; schedule: Schedule; can_edit: boolean; suspended: boolean }
interface Def { name: string; s: string; e: string }

const OFF = '';
const keyOf = (s: string, e: string) => `${s}-${e}`;

function DefsModal({ defs, onClose, onSaved }: { defs: Def[]; onClose: () => void; onSaved: (d: Def[]) => void }) {
  const { business } = useBusiness();
  const [rows, setRows] = useState<Def[]>(defs.length ? defs : [{ name: 'صباحية', s: '08:00', e: '16:00' }, { name: 'مسائية', s: '16:00', e: '00:00' }]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: keyof Def, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  async function save() {
    if (rows.some((r) => !r.name.trim() || !r.s || !r.e || r.s === r.e)) { setErr('لكل وردية اسم وبداية ونهاية مختلفتان.'); return; }
    setBusy(true);
    const { data, error } = await sb.rpc('team_shift_defs_save', { p_cafe: business.id, p_defs: rows.map((r) => ({ ...r, name: r.name.trim() })) });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved(data as Def[]);
  }
  return (
    <Modal title="الورديات" onClose={onClose}>
      <div className="form">
        <p className="muted small">سمِّ ورديات عملك مرة واحدة، ثم وزّعها على الموظفين في اللوحة. نهاية قبل البداية تعني بعد منتصف الليل.</p>
        {rows.map((r, i) => (
          <div key={i} className="shift-def">
            <input className="input" value={r.name} maxLength={30} onChange={(e) => set(i, 'name', e.target.value)} aria-label="اسم الوردية" placeholder="اسم الوردية" />
            <input className="input num" type="time" value={r.s} onChange={(e) => set(i, 's', e.target.value)} aria-label="البداية" />
            <input className="input num" type="time" value={r.e} onChange={(e) => set(i, 'e', e.target.value)} aria-label="النهاية" />
            <button className="icon-btn is-danger" type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={`حذف ${r.name}`}><Trash2 size={16} /></button>
          </div>
        ))}
        {rows.length < 12 && <button className="btn btn-ghost" type="button" onClick={() => setRows((x) => [...x, { name: '', s: '09:00', e: '17:00' }])}><Plus size={16} /> وردية</button>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={save}>{busy ? 'جارٍ الحفظ…' : 'حفظ الورديات'}</button>
      </div>
    </Modal>
  );
}

export function TeamShifts({ people, onSaved }: { people: ShiftPerson[]; onSaved: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const [defs, setDefs] = useState<Def[] | null>(null);
  const [draft, setDraft] = useState<Record<string, Schedule>>({});
  const [busy, setBusy] = useState(false);
  const [editDefs, setEditDefs] = useState(false);
  const staff = useMemo(() => people.filter((p) => p.role !== 'owner' && p.can_edit && !p.suspended), [people]);

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('team_shift_defs', { p_cafe: business.id });
    if (error) { toast(errText(error), true); setDefs([]); return; }
    setDefs(data as Def[]);
  }, [business.id, toast]);
  useEffect(() => { load(); }, [load]);

  const sched = (p: ShiftPerson) => draft[p.user_id] ?? p.schedule ?? {};
  const cell = (p: ShiftPerson, d: number) => { const v = sched(p)[d]?.[0]; return v ? keyOf(v[0], v[1]) : OFF; };
  const setCell = (p: ShiftPerson, d: number, v: string) => {
    const s = { ...sched(p) };
    if (v === OFF) delete s[d]; else { const [a, b] = v.split('-'); s[d] = [[a, b]]; }
    setDraft((x) => ({ ...x, [p.user_id]: s }));
  };
  const copyFrom = (p: ShiftPerson, from: string) => {
    const src = staff.find((x) => x.user_id === from);
    if (src) setDraft((x) => ({ ...x, [p.user_id]: JSON.parse(JSON.stringify(sched(src))) as Schedule }));
  };
  const dirty = Object.keys(draft).filter((id) => JSON.stringify(draft[id]) !== JSON.stringify(staff.find((p) => p.user_id === id)?.schedule ?? {}));

  async function save() {
    setBusy(true);
    const { error } = await sb.rpc('team_schedule_bulk', { p_cafe: business.id, p_items: dirty.map((id) => ({ user_id: id, schedule: draft[id] })) });
    setBusy(false);
    if (error) { toast(errText(error), true); return; }
    toast(`حُفظت جداول ${fmtNum(dirty.length)} ${dirty.length === 1 ? 'موظف' : 'موظفين'}`);
    setDraft({}); onSaved();
  }

  if (!defs) return <Spinner />;
  const label = (k: string) => { const [s, e] = k.split('-'); const d = defs.find((x) => keyOf(x.s, x.e) === k); return d ? `${d.name} (${fmtHM(s)} – ${fmtHM(e)})` : `${fmtHM(s)} – ${fmtHM(e)}`; };
  const coverage = WEEK.map((d) => ({ d, n: staff.filter((p) => cell(p, d) !== OFF).length }));

  return (
    <div className="shifts">
      <div className="row row-start shifts-head">
        <button className="btn" type="button" onClick={() => setEditDefs(true)}><CalendarRange size={16} /> {defs.length ? `الورديات (${fmtNum(defs.length)})` : 'أضف ورديات عملك'}</button>
        <span className="spacer" />
        {dirty.length > 0 && <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setDraft({})}>تراجع</button>}
        <button className="btn btn-primary" type="button" disabled={busy || !dirty.length} onClick={save}><Save size={16} /> {busy ? 'جارٍ الحفظ…' : dirty.length ? `حفظ التغييرات (${fmtNum(dirty.length)})` : 'لا تغييرات'}</button>
      </div>
      <div className="shift-cover" aria-label="عدد العاملين في كل يوم">
        {coverage.map(({ d, n }) => <span key={d} className={`badge${n ? '' : ' is-warn'}`}>{DAYS[d]}: {fmtNum(n)}</span>)}
      </div>
      {!staff.length ? <p className="empty">لا يوجد موظفون يمكنك تعديل جداولهم بعد.</p> : (
        <div className="shift-people">
          {staff.map((p) => (
            <article key={p.user_id} className={`card shift-card${dirty.includes(p.user_id) ? ' is-dirty' : ''}`}>
              <header>
                <b>{p.name}</b>
                {staff.length > 1 && (
                  <label className="shift-copy"><Copy size={14} aria-hidden /><span className="sr-only">نسخ جدول موظف آخر</span>
                    <select className="input input-sm" value="" onChange={(e) => copyFrom(p, e.target.value)} aria-label={`نسخ جدول موظف آخر إلى ${p.name}`}>
                      <option value="">نسخ جدول…</option>
                      {staff.filter((x) => x.user_id !== p.user_id).map((x) => <option key={x.user_id} value={x.user_id}>{x.name}</option>)}
                    </select></label>
                )}
              </header>
              <div className="shift-days">
                {WEEK.map((d) => {
                  const v = cell(p, d);
                  const custom = v !== OFF && !defs.some((x) => keyOf(x.s, x.e) === v);
                  return (
                    <label key={d} className={`shift-day${v !== OFF ? ' is-on' : ''}`}>
                      <span>{DAYS[d]}</span>
                      <select className="input input-sm" value={v} onChange={(e) => setCell(p, d, e.target.value)}>
                        <option value={OFF}>عطلة</option>
                        {defs.map((x) => <option key={keyOf(x.s, x.e)} value={keyOf(x.s, x.e)}>{label(keyOf(x.s, x.e))}</option>)}
                        {custom && <option value={v}>{label(v)}</option>}
                      </select>
                    </label>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="muted small">الجدول أسبوعي ويتكرر. لتغيير يوم واحد فقط، عدّله ثم أعده بعد انقضائه. لأوقات خاصة بموظف، استعمل «تعديل» في بطاقته.</p>
      {editDefs && <DefsModal defs={defs} onClose={() => setEditDefs(false)} onSaved={(d) => { setDefs(d); setEditDefs(false); toast('حُفظت الورديات'); }} />}
    </div>
  );
}
