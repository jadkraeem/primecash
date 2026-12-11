// رسوم بسيطة دون مكتبات: أعمدة رأسية وأشرطة أفقية
import { fmtNum, short } from '../lib/format';

export interface ColPoint { value: number; label: string; title?: string; top?: string }

export function ColChart({ points, label }: { points: ColPoint[]; label: string }) {
  const max = Math.max(...points.map((p) => p.value), 1);
  const step = Math.ceil(max / 4);
  const top = step * 4 || 1;
  return (
    <div className="cols" role="img" aria-label={label}>
      <div className="cols-axis" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ bottom: `${i * 25}%` }}>{short(step * i)}</span>)}
      </div>
      <div className="cols-plot">
        {[1, 2, 3, 4].map((i) => <i key={i} className="cols-grid" style={{ bottom: `${i * 25}%` }} />)}
        {points.map((p) => (
          <div className="cols-col" key={p.label} title={p.title} tabIndex={0}>
            <div className="cols-bar" style={{ height: `${(p.value / top) * 100}%` }}>{p.top && <b className="num">{p.top}</b>}</div>
            <small>{p.label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface BarItem { label: string; value: number; text?: string }

export function Bars({ items, tone }: { items: BarItem[]; tone?: 'bad' }) {
  const max = Math.max(...items.map((x) => x.value), 1);
  return (
    <ul className="bars">
      {items.map((x) => (
        <li key={x.label} tabIndex={0}>
          <span className="bars-label">{x.label}</span>
          <span className="bars-track"><span className={`bars-fill${tone ? ` is-${tone}` : ''}`} style={{ width: `${Math.max((x.value / max) * 100, x.value ? 2 : 0)}%` }} /></span>
          <span className="bars-value money">{x.text ?? fmtNum(x.value)}</span>
        </li>
      ))}
    </ul>
  );
}
