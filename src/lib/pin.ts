// رابط النشاط المحفوظ على الجهاز لدخول عمّال المطبخ والصالة برمز
import { PIN_SLUG_KEY } from './config';

export const savedSlug = () => { try { return localStorage.getItem(PIN_SLUG_KEY) || ''; } catch { return ''; } };
export const saveSlug = (slug: string) => { try { localStorage.setItem(PIN_SLUG_KEY, slug); } catch { /* نكمل دون حفظ */ } };

/** «رمز المشروع»: آخر 6 خانات من رابط النشاط، فريد لكل مشروع؛ يسبق رمز الموظف الشخصي (مثل 3628EE-482913) */
export const projectCode = (slug: string) => (slug.split('-').pop() || '').toUpperCase();
