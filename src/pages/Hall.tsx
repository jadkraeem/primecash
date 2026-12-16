// =========================================================
// «شاشة العامل» (كرسون، كابتن الصالة، أراكيل، مجلى، عامل): نداءات الطاولات التي حددتها الإدارة له فقط،
// مع صوت وزر «تم» كبير. ومن لا نداءات له يرى الدوام والإشعارات فقط. العامل ليس عضواً في الفريق، فلا يصل إلى الطلبات ولا الحسابات (القفل في القاعدة).
// =========================================================
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { BellRing, Check, Coffee, Flame, Hand, LogOut, Moon, ReceiptText, Sun, type LucideIcon } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { savedSlug } from '../lib/pin';
import { mediaUrl } from '../lib/media';
import { fmtNum } from '../lib/format';
import { CALL, CALL_LATE, minutesSince, useCalls, useNow, type Call } from '../lib/orders';
import type { Conn } from '../lib/live';
import { useSession } from '../session/session';
import { Credit } from '../ui/brand';
import { Modal } from '../ui/dialog';
import { PushPanel } from '../ui/PushCard';
import { ClaimAccount, PushAlways } from '../ui/StaffApp';
import { applyBrand } from '../lib/brandTheme';
import { ConnDot } from '../ui/kit';
import { Spinner, StateBox } from '../ui/states';
import { useTheme } from '../ui/theme';
import { useToast } from '../ui/toast';
import { SoundBtn, Timer } from './orders/Orders';
import { DutyBar, OffDuty } from '../ui/Duty';
import { TEAM_ROLE, type Duty, type TeamRole } from '../lib/team';
import type { External } from '../lib/external';
import { ExternalHome } from '../ui/ExternalHome';

interface Me { id: string; slug: string; name: string; logo_url: string | null; brand_color: string; member_name: string; kind: TeamRole; calls?: string[]; duty?: Duty | null; external?: External | null }
const JOB = (k: string) => TEAM_ROLE[k as TeamRole] ?? 'عامل';
const ICON: Record<Call['kind'], LucideIcon> = { waiter: Hand, charcoal: Flame, bill: ReceiptText };

export default function Hall() {
  const { status, signOut } = useSession();
  const nav = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const toPin = useCallback(() => {
    // من دخل برمز المشروع القديم يعود إليه، وغيره إلى دخول الفريق
    const s = savedSlug();
    nav(s ? `/pin?c=${encodeURIComponent(s)}` : '/', { replace: true });
  }, [nav]);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setErr('');
    const { data, error } = await sb.rpc('hall_me');
    if (error) { if (!quiet) setErr(errText(error)); return; }
    if (data) { setMe(data as Me); return; }
    nav('/', { replace: true });   // حساب آخر (مالك أو كاشير): إلى برنامجه
  }, [nav]);
  useEffect(() => {
    if (status === 'signed-out') toPin();
    else if (status !== 'loading' && !me) load();
  }, [status, me, load, toPin]);

  // الدوام يتغير مع الوقت: تحديث هادئ كل دقيقة
  const hasMe = !!me;
  useEffect(() => {
    if (!hasMe) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 60000);
    return () => clearInterval(t);
  }, [hasMe, load]);

  if (err) return <div className="boot"><StateBox title="تعذّر فتح شاشة الصالة"><p>{err}</p><button className="btn" type="button" onClick={() => load()}>إعادة المحاولة</button></StateBox></div>;
  if (!me || status === 'signed-out') return <div className="boot"><Spinner /></div>;
  if (me.duty && !me.duty.on) {
    return (
      <div className="hall">
        <main className="page">
          <PushAlways kinds={['call', 'team']} />
          <OffDuty cafe={me.id} name={me.member_name} duty={me.duty} onChange={() => load(true)} onOut={signOut} />
        </main>
      </div>
    );
  }
  // المجلى والعامل: الدوام والإشعارات فقط (حتى في المشاريع الخاصة)
  if (me.kind === 'dish' || me.kind === 'worker') return <WorkerHome me={me} onOut={signOut} onChange={() => load(true)} />;
  if (me.external) {
    // مشروع خاص (مثل ديلي دوز): النداءات في تطبيقه، وهنا الدوام وزر الفتح
    return (
      <div className="hall">
        <main className="page">
          <PushAlways kinds={['team']} />
          {me.duty && <DutyBar cafe={me.id} duty={me.duty} onChange={() => load(true)} />}
          <ExternalHome name={me.name} logo={me.logo_url} color={me.brand_color} ext={me.external} />
          <div className="row ext-out"><button className="btn btn-ghost" type="button" onClick={signOut}>خروج</button></div>
        </main>
      </div>
    );
  }
  if (me.calls && !me.calls.length) return <WorkerHome me={me} onOut={signOut} onChange={() => load(true)} />;
  return <HallBoard me={me} onOut={signOut} onLost={() => load(true)} />;
}

