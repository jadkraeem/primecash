// =========================================================
// «مسح بطاقة الزبون»: يفتح كاميرا الجهاز ويقرأ رمز QR الموجود على بطاقة الولاء (رابط الصفحة العامة)،
// ثم يعيد بطاقة الزبون كاملة (تُبحث في هذا النشاط فقط، فلا تُقبل بطاقة نشاط آخر). لا يُحفظ أي تسجيل ولا صورة.
// القراءة: BarcodeDetector إن وُجد في المتصفح، وإلا مكتبة jsQR (تُحمَّل عند أول استعمال فقط).
// =========================================================
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { sb } from '../lib/supabase';
import { useBusiness } from '../session/session';
import { Modal } from './dialog';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** رمز البطاقة من رابطها (?card=…) أو من الرمز نفسه */
const tokenOf = (text: string) => {
  try { const t = new URL(text).searchParams.get('card'); if (t && UUID.test(t)) return t.match(UUID)![0]; } catch { /* ليس رابطاً */ }
  return text.match(UUID)?.[0] ?? null;
};

export interface ScannedCard { id: number; name: string | null; phone: string; token: string; stamps: number; needed: number; reward: string; ready: boolean; rewards: number; earned: number; last_at: string; found?: boolean }

export function CardScanner({ onCard, onClose }: { onCard: (card: ScannedCard) => void; onClose: () => void }) {
  const { business } = useBusiness();
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('وجّه الكاميرا نحو رمز QR على بطاقة الزبون.');
  const [bad, setBad] = useState(false);

  useEffect(() => {
    let stop = false, stream: MediaStream | null = null, timer = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setBad(true); setMsg('هذا المتصفح لا يسمح بفتح الكاميرا. اكتب رقم الجوال بدلاً من المسح.'); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
      catch { setBad(true); setMsg('لم يُسمح بفتح الكاميرا. اسمح بها من إعدادات المتصفح، أو اكتب رقم الجوال.'); return; }
      if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = video.current!; v.srcObject = stream; await v.play().catch(() => {});
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      const det = BD ? new BD({ formats: ['qr_code'] }) : null;
      const jsqr = det ? null : (await import('jsqr')).default;
      const cv = document.createElement('canvas'); const cx = cv.getContext('2d', { willReadFrequently: true })!;
      let busy = false;
      const tick = async () => {
        if (stop) return;
        if (!busy && v.videoWidth) {
          busy = true;
          try {
            let text = '';
            if (det) text = (await det.detect(v))[0]?.rawValue || '';
            else { cv.width = v.videoWidth; cv.height = v.videoHeight; cx.drawImage(v, 0, 0); const im = cx.getImageData(0, 0, cv.width, cv.height); text = jsqr!(im.data, im.width, im.height)?.data || ''; }
            if (text) await handle(text);
          } catch { /* إطار غير صالح: نكمل */ }
          busy = false;
        }
        timer = window.setTimeout(tick, 250);
      };
      tick();
    })();
    async function handle(text: string) {
      const token = tokenOf(text);
      if (!token) { setBad(true); setMsg('هذا الرمز ليس بطاقة ولاء. جرّب بطاقة الزبون.'); return; }
      const { data } = await sb.rpc('loyalty_find_token', { p_cafe: business.id, p_token: token });
      const c = data as ScannedCard | null;
      if (!c || c.found === false) { setBad(true); setMsg('لم نجد هذه البطاقة في نشاطك. ربما تخص نشاطاً آخر.'); return; }
      stop = true; onCard(c); onClose();
    }
    return () => { stop = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal title="مسح بطاقة الزبون" onClose={onClose}>
      <div className="scan-box">
        <video ref={video} playsInline muted aria-label="معاينة الكاميرا" />
        <span className="scan-frame" aria-hidden="true" />
      </div>
      <p className={bad ? 'form-error' : 'muted small'} role="status" style={{ textAlign: 'center', marginTop: 10 }}>{msg}</p>
    </Modal>
  );
}

export const ScanIcon = Camera;
