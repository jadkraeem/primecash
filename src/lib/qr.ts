// =========================================================
// أكواد QR: الرسم، وبطاقة للطباعة (اسم النشاط + الكود + جملة + شارة اختيارية)، والطباعة 4 في الصفحة.
// =========================================================
import qrcode from 'qrcode-generator';

export type Qr = ReturnType<typeof qrcode>;
export function qrMatrix(text: string): Qr {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte'); qr.make();
  return qr;
}
export function drawQr(ctx: CanvasRenderingContext2D, qr: Qr, x: number, y: number, size: number) {
  const n = qr.getModuleCount(), cell = size / (n + 8), off = cell * 4;   // هامش 4 خانات (معيار المسح)
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#111111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) ctx.fillRect(Math.floor(x + off + c * cell), Math.floor(y + off + r * cell), Math.ceil(cell), Math.ceil(cell));
  }
}
/** بطاقة 1200×1600 للطباعة */
export async function qrCard(biz: { name: string; brand_color: string }, url: string, { line = 'امسح الرمز لعرض المنيو', badge = '', sub = '' } = {}) {
  await document.fonts?.ready;
  const W = 1200, H = 1600, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const color = biz.brand_color || '#0a7552';
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = color; ctx.fillRect(0, 0, W, 26);
  ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.fillStyle = '#14201f';
  const head = (s: number) => `800 ${s}px "IBM Plex Sans Arabic", sans-serif`;
  let fs = 92; ctx.font = head(fs);
  while (ctx.measureText(biz.name).width > W - 140 && fs > 40) { fs -= 4; ctx.font = head(fs); }
  ctx.fillText(biz.name, W / 2, 170);
  ctx.font = '600 50px "IBM Plex Sans Arabic", sans-serif'; ctx.fillStyle = '#4a5250';
  ctx.fillText(line, W / 2, 260);
  drawQr(ctx, qrMatrix(url), 175, badge ? 300 : 340, 850);
  if (badge) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(300, 1190, 600, 170, 85); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 96px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(badge, W / 2, 1308);
    if (sub) {
      let ss = 60; const f = (s: number) => `800 ${s}px "IBM Plex Sans Arabic", sans-serif`; ctx.font = f(ss);
      while (ctx.measureText(sub).width > W - 160 && ss > 30) { ss -= 4; ctx.font = f(ss); }
      ctx.fillStyle = color; ctx.fillText(sub, W / 2, 1450);
    }
  }
  ctx.font = '600 30px "IBM Plex Sans Arabic", sans-serif'; ctx.fillStyle = '#8a8f8b';
  ctx.fillText('PrimeView · برايم فيو', W / 2, 1530);
  return cv;
}
/** طباعة البطاقات (4 في صفحة A4) من إطار مخفي */
export async function printCards(canvases: HTMLCanvasElement[]) {
  document.getElementById('pc-cards-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'pc-cards-frame';
  frame.style.cssText = 'position:fixed;inset-inline-start:-10000px;top:0;width:210mm;height:10px;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:8mm}body{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6mm}img{width:100%;break-inside:avoid}</style></head><body></body></html>');
  doc.close();
  for (const c of canvases) { const img = doc.createElement('img'); img.src = c.toDataURL('image/png'); doc.body.appendChild(img); }
  await Promise.all([...doc.images].map((i) => i.decode().catch(() => {})));
  frame.contentWindow?.focus(); frame.contentWindow?.print();
}
export function downloadCanvas(cv: HTMLCanvasElement, name: string) {
  cv.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}