/** عامل بلا نداءات (مجلى، عامل…): الدوام والإشعارات */
function WorkerHome({ me, onOut, onChange }: { me: Me; onOut: () => void; onChange: () => void }) {
  const { theme, toggle } = useTheme();
  const [push, setPush] = useState(false);
  useEffect(() => { applyBrand(me.brand_color); return () => applyBrand(null); }, [me.brand_color]);
  return (
    <div className="hall">
      <header className="top">
        <span className="biz-mark" style={{ '--biz': me.brand_color } as CSSProperties}>{me.logo_url ? <img src={mediaUrl(me.logo_url)} alt="" /> : [...me.name.trim()][0]}</span>
        <h1 className="top-title">{me.name}</h1>
        <span className="spacer" />
        <button className="icon-btn" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="icon-btn" type="button" onClick={onOut} aria-label="خروج"><LogOut size={18} /></button>
      </header>
      <main className="page">
        <PushAlways kinds={['team']} />
        {me.duty && <DutyBar cafe={me.id} duty={me.duty} onChange={onChange} />}
        <ClaimAccount />
        <section className="card worker-home">
          <span className="state-ico"><BellRing size={26} aria-hidden /></span>
          <h2>{me.member_name}</h2>
          <p className="muted">{JOB(me.kind)} في {me.name}. ابدأ دوامك وأنهِه من الشريط أعلاه، وتصلك تنبيهات الإدارة وتذكير الدوام على جوالك.</p>
          <button className="btn" type="button" onClick={() => setPush(true)}><BellRing size={16} /> إشعارات الجوال</button>
        </section>
      </main>
      <Credit />
      {push && <Modal title="إشعارات الجوال" onClose={() => setPush(false)}><div className="form"><PushPanel locked options={[['team', 'الدوام والإدارة', 'تذكير الدوام وتنبيهات الإدارة']]} /></div></Modal>}
    </div>
  );
}

/** الشاشة تبقى مضاءة ما دامت مفتوحة (إن سمح الجهاز) */
function useKeepAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, alive = true;
    const get = async () => {
      if (document.hidden || (lock && !lock.released)) return;
      try { const l = await navigator.wakeLock?.request('screen'); if (alive) lock = l; else l?.release(); } catch { /* غير مدعوم */ }
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { alive = false; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => undefined); };
  }, []);
}

const place = (c: Call) => `طاولة ${c.table_label || fmtNum(c.table)}`;

