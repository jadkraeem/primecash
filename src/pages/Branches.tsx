// =========================================================
// «الفروع» (للمالك، مع وحدة «فرع إضافي بنظام موحّد»):
// كل فرع نشاط كامل: أصناف وطلبات وموظفون وصندوق ورابط QR خاص به (pv_0023).
// هنا: ملخّص اليوم لكل الفروع معاً، وفتح فرع جديد، وتسميته، ونسخ الأصناف إليه، والانتقال إليه.
// =========================================================
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Bell, ClipboardCopy, Link2, PackageX, Pencil, Plus } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { CAFE_BUCKET } from '../lib/media';
import { fmtNum, fmtPrice, fmtTime } from '../lib/format';
import { identityOf } from '../business/identity';
import { useBusiness, useSession } from '../session/session';
import { Modal, useDialogs } from '../ui/dialog';
import { Kpi, PageHead } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useToast } from '../ui/toast';

interface Branch { id: string; slug: string; name: string; label: string | null; items: number; categories: number; staff: number }
interface BrList { quota: number; main: { id: string; name: string }; branches: Branch[] }
interface OvCafe { id: string; name: string; label: string | null; main: boolean; sales: number; expenses: number; orders: number; live: number; unpaid: number; shift: { by: string | null; at: string } | null; approvals: number; low_stock: number }
interface Overview { total_sales: number; total_orders: number; total_expenses: number; cafes: OvCafe[] }

const nameOf = (c: { name: string; label: string | null; main?: boolean }) => (c.main ? `${c.name} (الرئيسي)` : `فرع ${c.label || c.name}`);
const menuUrl = (slug: string) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(slug)}`;

function LabelForm({ title, init, note, ok, onClose, save }: { title: string; init: string; note?: string; ok: string; onClose: () => void; save: (label: string) => Promise<string | null> }) {
  const [label, setLabel] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (label.trim().length < 2) { setErr('اكتب اسماً للفرع (حرفان على الأقل).'); return; }
    setBusy(true);
    const er = await save(label.trim());
    setBusy(false);
    if (er) setErr(er);
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>اسم الفرع</span><input className="input" maxLength={40} placeholder="مثال: المزة" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus /></label>
        {note && <p className="muted small">{note}</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : ok}</button>
      </form>
    </Modal>
  );
}

function CopyMenu({ b, sources, catalog, onClose, onDone }: { b: Branch; sources: OvCafe[]; catalog: string; onClose: () => void; onDone: (msg: string, warn: boolean) => void }) {
  const idn = identityOf(useBusiness().business.kind);
  const [from, setFrom] = useState(sources[0]?.id || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('branch_copy_menu', { p_from: from, p_to: b.id });
    if (error) { setBusy(false); setErr(errText(error)); return; }
    const d = data as { categories: number; items: number; images?: Array<{ src: string; dst: string }> };
    // ملفات الصور: نسخة في مجلد الفرع (القاعدة لا تقبل صورة من مجلد نشاط آخر)
    const failed: string[] = [];
    for (const img of d.images || []) {
      const { error: e2 } = await sb.storage.from(CAFE_BUCKET).copy(img.src, img.dst);
      if (e2 && !/exists|duplicate/i.test(e2.message || '')) failed.push(img.dst);
    }
    if (failed.length) await sb.rpc('branch_clear_images', { p_cafe: b.id, p_paths: failed });
    setBusy(false);
    onDone(`نُسخ ${fmtNum(d.categories)} ${idn.section} و${fmtNum(d.items)} ${idn.item}${failed.length ? ` (تعذّر نسخ ${fmtNum(failed.length)} صورة، أضفها من «إدارة ${catalog}»)` : ''}`, failed.length > 0);
  }
  return (
    <Modal title={`نسخ ${catalog} إلى فرع ${b.label || b.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>انسخ من</span><select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>{sources.map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>)}</select></label>
        <p className="muted small">تُنسخ الأقسام والأصناف والأسعار والصور والشكل وأسعار الدولار. بعد النسخ يصبح الفرع مستقلاً: ما تغيّره فيه لا يغيّر الأصل.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><ClipboardCopy size={16} /> {busy ? 'جارٍ النسخ…' : 'نسخ'}</button>
      </form>
    </Modal>
  );
}

