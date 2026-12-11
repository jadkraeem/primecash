// رابط النشاط المحفوظ على الجهاز لدخول عمّال المطبخ والصالة برمز
import { PIN_SLUG_KEY } from './config';

export const savedSlug = () => { try { return localStorage.getItem(PIN_SLUG_KEY) || ''; } catch { return ''; } };
export const saveSlug = (slug: string) => { try { localStorage.setItem(PIN_SLUG_KEY, slug); } catch { /* نكمل دون حفظ */ } };
