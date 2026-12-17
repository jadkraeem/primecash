// =========================================================
// «سعر السفري دفعة واحدة»: يضبط سعر السفري والكاونتر لكل الأصناف أو لقسم واحد،
// بخصم نسبة من سعر الطاولة، أو بطرح مبلغ ثابت، أو بإلغائه (فيُباع بسعر الطاولة).
// الحساب والحفظ في القاعدة (menu_bulk_price_out في pv_0091)، وهنا معاينة فقط.
// =========================================================
import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Tags } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { fmtNum, fmtPrice, parseDecimal } from '../lib/format';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';
import { Seg } from '../ui/kit';
import { useToast } from '../ui/toast';

interface Cat { id: number; name: string }
interface Item { id: number; category_id: number; name: string; price: number; price_out?: number | null; usd?: number | null }
type Mode = 'pct' | 'amount' | 'clear';
const ROUNDS = [1, 5, 10, 25, 50, 100, 250, 500, 1000];
const sypFromUsd = (usd: number, rate: number) => Math.ceil(Number((usd * rate / 5).toFixed(6))) * 5;

export function BulkOutDialog({ cats, items, defCat, rate, onClose, onDone }: { cats: Cat[]; items: Item[]; defCat: string; rate: number | null; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const [cat, setCat] = useState(defCat);
  const [mode, setMode] = useState<Mode>('pct');
  const [val, setVal] = useState('10');
  const [round, setRound] = useState(5);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = parseDecimal(val);
  const valid = mode === 'clear' || (n != null && !Number.isNaN(n) && (mode === 'pct' ? n >= -100 && n <= 90 && n !== 0 : n > 0));
  const scope = items.filter((i) => cat === 'all' || String(i.category_id) === cat);

  // نفس حساب القاعدة، للمعاينة فقط
  const calc = (it: Item): number | null => {
    if (mode === 'clear' || n == null) return null;
    if (it.usd != null && rate) {
      const u = Math.round((mode === 'pct' ? Number(it.usd) * (1 - n / 100) : Number(it.usd) - n / rate) * 100) / 100;
      return u > 0 ? sypFromUsd(u, rate) : null;
    }
    const v = Math.round((mode === 'pct' ? it.price * (1 - n / 100) : it.price - n) / round) * round;
    return v > 0 ? v : null;
  };
  const preview = useMemo(() => scope.slice(0, 5), [scope]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) { setErr(mode === 'pct' ? 'اكتب نسبة بين 1 و90 للخصم، أو بين -1 و-100 للزيادة.' : 'اكتب المبلغ بالأرقام، أكبر من صفر.'); return; }
    setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('menu_bulk_price_out', { p_cafe: business.id, p_category: cat === 'all' ? null : Number(cat), p_mode: mode, p_value: mode === 'clear' ? null : n, p_round: round });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const r = data as { changed: number; skipped: number };
    toast(mode === 'clear' ? `أُلغي سعر السفري لـ ${fmtNum(r.changed)} صنف` : `تغيّر سعر السفري لـ ${fmtNum(r.changed)} صنف${r.skipped ? `، وتُخطّي ${fmtNum(r.skipped)} لأن سعره يصير صفراً` : ''}`);
    onDone(); onClose();
  }

  return (
    <Modal title="سعر السفري والكاونتر دفعة واحدة" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted small">يُحسب سعر السفري من سعر الطاولة لكل صنف. الأصناف المسعّرة بالدولار يُحسب لها سعر سفري بالدولار ويتحدّث مع سعر الصرف.</p>
        <label className="field"><span>الأصناف</span>
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="all">كل الأصناف ({fmtNum(items.length)})</option>
            {cats.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
        </label>
        <Seg<Mode> label="الطريقة" value={mode} onChange={setMode} options={[['pct', 'نسبة من سعر الطاولة'], ['amount', 'مبلغ ثابت'], ['clear', 'نفس سعر الطاولة']]} />
        {mode !== 'clear' && <div className="grid2">
          <label className="field"><span>{mode === 'pct' ? 'نسبة الخصم ٪ (السالب زيادة)' : 'المبلغ المطروح من سعر الطاولة'}</span>
            <input className="input num" inputMode="decimal" dir="ltr" value={val} onChange={(e) => setVal(e.target.value)} placeholder={mode === 'pct' ? '10' : '1000'} />
          </label>
          <label className="field"><span>تقريب السعر إلى</span>
            <select className="input num" value={round} onChange={(e) => setRound(Number(e.target.value))}>
              {ROUNDS.map((r) => <option key={r} value={r}>{r === 1 ? 'بلا تقريب' : `أقرب ${fmtNum(r)}`}</option>)}
            </select>
          </label>
        </div>}
        {!!scope.length && (
          <div className="bulk-preview">
            <small className="muted">معاينة ({fmtNum(scope.length)} صنف)</small>
            <ul>
              {preview.map((it) => {
                const v = calc(it);
                return <li key={it.id}><span>{it.name}</span><span className="bulk-p"><span className="num">{fmtPrice(it.price)}</span><ArrowLeft size={14} aria-label="يصبح" /><b className="num">{mode === 'clear' ? 'نفس سعر الطاولة' : v != null ? fmtPrice(v) : 'يُتخطّى'}</b></span></li>;
              })}
            </ul>
          </div>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row row-start">
          <button className="btn btn-primary" type="submit" disabled={busy || !scope.length}><Tags size={16} aria-hidden /> {busy ? 'لحظة…' : 'تطبيق'}</button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
