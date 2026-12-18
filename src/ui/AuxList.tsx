// الدفع والمصاريف المحفوظة على الجهاز حتى يعود الإنترنت (في «الطلبات» و«الصندوق»)
import { dropAux, retryAux, type AuxItem } from '../lib/offline';
import { fmtPrice, fmtTime } from '../lib/format';
import { METHODS } from '../lib/orders';
import { useBusiness } from '../session/session';
import { useDialogs } from './dialog';

export function AuxList({ list, flush }: { list: AuxItem[]; flush: () => void }) {
  const { business } = useBusiness();
  const dialogs = useDialogs();
  return (
    <div className="orders-grid">
      {list.map((it) => (
        <article key={it.ref} className={`card order-card is-pending${it.error ? ' is-failed' : ''}`}>
          <header className="order-head"><b>{it.title}</b>
            <span className="muted small num">{fmtTime(new Date(it.at).toISOString())}</span>
            <span className={`badge ${it.error ? 'is-bad' : 'is-warn'}`}>{it.error ? 'لم يُقبل' : 'بانتظار الاتصال'}</span></header>
          {(it.sub || it.error) && <div className="order-body">
            {it.sub && <div className="order-line">{it.sub}</div>}
            {it.error && <div className="order-line pending-req">السبب: {it.error}</div>}
          </div>}
          <div className="order-foot">{it.method && <span className="badge">{METHODS[it.method]}</span>}<b className="money order-total">{fmtPrice(it.total)}</b></div>
          {it.error && <div className="order-foot order-tools">
            <button className="btn btn-sm" type="button" onClick={() => { retryAux(business.id, it.ref); flush(); }}>إعادة المحاولة</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={async () => { if (await dialogs.confirm(`حذف «${it.title}» من الجهاز؟ لن يُسجَّل في النظام.`, { ok: 'حذف' })) dropAux(business.id, it.ref); }}>حذف من الجهاز</button>
          </div>}
        </article>
      ))}
    </div>
  );
}
