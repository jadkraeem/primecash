// =========================================================
// «تقريب الأسعار»: يقرّب سعر الطاولة وسعر السفري لكل الأصناف لأقرب 5 أو 10،
// ويحفظ الخطوة للمحل فتُقرَّب بها أسعار الدولار عند تغيير سعر الصرف.
// الحساب والحفظ في القاعدة (menu_round_prices في pv_0095)، وهنا معاينة فقط.
// =========================================================
import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Ratio } from 'lucide-react';
import { errText, sb } from '../lib/supabase';
import { fmtNum, fmtPrice, roundStep, setRoundStep, sypFromUsd } from '../lib/format';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';
import { Seg } from '../ui/kit';
import { useToast } from '../ui/toast';

interface Item { id: number; name: string; price: number; price_out?: number | null; usd?: number | null; usd_out?: number | null }
type Step = '5' | '10';

export function RoundDialog({ items, rate, onClose, onDone }: { items: Item[]; rate: number | null; onClose: () => void; onDone: () => void }) {
  const { business } = useBusiness();
  const toast = useToast();
  const [step, setStep] = useState<Step>(roundStep() === 10 ? '10' : '5');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const s = Number(step);

  // نفس حساب القاعدة: الليرة لأقرب رقم، والدولار للأعلى
  const changes = useMemo(() => {
    const near = (p: number) => (p > 0 ? Math.max(s, Math.round(p / s) * s) : p);
    return items.map((it) => {
      const p = it.usd != null && rate ? sypFromUsd(Number(it.usd), rate, s) : near(Number(it.price));
      const o = it.usd != null && it.usd_out != null && rate ? sypFromUsd(Number(it.usd_out), rate, s) : it.price_out == null ? null : near(Number(it.price_out));
      return { it, p, o };
    }).filter(({ it, p, o }) => p !== Number(it.price) || o !== (it.price_out == null ? null : Number(it.price_out)));
  }, [items, rate, s]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    const { data, error } = await sb.rpc('menu_round_prices', { p_cafe: business.id, p_step: s });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const r = data as { changed: number };
    setRoundStep(s);
    toast(r.changed ? `قُرِّب سعر ${fmtNum(r.changed)} صنف لأقرب ${fmtNum(s)}` : `حُفظ التقريب لأقرب ${fmtNum(s)}، والأسعار مقرّبة أصلاً`);
    onDone(); onClose();
  }

  return (
    <Modal title="تقريب أسعار الأصناف" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted small">يُقرَّب سعر الطاولة وسعر السفري لكل الأصناف. الأصناف بالليرة تُقرَّب لأقرب رقم، والمسعّرة بالدولار تُقرَّب للأعلى، ويبقى الإعداد محفوظاً عند تغيير سعر الصرف.</p>
        <Seg<Step> label="التقريب" value={step} onChange={setStep} options={[['5', 'لأقرب 5'], ['10', 'لأقرب 10']]} />
        <div className="bulk-preview">
          {changes.length ? <>
            <small className="muted">يتغيّر سعر {fmtNum(changes.length)} صنف من {fmtNum(items.length)}</small>
            <ul>
              {changes.slice(0, 6).map(({ it, p }) => <li key={it.id}><span>{it.name}</span><span className="bulk-p"><span className="num">{fmtPrice(it.price)}</span><ArrowLeft size={14} aria-label="يصبح" /><b className="num">{fmtPrice(p)}</b></span></li>)}
            </ul>
          </> : <small className="muted">كل الأسعار مقرّبة لأقرب {fmtNum(s)} أصلاً.</small>}
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row row-start">
          <button className="btn btn-primary" type="submit" disabled={busy}><Ratio size={16} aria-hidden /> {busy ? 'لحظة…' : 'تطبيق'}</button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
