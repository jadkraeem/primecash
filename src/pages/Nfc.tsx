// =========================================================
// «ملصقات NFC»: رابط لكل طاولة (نفس رابط رمز QR)، وكتابته على ملصق NFC مباشرة من الجوال
// (أندرويد + Chrome)، أو نسخه لتطبيق «NFC Tools» على الآيفون. لا قاعدة بيانات هنا:
// عدد الطاولات وأسماؤها من الصفحة العامة (public_menu).
// =========================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Nfc as NfcIcon, PenLine } from 'lucide-react';
import { sb, errText } from '../lib/supabase';
import { PRIMEVIEW_SITE } from '../lib/config';
import { fmtNum } from '../lib/format';
import { tablesOf, type TableRow } from '../lib/orders';
import { useBusiness } from '../session/session';
import { Modal } from '../ui/dialog';
import { PageHead } from '../ui/kit';
import { Spinner } from '../ui/states';
import { useToast } from '../ui/toast';

interface NdefWriter { write: (m: unknown, o?: { signal?: AbortSignal }) => Promise<void>; makeReadOnly?: (o?: { signal?: AbortSignal }) => Promise<void> }
const NDEF = (window as unknown as { NDEFReader?: new () => NdefWriter }).NDEFReader;

function WriteDialog({ n, url, lock, onClose }: { n: number; url: string; lock: boolean; onClose: () => void }) {
  const toast = useToast();
  const [msg, setMsg] = useState<[string, string]>(['قرّب الملصق من ظهر الجوال…', 'أبقِه ثابتاً حتى تسمع الصوت أو ترى «تم».']);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!NDEF) return;
    const c = new AbortController(); ctrl.current = c;
    let t = 0;
    (async () => {
      try {
        const nd = new NDEF();
        await nd.write({ records: [{ recordType: 'url', data: url }] }, { signal: c.signal });
        if (lock && nd.makeReadOnly) { setMsg(['كُتب. جارٍ قفله…', 'أبقِ الملصق قريباً لحظة أخرى.']); await nd.makeReadOnly({ signal: c.signal }); }
        setMsg(['تم، الملصق جاهز', 'جرّبه: قرّب جوالاً آخر من الملصق، يجب أن تُفتح الصفحة.']);
        toast(n ? `كُتب ملصق طاولة ${fmtNum(n)}` : 'كُتب الملصق');
        t = window.setTimeout(onClose, 1800);
      } catch (e) {
        const name = (e as Error).name;
        if (name === 'AbortError') return;
        setMsg(['لم تنجح الكتابة', name === 'NotAllowedError' ? 'اسمح للمتصفح باستخدام NFC، وتأكد أن NFC مفعّل في إعدادات الجوال.'
          : name === 'NotSupportedError' ? 'هذا الملصق لا يقبل الكتابة (ربما مقفل). جرّب ملصقاً آخر (NTAG213 أو NTAG215).' : 'قرّب الملصق أكثر وحاول مرة أخرى.']);
      }
    })();
    return () => { c.abort(); clearTimeout(t); };
  }, [n, url, lock, onClose, toast]);
  return (
    <Modal title={n ? `ملصق طاولة ${fmtNum(n)}` : 'ملصق الصفحة العامة'} onClose={() => { ctrl.current?.abort(); onClose(); }}>
      <div className="nfc-write"><NfcIcon size={48} aria-hidden /><h3>{msg[0]}</h3><p className="muted">{msg[1]}</p></div>
    </Modal>
  );
}

export default function Nfc() {
  const { business, profile } = useBusiness();
  const toast = useToast();
  const [rows, setRows] = useState<Array<[number, string, string]> | null>(null);
  const [lock, setLock] = useState(true);
  const [writing, setWriting] = useState<number | null>(null);
  const closeWrite = useCallback(() => setWriting(null), []);
  const linkFor = (n: number) => `${PRIMEVIEW_SITE}m/?c=${encodeURIComponent(business.slug)}${n ? `&t=${n}` : ''}`;

  useEffect(() => {
    let alive = true;
    sb.rpc('public_menu', { p_slug: business.slug }).then(({ data, error }) => {
      if (!alive) return;
      if (error) toast(errText(error), true);
      const o = (data as { ordering?: { tables?: number; table_list?: TableRow[] } } | null)?.ordering;
      const tb = tablesOf({ tables: o?.tables || 0, accepting: true, takeaway: true, table_list: o?.table_list });
      setRows([[0, 'الصفحة العامة', 'للباب أو الكاونتر أو أي مكان دون طاولة'],
        ...Array.from({ length: o?.tables || 0 }, (_, i): [number, string, string] => [i + 1, tb.text(i + 1) + (tb.off(i + 1) ? ' (موقوفة)' : ''), 'يصل الطلب برقم هذه الطاولة'])]);
    });
    return () => { alive = false; };
  }, [business.slug, toast]);

  async function copy(n: number) {
    try { await navigator.clipboard.writeText(linkFor(n)); toast('نُسخ الرابط'); } catch { toast('تعذّر النسخ. حدّد الرابط وانسخه يدوياً.', true); }
  }

  if (!rows) return <Spinner />;
  return (
    <div>
      <PageHead title="ملصقات NFC" sub="يقرّب الزبون جواله من الملصق على الطاولة، فتُفتح الصفحة فوراً على رقم طاولته دون مسح الرمز." />
      <section className="card panel form">
        <h3>كيف تعمل؟</h3>
        {NDEF ? <>
          <p className="banner">يستطيع جوالك الكتابة على الملصقات. اضغط «اكتب» بجانب الطاولة، وقرّب الملصق من ظهر الجوال.</p>
          <label className="switch-row"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
            <span><b>قفل الملصق بعد الكتابة</b><small className="muted">يُنصح به: لا يستطيع أحد تغيير رابطه لاحقاً. انتبه: القفل نهائي.</small></span></label>
        </> : (
          <p className="banner">للكتابة من هنا افتح هذه الصفحة على جوال أندرويد بمتصفح Chrome. على آيفون: نزّل تطبيق «NFC Tools» ثم Write ثم Add a record ثم URL، والصق رابط الطاولة ثم Write، وقرّب الملصق.</p>
        )}
      </section>
      {rows.length === 1 && <p className="muted small section">لا توجد طاولات مفعّلة للطلب. حدّد عدد الطاولات من «الطلبات» ثم «الإعدادات».</p>}
      <div className="section nfc-list">{rows.map(([n, title, sub]) => (
        <article key={n} className="card nfc-row">
          <div><b>{title}</b><br /><small className="muted">{sub}</small></div>
          <input className="input" dir="ltr" readOnly value={linkFor(n)} aria-label={`رابط ${title}`} onFocus={(e) => e.target.select()} />
          <div className="row row-start">
            {NDEF && <button className="btn btn-sm btn-primary" type="button" onClick={() => setWriting(n)}><PenLine size={14} /> اكتب</button>}
            <button className="btn btn-sm" type="button" onClick={() => copy(n)}><Copy size={14} /> نسخ</button>
          </div>
        </article>
      ))}</div>
      <p className="muted small">{`الملصقات المناسبة: NTAG213 أو NTAG215. رابط كل ملصق هو نفس رابط رمز QR للطاولة في ${profile.place}.`}</p>
      {writing !== null && <WriteDialog n={writing} url={linkFor(writing)} lock={lock} onClose={closeWrite} />}
    </div>
  );
}