export default function Branches() {
  const { business, profile } = useBusiness();
  const { switchTo, reload } = useSession();
  const toast = useToast();
  const dialogs = useDialogs();
  const mainId = business.parent_id || business.id;
  const [list, setList] = useState<BrList | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<null | { k: 'new' } | { k: 'rename' | 'copy'; b: Branch }>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([sb.rpc('branches_list', { p_main: mainId }), sb.rpc('branches_overview', { p_main: mainId })]);
    const e = a.error || b.error;
    if (e) { setError(errText(e)); return; }
    setError(''); setList(a.data as BrList); setOv(b.data as Overview);
  }, [mainId]);
  useEffect(() => { load(); }, [load]);
  // تحديث الملخّص كل دقيقة والصفحة ظاهرة
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden && !modal) load(); }, 60000);
    return () => clearInterval(t);
  }, [load, modal]);

  async function open(c: OvCafe) {
    if (!await dialogs.confirm(`الانتقال إلى ${nameOf(c)}؟ كل الأدوات ستعمل على هذا الفرع حتى تبدّله من القائمة الجانبية.`, { ok: 'انتقال', danger: false })) return;
    switchTo(c.id);
  }
  async function copyLink(slug: string) {
    try { await navigator.clipboard.writeText(menuUrl(slug)); toast('نُسخ رابط صفحة الفرع'); } catch { toast(menuUrl(slug)); }
  }

  if (!list || !ov) return error ? <StateBox title="تعذّر التحميل"><p>{error}</p><button className="btn" type="button" onClick={load}>إعادة المحاولة</button></StateBox> : <Spinner />;
  const used = list.branches.length, left = Math.max(list.quota - used, 0);
  const newBtn = left > 0 && <button className="btn btn-primary" type="button" onClick={() => setModal({ k: 'new' })}><Plus size={16} /> فتح فرع جديد</button>;

  return (
    <div>
      <PageHead title="الفروع" sub={`كل فرع مستقل: ${profile.catalog} والطلبات والموظفون والصندوق ورابط QR، والاشتراك واحد للجميع. للعمل داخل فرع اختره من القائمة في أعلى الشريط الجانبي أو من زر «افتح».`}>{newBtn}</PageHead>

      <div className="kpis">
        <Kpi label="مبيعات اليوم (كل الفروع)" value={fmtPrice(ov.total_sales)} tone="brand" />
        <Kpi label="طلبات اليوم" value={fmtNum(ov.total_orders)} />
        <Kpi label="مصاريف اليوم" value={fmtPrice(ov.total_expenses)} />
        <Kpi label="الفروع في باقتك" value={`${fmtNum(used)} / ${fmtNum(list.quota)}`}><small className="muted">{left ? `يمكنك فتح ${fmtNum(left)} ${left === 1 ? 'فرع' : 'فروع'} بعد` : 'استُخدمت كلها'}</small></Kpi>
      </div>

      <section className="section">
        <h3>اليوم في كل فرع <small className="muted">(يتحدّث كل دقيقة)</small></h3>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>الفرع</th><th>المبيعات</th><th>الطلبات</th><th>غير مدفوع</th><th>الوردية</th><th>تنبيهات</th><th /></tr></thead>
          <tbody>{ov.cafes.map((c) => (
            <tr key={c.id}>
              <td className="cell-title"><b>{nameOf(c)}</b>{c.id === business.id && <> <span className="badge is-gold">أنت هنا</span></>}</td>
              <td className="money" data-l="المبيعات"><b>{fmtPrice(c.sales)}</b>{c.expenses > 0 && <><br /><small className="muted">مصاريف {fmtPrice(c.expenses)}</small></>}</td>
              <td className="num" data-l="الطلبات">{fmtNum(c.orders)}{c.live > 0 && <><br /><small className="muted">{fmtNum(c.live)} قيد التنفيذ</small></>}</td>
              <td className="money" data-l="غير مدفوع">{c.unpaid ? fmtPrice(c.unpaid) : '—'}</td>
              <td data-l="الوردية">{c.shift ? <><span className="badge is-ok">مفتوحة</span><br /><small className="muted">{c.shift.by || ''} · {fmtTime(c.shift.at)}</small></> : <span className="badge">مغلقة</span>}</td>
              <td data-l="تنبيهات"><span className="row row-start">
                {c.approvals > 0 && <span className="badge is-warn"><Bell size={12} /> {fmtNum(c.approvals)} موافقة</span>}
                {c.low_stock > 0 && <span className="badge is-bad"><PackageX size={12} /> {fmtNum(c.low_stock)} مادة ناقصة</span>}
                {!c.approvals && !c.low_stock && '—'}</span></td>
              <td className="actions">{c.id !== business.id && <button className="btn btn-sm" type="button" onClick={() => open(c)}><ArrowLeftRight size={14} /> افتح</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      <section className="section">
        <h3>إدارة الفروع</h3>
        {!list.branches.length ? (
          <StateBox title="لا توجد فروع بعد"><p>افتح أول فرع، ثم انسخ إليه {profile.catalog} من النشاط الرئيسي بضغطة واحدة.</p>{newBtn}</StateBox>
        ) : (
          <div className="card-grid">{list.branches.map((b) => (
            <article key={b.id} className="card staff-card">
              <header><b>فرع {b.label || b.name}</b></header>
              <p className="muted small">{b.items ? `${fmtNum(b.categories)} ${identityOf(business.kind).section} · ${fmtNum(b.items)} ${identityOf(business.kind).item}` : `${profile.catalog} فارغ`} · {b.staff ? `${fmtNum(b.staff)} موظف` : 'لا موظفين بعد'}</p>
              <div className="row row-start">
                {!b.items && !b.categories && <button className="btn btn-sm btn-primary" type="button" onClick={() => setModal({ k: 'copy', b })}><ClipboardCopy size={14} /> نسخ {profile.catalog} إليه</button>}
                <button className="btn btn-sm" type="button" onClick={() => copyLink(b.slug)}><Link2 size={14} /> رابط صفحة الزبائن</button>
                <button className="btn btn-sm" type="button" onClick={() => setModal({ k: 'rename', b })}><Pencil size={14} /> تغيير الاسم</button>
              </div>
            </article>
          ))}</div>
        )}
        {!left && <p className="muted small">لإضافة فرع آخر تواصل معنا لزيادة عدد الفروع في باقتك.</p>}
      </section>

      {modal?.k === 'new' && <LabelForm title="فتح فرع جديد" init="" ok="فتح الفرع" onClose={() => setModal(null)}
        note={`سيظهر للزبائن باسم «${list.main.name} — اسم الفرع». يأخذ الفرع الشعار واللون وإعدادات الفاتورة، ويبدأ فارغاً.`}
        save={async (label) => {
          const { error: e } = await sb.rpc('branch_create', { p_main: mainId, p_label: label });
          if (e) return errText(e);
          setModal(null); toast(`فُتح فرع ${label}`); await load(); reload();
          return null;
        }} />}
      {modal?.k === 'rename' && <LabelForm title="تغيير اسم الفرع" init={modal.b.label || ''} ok="حفظ" onClose={() => setModal(null)}
        save={async (label) => {
          const { error: e } = await sb.rpc('branch_rename', { p_branch: modal.b.id, p_label: label });
          if (e) return errText(e);
          setModal(null); toast('حُفظ الاسم'); await load(); reload();
          return null;
        }} />}
      {modal?.k === 'copy' && <CopyMenu b={modal.b} sources={ov.cafes.filter((c) => c.id !== modal.b.id)} catalog={profile.catalog} onClose={() => setModal(null)}
        onDone={(msg, warn) => { setModal(null); toast(msg, warn); load(); }} />}
    </div>
  );
}
