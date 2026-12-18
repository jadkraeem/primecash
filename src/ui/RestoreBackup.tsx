// =========================================================
// استرجاع نسخة احتياطية (للمالك فقط): من ملف، أو تراجع إلى وضع حُفظ على الخادم قبل استرجاع سابق.
// الخادم يستبدل البيانات كلها دفعة واحدة أو لا يغيّر شيئاً (backup_restore، backup_undo).
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { History, RotateCcw, Upload } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { fmtNum } from '../lib/format';
import { useBusiness } from '../session/session';
import { Modal } from './dialog';
import { useToast } from './toast';

type Counts = Record<string, number>;
interface Point { id: number; at: string; by_name: string; counts: Counts }
interface Pick { title: string; at: string; counts: Counts; run: () => PromiseLike<{ error: unknown }> }

const WORD = 'استرجاع';
/** ما يُسترجع فعلاً وفيه بيانات (سجل التتبع لا يُسترجع) */
const filled = (c: Counts) => Object.fromEntries(Object.entries(c).filter(([k, n]) => n > 0 && k !== 'audit_log'));
const fmtAt = (ts: string) => new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

export function CountList({ counts, names }: { counts: Counts; names: Record<string, string> }) {
  return <ul className="bk-counts">{Object.entries(names).filter(([k]) => k in counts).map(([k, l]) => <li key={k}><span>{l}</span><b className="num">{fmtNum(counts[k])}</b></li>)}</ul>;
}

export function RestoreBackup({ names }: { names: Record<string, string> }) {
  const { business } = useBusiness();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data } = await sb.rpc('backup_points', { p_cafe: business.id });
    setPoints((data as Point[] | null) || []);
  }, [business.id]);
  useEffect(() => { load(); }, [load]);

  const open = (p: Pick) => { setWord(''); setErr(''); setPick(p); };

  async function choose(f: File | undefined) {
    if (file.current) file.current.value = '';
    if (!f) return;
    let data: { format?: string; created_at?: string; cafe?: { id?: string }; tables?: Record<string, unknown> } | null = null;
    try { data = JSON.parse(await f.text()); } catch { /* ليس ملف نسخة */ }
    if (data?.format !== 'primeview-backup' || !data.tables || !data.created_at) { toast('هذا ليس ملف نسخة احتياطية من برايم كاش.', true); return; }
    if (data.cafe?.id !== business.id) { toast('هذه النسخة لنشاط آخر.', true); return; }
    const counts = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]));
    open({ title: 'استرجاع نسخة من ملف', at: data.created_at, counts, run: () => sb.rpc('backup_restore', { p_cafe: business.id, p_data: data }) });
  }

  async function restore() {
    if (!pick || busy) return;
    setBusy(true); setErr('');
    const { error } = await pick.run();
    if (error) { setErr(errText(error)); setBusy(false); return; }
    toast('تم الاسترجاع. جارٍ إعادة فتح التطبيق…');
    setTimeout(() => location.reload(), 1200);   // كل الشاشات تقرأ البيانات من جديد
  }

  return (
    <section className="section card panel form">
      <h3>استرجاع نسخة</h3>
      <p>تعود بيانات {business.name} كما كانت وقت النسخة، ويُحذف ما سُجّل بعدها. قبل كل استرجاع يُحفظ الوضع الحالي تلقائياً لتتمكن من التراجع.</p>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="ملف النسخة" onChange={(e) => choose(e.target.files?.[0])} />
      <div className="row row-start"><button className="btn" type="button" onClick={() => file.current?.click()}><Upload size={16} /> اختيار ملف النسخة</button></div>
      {points.length > 0 && <>
        <h4><History size={16} aria-hidden /> محفوظ قبل آخر استرجاع</h4>
        <ul className="bk-log">{points.map((p) => (
          <li key={p.id}><span>{fmtAt(p.at)} <small className="muted">{p.by_name}</small></span>
            <button className="btn" type="button" onClick={() => open({ title: 'التراجع إلى وضع سابق', at: p.at, counts: p.counts, run: () => sb.rpc('backup_undo', { p_cafe: business.id, p_point: p.id }) })}><RotateCcw size={14} /> تراجع إلى هذا الوضع</button></li>
        ))}</ul>
      </>}
      {pick && (
        <Modal title={pick.title} onClose={() => { if (!busy) setPick(null); }}>
          <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); if (word.trim() === WORD) restore(); }}>
            <p>البيانات كما كانت في <b>{fmtAt(pick.at)}</b>:</p>
            <CountList counts={filled(pick.counts)} names={names} />
            <p className="banner is-warn">سيُحذف كل ما سُجّل بعد هذا التاريخ من طلبات ومصاريف وتعديلات. لا تتغيّر الحسابات والصلاحيات والاشتراك والاسم والشعار.</p>
            <label className="field"><span>للتأكيد اكتب كلمة «{WORD}»</span>
              <input className="input" autoComplete="off" value={word} disabled={busy} onChange={(e) => setWord(e.target.value)} /></label>
            {err && <p className="form-error" role="alert">{err}</p>}
            <div className="row row-start">
              <button className="btn btn-danger" type="submit" disabled={busy || word.trim() !== WORD}>{busy ? 'جارٍ الاسترجاع…' : 'استرجاع البيانات'}</button>
              <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setPick(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