function HallBoard({ me, onOut, onLost }: { me: Me; onOut: () => void; onLost: () => void }) {
  const toast = useToast();
  const { theme, toggle } = useTheme();
  const [conn, setConn] = useState<Conn>('');
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [push, setPush] = useState(false);
  useKeepAwake();
  // ثيمة المشروع الذي أعطى الرمز
  useEffect(() => { applyBrand(me.brand_color); return () => applyBrand(null); }, [me.brand_color]);
  useNow(15000);   // لون التأخير
  const lost = useRef(onLost); lost.current = onLost;
  const { calls, setCalls, reloadCalls, callsReady } = useCalls(me.id, true, (d, ids) => {
    setFresh((s) => new Set([...s, ...ids]));
    setTimeout(() => setFresh((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; }), 6000);
    const c = d.calls.find((x) => x.id === ids[0])!;
    toast(ids.length > 1 ? `${fmtNum(ids.length)} نداءات جديدة` : `${place(c)}: ${CALL[c.kind].label}`);
    navigator.vibrate?.([200, 100, 200]);
  }, (e) => {
    // انتهى الدوام أو أُوقف الموظف: نعيد قراءة حالته (شاشة القفل، أو الخروج إن أُزيل)
    if (/صلاحية/.test((e as { message?: string })?.message || '')) lost.current();
  });

  useEffect(() => {
    const ch = sb.channel(`orders:${me.id}`).on('broadcast', { event: 'call' }, () => reloadCalls()).subscribe((s) => {
      setConn(s === 'SUBSCRIBED' ? 'on' : s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? 'off' : '');
      if (s === 'SUBSCRIBED') reloadCalls();
    });
    const vis = () => { if (!document.hidden) reloadCalls(); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); sb.removeChannel(ch); };
  }, [me.id, reloadCalls]);

  const open = calls.calls.filter((c) => !c.done_at);
  const done = calls.calls.filter((c) => c.done_at).slice(-6).reverse();
  useEffect(() => {
    document.title = open.length ? `(${open.length}) شاشة الصالة` : 'شاشة الصالة — برايم كاش';
    return () => { document.title = 'PrimeCash — برايم كاش'; };
  }, [open.length]);

  async function finish(c: Call) {
    setBusy(c.id);
    const { error } = await sb.rpc('call_done', { p_cafe: me.id, p_id: c.id });
    setBusy(null);
    if (error) { toast(errText(error), true); return; }
    setCalls((d) => ({ ...d, calls: d.calls.map((x) => (x.id === c.id ? { ...x, done_at: new Date().toISOString(), by: me.member_name } : x)) }));
  }

  return (
    <div className="hall">
      <header className="top">
        <span className="biz-mark" style={{ '--biz': me.brand_color } as CSSProperties}>{me.logo_url ? <img src={mediaUrl(me.logo_url)} alt="" /> : [...me.name.trim()][0]}</span>
        <h1 className="top-title">{me.name}</h1>
        <span className="spacer" />
        <button className="icon-btn" type="button" onClick={toggle} aria-label="تبديل الوضع الليلي والنهاري">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="icon-btn" type="button" onClick={onOut} aria-label="خروج"><LogOut size={18} /></button>
      </header>
      <main className="page">
        <PushAlways kinds={['call', 'team']} />
        {me.duty && <DutyBar cafe={me.id} duty={me.duty} onChange={() => lost.current()} />}
        <ClaimAccount />
        <div className="page-head">
          <div><h2>نداءات الطاولات</h2><p className="muted"><ConnDot conn={conn} /> {me.member_name} · {JOB(me.kind)}</p></div>
          <div className="row row-start"><SoundBtn /><button className="btn btn-sm" type="button" onClick={() => setPush(true)}><BellRing size={15} /> إشعارات الجوال</button></div>
        </div>
        {!callsReady ? <Spinner /> : !open.length ? (
          <div className="state"><span className="state-ico"><Coffee size={26} /></span><h3>لا توجد نداءات الآن</h3><p>اترك الشاشة مفتوحة، وسيصلك كل نداء جديد بصوت تنبيه.</p></div>
        ) : (
          <div className="hall-calls" aria-live="polite">
            {open.map((c) => {
              const Icon = ICON[c.kind];
              return (
                <article key={c.id} className={`call-card is-big${minutesSince(c.at) >= CALL_LATE ? ' is-late' : ''}${fresh.has(c.id) ? ' is-fresh' : ''}`}>
                  <Icon size={28} aria-hidden />
                  <div><b>{place(c)}</b><small className="muted">{CALL[c.kind].label}</small></div>
                  <Timer since={c.at} />
                  <button className="btn btn-primary" type="button" disabled={busy === c.id} onClick={() => finish(c)}><Check size={18} /> تم</button>
                </article>
              );
            })}
          </div>
        )}
        {done.length > 0 && <>
          <h3 className="hall-done-title">أُنجز مؤخراً</h3>
          <ul className="hall-done">{done.map((c) => <li key={c.id}><b>{place(c)}</b> <span className="muted">{CALL[c.kind].label} · {c.by || 'تم'}</span></li>)}</ul>
        </>}
      </main>
      <Credit />
      {push && <Modal title="إشعارات الجوال" onClose={() => setPush(false)}><div className="form"><PushPanel locked options={[['call', 'نداءات الطاولات', 'النداءات التي تخصّ عملك فقط']]} /></div></Modal>}
    </div>
  );
}
