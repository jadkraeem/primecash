// =========================================================
// النوافذ المنبثقة: نافذة عامة (Modal)، وسؤال التأكيد، وطلب السبب.
// confirm وreason تُستدعى من أي شاشة وتعيد Promise بالجواب.
// =========================================================
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** النوافذ المفتوحة بترتيب فتحها: Esc يغلق العليا فقط، والصفحة تبقى مقفلة حتى تُغلق كلها */
const stack: symbol[] = [];

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // الإغلاق من المستخدم (X أو Esc أو الخلفية) ينتظر حركة الخروج القصيرة ثم يُغلق
  const [closing, setClosing] = useState(false);
  const closeRef = useRef(onClose);
  const leaving = useRef(false);
  // ما كان عليه التركيز قبل فتح النافذة (يُقرأ عند أول رسم، قبل autoFocus)
  const prev = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const dismiss = useCallback(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { closeRef.current(); return; }
    if (leaving.current) return;
    leaving.current = true;
    setClosing(true);
    setTimeout(() => closeRef.current(), 180);
  }, []);
  useEffect(() => {
    const id = Symbol('modal'), back = prev.current;
    stack.push(id);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && stack[stack.length - 1] === id) dismiss(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    // أول حقل يأخذ التركيز (إلا إن كان عنصر داخل النافذة قد أخذه بـ autoFocus)
    const first = box.current?.querySelector<HTMLElement>('input:not([disabled]), select, textarea, button[type=submit]');
    if (!box.current?.contains(document.activeElement)) (first || box.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(id), 1);
      if (!stack.length) document.body.classList.remove('modal-open');
      back?.focus?.();
    };
  }, [dismiss]);
  return (
    <div className={`modal-back${closing ? ' is-closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) dismiss(); }}>
      <div ref={box} className={`modal${wide ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn icon-btn-sm" type="button" onClick={dismiss} aria-label="إغلاق"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

interface ConfirmOpts { ok?: string; danger?: boolean }
interface ReasonOpts { label?: string; ok?: string; note?: string; danger?: boolean; optional?: boolean; placeholder?: string }
type Pending =
  | { kind: 'confirm'; text: string; opts: ConfirmOpts; resolve: (v: boolean) => void }
  | { kind: 'reason'; title: string; opts: ReasonOpts; resolve: (v: string | null) => void };

interface DialogApi {
  confirm: (text: string, opts?: ConfirmOpts) => Promise<boolean>;
  reason: (title: string, opts?: ReasonOpts) => Promise<string | null>;
}
const Ctx = createContext<DialogApi | null>(null);

function ReasonForm({ p, done }: { p: Extract<Pending, { kind: 'reason' }>; done: (v: string | null) => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = v.trim();
    if (!p.opts.optional && t.length < 3) { setErr('اكتب السبب (3 أحرف على الأقل).'); return; }
    done(t);
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      {p.opts.note && <p className="banner is-warn">{p.opts.note}</p>}
      <label className="field"><span>{p.opts.label || 'السبب'}{p.opts.optional ? ' (اختياري)' : ''}</span>
        <input className="input" maxLength={200} value={v} onChange={(e) => setV(e.target.value)} placeholder={p.opts.placeholder || 'مثلاً: خطأ في المبلغ'} /></label>
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="row row-start">
        <button className={`btn ${p.opts.danger ? 'btn-danger' : 'btn-primary'}`} type="submit">{p.opts.ok || 'إرسال للموافقة'}</button>
        <button className="btn btn-ghost" type="button" onClick={() => done(null)}>رجوع</button>
      </div>
    </form>
  );
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [p, setP] = useState<Pending | null>(null);
  const confirm = useCallback((text: string, opts: ConfirmOpts = {}) => new Promise<boolean>((resolve) => setP({ kind: 'confirm', text, opts, resolve })), []);
  const reason = useCallback((title: string, opts: ReasonOpts = {}) => new Promise<string | null>((resolve) => setP({ kind: 'reason', title, opts, resolve })), []);
  const close = useCallback(() => {
    setP((cur) => { if (cur) { if (cur.kind === 'confirm') cur.resolve(false); else cur.resolve(null); } return null; });
  }, []);
  return (
    <Ctx.Provider value={{ confirm, reason }}>
      {children}
      {p?.kind === 'confirm' && (
        <Modal title="تأكيد" onClose={close}>
          <p className="modal-text">{p.text}</p>
          <div className="row row-start">
            <button className={`btn ${p.opts.danger === false ? 'btn-primary' : 'btn-danger'}`} type="button" autoFocus={p.opts.danger === false} onClick={() => { p.resolve(true); setP(null); }}>{p.opts.ok || 'تأكيد'}</button>
            <button className="btn btn-ghost" type="button" onClick={close}>إلغاء</button>
          </div>
        </Modal>
      )}
      {p?.kind === 'reason' && (
        <Modal title={p.title} onClose={close}>
          <ReasonForm p={p} done={(v) => { p.resolve(v); setP(null); }} />
        </Modal>
      )}
    </Ctx.Provider>
  );
}

export function useDialogs() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDialogs خارج DialogProvider');
  return v;
}
