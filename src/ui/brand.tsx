// علامة برايم كاش، وتوقيع الشركة الأم PrimeView (على كل الشاشات)
import { PRIMEVIEW_SITE } from '../lib/config';

const BASE = import.meta.env.BASE_URL;

export function Logo({ size = 'md', sub = true }: { size?: 'sm' | 'md' | 'lg'; sub?: boolean }) {
  return (
    <span className={`logo logo-${size}`}>
      <img className="logo-mark" src={`${BASE}favicon.svg`} alt="" />
      <span className="logo-text">
        <span className="logo-word">Prime<b>Cash</b></span>
        {sub && <small className="logo-sub">برايم كاش · من PrimeView</small>}
      </span>
    </span>
  );
}

export function Credit() {
  return (
    <a className="pv-credit" href={PRIMEVIEW_SITE} target="_blank" rel="noopener" aria-label="تصميم وتطوير برايم فيو PrimeView">
      <img src={`${BASE}primeview-mark.svg`} alt="" />
      <span className="pv-en">Powered by <b>jad_kraeem</b> · Prime<span className="pv-view">View</span></span>
      <span className="pv-ar">برايم فيو</span>
    </a>
  );
}
