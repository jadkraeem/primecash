// =========================================================
// صور الأصناف: تصغير على الجهاز قبل الرفع، والرفع إلى مخزن النشاط، والحذف.
// =========================================================
import { sb } from './supabase';
import { SUPABASE_URL } from './config';

export const CAFE_BUCKET = 'cafe-media';
export const mediaUrl = (path?: string | null) => (path ? `${SUPABASE_URL}/storage/v1/object/public/${CAFE_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}` : '');

export async function compressImage(file: File, max = 900, quality = 0.82): Promise<Blob> {
  if (!/^image\//.test(file?.type || '')) throw new Error('اختر ملف صورة.');
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('تعذّر فتح الصورة. جرّب صورة أخرى (JPG أو PNG).');
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  let blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('تعذّر تجهيز الصورة.');
  return blob;
}
export async function uploadImage(cafeId: string, file: File, max = 900) {
  const blob = await compressImage(file, max);
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${cafeId}/${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}.${ext}`;
  const { error } = await sb.storage.from(CAFE_BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(/size|large/i.test(error.message) ? 'حجم الصورة كبير جداً.' : 'تعذّر رفع الصورة. حاول مرة أخرى.');
  return path;
}
/** حذف صور قديمة؛ الفشل لا يوقف شيئاً */
export async function removeImages(paths: Array<string | null | undefined>) {
  const list = paths.filter(Boolean) as string[];
  if (list.length) await sb.storage.from(CAFE_BUCKET).remove(list).catch(() => {});
}
