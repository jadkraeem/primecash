// التواريخ بتوقيت دمشق، والفترات الجاهزة للتقارير، وتنزيل CSV
import { TZ } from './config';

/** تاريخ اليوم في دمشق: YYYY-MM-DD */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const dayOf = (ts: string | number | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ts));
export const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 864e5);

export const fmtD = (d: string, opt: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'UTC', ...opt }).format(new Date(`${d}T12:00:00Z`));
export const fmtWhen = (ts: string) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
export const fmtDT = (ts: string | number | Date) =>
  new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

export type RangeKey = 'today' | 'yesterday' | 'week' | 'month' | 'last-month' | 'custom';
export const RANGES: Array<[RangeKey, string]> = [['today', 'اليوم'], ['yesterday', 'أمس'], ['week', 'آخر 7 أيام'], ['month', 'هذا الشهر'], ['last-month', 'الشهر الماضي'], ['custom', 'فترة…']];

export function rangeDates(k: RangeKey): { from: string; to: string } | null {
  const t = today();
  if (k === 'today') return { from: t, to: t };
  if (k === 'yesterday') { const y = addDays(t, -1); return { from: y, to: y }; }
  if (k === 'week') return { from: addDays(t, -6), to: t };
  if (k === 'month') return { from: `${t.slice(0, 8)}01`, to: t };
  if (k === 'last-month') { const to = addDays(`${t.slice(0, 8)}01`, -1); return { from: `${to.slice(0, 8)}01`, to }; }
  return null;
}

/** «الأربعاء 10 كانون الأول» أو «1 كانون الأول ← 10 كانون الأول 2026» */
export const rangeTitle = (from: string, to: string) =>
  from === to ? fmtD(from, { weekday: 'long', day: 'numeric', month: 'long' }) : `${fmtD(from)} ← ${fmtD(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;

/** تنزيل جدول كملف CSV يفتح في Excel (مع BOM حتى تظهر العربية صحيحة) */
export function downloadCSV(name: string, rows: Array<Array<string | number | null | undefined>>) {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob([`﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
