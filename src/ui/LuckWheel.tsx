// =========================================================
// عجلة الحظ لبطاقة الأختام: تدور ثم تقف على الجائزة التي اختارها الخادم (wheel_spin).
// العرض فقط هنا؛ الجائزة واحتمالاتها تُحسب في القاعدة، فلا يمكن التأثير عليها من المتصفح.
// =========================================================
import { useRef, useState } from 'react';
import { Gift, Percent, RotateCw, Sparkles } from 'lucide-react';
import { fmtPrice } from '../lib/format';

export type WheelKind = 'pct10' | 'pct20' | 'item' | 'spin';
export interface WheelResult { kind: 'pct' | 'item' | 'spin'; pct?: number | null; item?: string | null; item_price?: number | null; note: string; card?: { free_spins?: number; stamps?: number; ready?: boolean } }
const LABEL: Record<WheelKind, string> = { pct10: 'خصم 10%', pct20: 'خصم 20%', item: 'هدية', spin: 'لفّة مجانية' };
const keyOf = (r: WheelResult): WheelKind => (r.kind === 'pct' ? (r.pct === 20 ? 'pct20' : 'pct10') : r.kind);

/** أجزاء العجلة: الخصومات أكثر تكراراً على القرص، كما هي أرجح في السحب */
function slicesOf(spin: boolean): WheelKind[] {
  return spin ? ['pct10', 'pct20', 'item', 'pct10', 'spin', 'pct20', 'pct10', 'item'] : ['pct10', 'pct20', 'item', 'pct10', 'pct20', 'item'];
}

export function LuckWheel({ spinOn, onSpin, onDone }: { spinOn: boolean; onSpin: () => Promise<WheelResult | null>; onDone: (r: WheelResult) => void }) {
  const slices = slicesOf(spinOn);
  const seg = 360 / slices.length;
  const [rot, setRot] = useState(0);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<WheelResult | null>(null);
  const timer = useRef(0);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  async function go() {
    if (busy) return;
    setBusy(true); setRes(null);
    const r = await onSpin();
    if (!r) { setBusy(false); return; }
    const k = keyOf(r);
    const idx = slices.map((s, i) => [s, i] as const).filter(([s]) => s === k).map(([, i]) => i);
    const i = idx[Math.floor(Math.random() * idx.length)] ?? 0;
    // الجزء i يصير تحت المؤشر في الأعلى، مع لفّات كاملة للمتعة وانحراف صغير داخل الجزء
    const jitter = (Math.random() - 0.5) * seg * 0.6;
    const target = 360 - (i * seg + seg / 2) + jitter;
    const base = rot - (rot % 360);
    const next = base + (reduce ? 360 : 360 * 6) + target;
    setRot(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setRes(r); setBusy(false); onDone(r); }, reduce ? 400 : 4600);
  }

  const R = 100;
  const arc = (a0: number, a1: number) => {
    const p = (a: number) => [R + R * Math.sin((a * Math.PI) / 180), R - R * Math.cos((a * Math.PI) / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${R},${R} L${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1} Z`;
  };
  return (
    <div className="wheel">
      <div className="wheel-stage">
        <span className="wheel-pin" aria-hidden />
        <svg viewBox="0 0 200 200" className="wheel-disc" style={{ transform: `rotate(${rot}deg)`, transitionDuration: reduce ? '0.4s' : '4.5s' }} aria-hidden>
          {slices.map((s, i) => {
            const a0 = i * seg, mid = a0 + seg / 2;
            return (
              <g key={i}>
                <path d={arc(a0, a0 + seg)} className={`wheel-slice is-${s}`} />
                <text className={`wheel-txt is-${s}`} transform={`rotate(${mid} 100 100) translate(100 34)`} textAnchor="middle">{LABEL[s]}</text>
              </g>
            );
          })}
          <circle cx="100" cy="100" r="16" className="wheel-hub" />
        </svg>
      </div>
      <p className="sr-only" aria-live="polite">{res ? res.note : busy ? 'العجلة تدور…' : ''}</p>
      {res ? (
        <div className={`wheel-res is-${keyOf(res)}`}>
          {res.kind === 'pct' ? <Percent size={20} aria-hidden /> : res.kind === 'item' ? <Gift size={20} aria-hidden /> : <RotateCw size={20} aria-hidden />}
          <span>
            {res.kind === 'pct' && <><b>خصم {res.pct}%</b> على هذا الطلب. طبّقه بنفسك من «إضافة خصم» إن أردت.</>}
            {res.kind === 'item' && <><b>هدية: {res.item}</b>{res.item_price ? <small className="muted"> (قيمتها {fmtPrice(res.item_price)})</small> : null}. قدّمها للزبون مجاناً.</>}
            {res.kind === 'spin' && <><b>لفّة مجانية أخرى!</b> اضغط «لفّ العجلة» مرة ثانية.</>}
          </span>
        </div>
      ) : null}
      {(!res || res.kind === 'spin') && (
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={go}><Sparkles size={16} /> {busy ? 'العجلة تدور…' : res ? 'لفّ العجلة مرة ثانية' : 'لفّ العجلة'}</button>
      )}
    </div>
  );
}
