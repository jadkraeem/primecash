// =========================================================
// النسخة الاحتياطية: تنزيل نسخة الآن، أو نسخة تلقائية يومية/أسبوعية على هذا الجهاز.
// النسخة من الخادم (backup_export، للمالك فقط، دون أسرار). تُحفظ في مجلد يختاره المالك
// (إذا دعم المتصفح ذلك) أو في مجلد التنزيلات. السجل والخطة على هذا الجهاز فقط
// (نفس مفاتيح PrimeView حتى تبقى الخطة القديمة تعمل).
// =========================================================
import { sb } from './supabase';
import { TZ } from './config';

interface Biz { id: string; slug: string; role?: string }
export interface Plan { mode: 'off' | 'daily' | 'weekly'; time: string; day: number; since?: string }
export interface LogEntry { at: string; name: string; size: number; where: string; auto: boolean }
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission: (o: { mode: string }) => Promise<string>;
  requestPermission: (o: { mode: string }) => Promise<string>;
};

const planKey = (b: Biz) => `pv-backup-plan-${b.id}`;
const logKey = (b: Biz) => `pv-backup-log-${b.id}`;
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function readJSON<T>(k: string, d: T): T { try { return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? d; } catch { return d; } }
export const getPlan = (b: Biz): Plan => ({ mode: 'off', time: '23:30', day: 5, ...readJSON<Partial<Plan>>(planKey(b), {}) });
export const setPlan = (b: Biz, p: Plan) => { try { localStorage.setItem(planKey(b), JSON.stringify(p)); } catch { /* التخزين ممنوع */ } };
export const getLog = (b: Biz) => readJSON<LogEntry[]>(logKey(b), []);
const addLog = (b: Biz, e: LogEntry) => { try { localStorage.setItem(logKey(b), JSON.stringify([e, ...getLog(b)].slice(0, 15))); } catch { /* التخزين ممنوع */ } };

// ---------- مجلد الحفظ (Chrome وEdge على الكمبيوتر) ----------
export const canPickFolder = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('pv-backup', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function kv<T>(key: string, value?: T | null): Promise<T | undefined> {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
    const st = tx.objectStore('kv');
    const r = value === undefined ? st.get(key) : value === null ? st.delete(key) : st.put(value, key);
    r.onsuccess = () => res(r.result as T | undefined); r.onerror = () => rej(r.error);
  });
}
export const getFolder = (b: Biz) => kv<DirHandle>(`dir-${b.id}`).then((d) => d || null).catch(() => null);
export async function pickFolder(b: Biz) {
  const dir = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({ id: 'pv-backup', mode: 'readwrite' });
  await kv(`dir-${b.id}`, dir);
  return dir;
}
export const forgetFolder = (b: Biz) => kv(`dir-${b.id}`, null).catch(() => undefined);

function stamp(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}_${p.hour}-${p.minute}`;
}

/** يجلب النسخة من الخادم ويحفظها */
export async function makeBackup(b: Biz, { auto = false, interactive = true } = {}) {
  const { data, error } = await sb.rpc('backup_export', { p_cafe: b.id });
  if (error) throw error;
  const name = `primeview-${b.slug}-${stamp()}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  let where = 'التنزيلات', saved = false;
  const dir = canPickFolder ? await getFolder(b) : null;
  if (dir) {
    try {
      let perm = await dir.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && interactive) perm = await dir.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable(); await w.write(blob); await w.close();
        saved = true; where = `المجلد «${dir.name}»`;
      }
    } catch { /* نرجع إلى التنزيل */ }
  }
  if (!saved) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const tables = ((data as { tables?: Record<string, unknown> }).tables) || {};
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])) as Record<string, number>;
  addLog(b, { at: new Date().toISOString(), name, size: blob.size, where, auto });
  return { name, size: blob.size, where, counts, blob };
}

/** موعد النسخة التلقائية المستحقة (Date) أو null */
export function nextDue(b: Biz, now = new Date()) {
  const plan = getPlan(b);
  if (plan.mode === 'off') return null;
  const last = getLog(b).find((x) => x.auto)?.at;
  const [h, m] = String(plan.time || '23:30').split(':').map(Number);
  const due = new Date(now); due.setHours(h, m, 0, 0);
  if (due > now) due.setDate(due.getDate() - 1);
  if (plan.mode === 'weekly') while (due.getDay() !== Number(plan.day)) due.setDate(due.getDate() - 1);
  if (plan.since && due < new Date(plan.since)) return null;   // لا نسخة فورية لحظة تفعيل الخطة
  return !last || new Date(last) < due ? due : null;
}

/** يُستدعى عند فتح التطبيق على جهاز المالك: ينفّذ النسخة إذا حان موعدها */
let running = false;
export async function runDueBackup(b: Biz, notify?: (msg: string) => void) {
  if (running || b.role !== 'owner' || !navigator.onLine || !nextDue(b)) return;
  running = true;
  try {
    const r = await makeBackup(b, { auto: true, interactive: false });
    notify?.(`حُفظت النسخة الاحتياطية التلقائية في ${r.where}`);
  } catch { /* نحاول في المرة القادمة */ } finally { running = false; }
}
