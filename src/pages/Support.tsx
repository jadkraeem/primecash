// =========================================================
// «خدمة العملاء»: محادثة مع Claude، مساعد برايم فيو الذكي، للمالك والمدير.
// الخادم في مجلد worker-support/ (Cloudflare + Claude): يجيب، ويحفظ المحادثة (support_send)،
// وعند انتهائها يكتب ملخصها فيصل إلى مدير برايم فيو بإشعار فوري (pv_0076).
// تنتهي المحادثة بزر «إنهاء المحادثة»، أو بمغادرة الصفحة، أو بعد 15 دقيقة دون رسائل.
// =========================================================
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CircleCheck, Headset, MessageCircle, Send } from 'lucide-react';
import { SUPPORT_URL, SUPPORT_WHATSAPP } from '../lib/config';
import { sb } from '../lib/supabase';
import { useBusiness } from '../session/session';
import { PageHead } from '../ui/kit';

interface Msg { role: 'user' | 'assistant'; text: string; err?: boolean }
const IDLE_MS = 15 * 60 * 1000;

// روابط موثوقة فقط تصبح قابلة للضغط (موقع برايم فيو وبرايم كاش وواتساب وحسابات الشركة)
const SAFE_LINK = /^https:\/\/(jadkraeem\.github\.io\/(primecash|primeview)\/|wa\.me\/|(www\.)?instagram\.com\/primeview_sy|(www\.)?facebook\.com\/share\/)/;
function Links({ text }: { text: string }): ReactNode {
  return text.split(/(https:\/\/[^\s)،»]+)/g).map((s, i) => {
    const url = s.replace(/[.,،:;!?]+$/, '');
    if (i % 2 && SAFE_LINK.test(url)) return <Fragment key={i}><a className="chat-link" href={url} target="_blank" rel="noopener noreferrer">{url}</a>{s.slice(url.length)}</Fragment>;
    return <Fragment key={i}>{s}</Fragment>;
  });
}
/** **غامق** وروابط موثوقة فقط، والباقي نص عادي */
function Rich({ text }: { text: string }): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((s, i) => <Fragment key={i}>{i % 2 ? <b>{s}</b> : <Links text={s} />}</Fragment>);
}
async function token() { const { data: { session } } = await sb.auth.getSession(); return session?.access_token || ''; }
async function call(path: string, body: unknown, keepalive = false) {
  let res: Response;
  try {
    res = await fetch(`${SUPPORT_URL}${path}`, {
      method: 'POST', keepalive,
      headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch { throw new Error('تعذّر الاتصال بخدمة العملاء. تأكد من الإنترنت ثم حدّث الصفحة.'); }
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new Error(out?.error || 'تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.');
  return out;
}

export default function Support() {
  const { business } = useBusiness();
  const [list, setList] = useState<Msg[]>([]);
  const [chat, setChat] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState('');
  const [ended, setEnded] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chatRef = useRef<string | null>(null);
  const idle = useRef(0);
  chatRef.current = chat;

  // بداية: محادثة جارية تُستكمل، وأي محادثة قديمة لم تُغلق تُلخَّص الآن
  useEffect(() => {
    let off = false;
    call('/begin', { cafe: business.id }).then((ctx) => {
      if (off) return;
      for (const id of (ctx?.stale || []) as string[]) call('/end', { chat: id }).catch(() => {});
      if (ctx?.chat?.id) {
        setChat(ctx.chat.id);
        setList((ctx.chat.messages || []).map((m: { r: string; t: string }) => ({ role: m.r === 'u' ? 'user' : 'assistant', text: m.t })));
      }
      setReady(true);
    }).catch((e) => { if (!off) { setFatal((e as Error).message); setReady(true); } });
    return () => { off = true; };
  }, [business.id]);

  const end = useCallback((keepalive = false) => {
    const id = chatRef.current;
    if (!id) return Promise.resolve();
    chatRef.current = null;
    return call('/end', { chat: id }, keepalive).catch(() => {});
  }, []);

  // مغادرة الصفحة أو إغلاق التطبيق تنهي المحادثة، فيصل ملخصها فوراً
  useEffect(() => {
    const onHide = () => { end(true); };
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); window.clearTimeout(idle.current); end(true); };
  }, [end]);

  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); }, [list, busy]);

  function armIdle() {
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => { if (chatRef.current) { end(); setChat(null); setEnded(true); } }, IDLE_MS);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...list, { role: 'user', text: q }];
    setList(next); setText(''); setBusy(true); setEnded(false);
    let reply: Msg;
    try {
      const out = await call('/chat', { cafe: business.id, chat, messages: next.filter((m) => !m.err).slice(-30).map(({ role, text: t }) => ({ role, text: t })) });
      reply = { role: 'assistant', text: String(out.reply).replace(/[\p{Extended_Pictographic}️‍]/gu, '') };
      if (out.chat) setChat(out.chat);
      armIdle();
    } catch (ex) {
      const m = (ex as Error).message;
      reply = { role: 'assistant', err: true, text: /[؀-ۿ]/.test(m) ? m : 'تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.' };
    }
    setList((l) => [...l, reply]); setBusy(false);
  }

  async function finish() {
    setBusy(true);
    window.clearTimeout(idle.current);
    await end();
    setChat(null); setList([]); setEnded(true); setBusy(false);
  }

  const wa = `https://wa.me/${SUPPORT_WHATSAPP}`;
  return (
    <div>
      <PageHead title="خدمة العملاء" sub="فريق برايم فيو معك على مدار الساعة. يرد عليك Claude، مساعد برايم فيو الذكي، ويصل ملخص كل محادثة إلى الفريق ليتابع ما يلزم." />
      <section className="card chat sup-chat">
        <div ref={box} className="chat-list" aria-live="polite">
          {!list.length && (
            <div className="state">
              <span className="state-ico">{ended ? <CircleCheck size={24} /> : <Headset size={24} />}</span>
              {ended
                ? <><h3>انتهت المحادثة</h3><p>وصل ملخصها إلى فريق برايم فيو، وسيتابع ما يحتاج متابعة. يمكنك بدء محادثة جديدة في أي وقت.</p></>
                : <><h3>كيف نساعدك؟</h3><p>اسأل عن استعمال البرنامج، أو اشتراكك وتاريخ انتهائه، أو الباقات والإضافات وأسعارها، أو اكتب أي مشكلة تواجهك.</p></>}
            </div>
          )}
          {list.map((m, i) => <div key={i} className={`msg ${m.role === 'user' ? 'is-me' : ''}${m.err ? ' is-bad' : ''}`}><Rich text={m.text} /></div>)}
          {busy && <div className="msg muted">جارٍ كتابة الرد…</div>}
        </div>
        {fatal ? <p className="form-error" role="alert">{fatal}</p> : (
          <form className="chat-form" onSubmit={send}>
            <textarea className="input textarea" rows={2} maxLength={2000} placeholder="اكتب رسالتك" aria-label="رسالتك لخدمة العملاء" value={text} disabled={!ready}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            <button className="btn btn-primary" type="submit" disabled={busy || !ready || !text.trim()}><Send size={16} /> إرسال</button>
          </form>
        )}
        <p className="muted small chat-foot">
          <a className="link-btn" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> واتساب برايم فيو</a>
          {chat && list.length > 0 && !busy && <button className="btn btn-sm" type="button" onClick={finish}><CircleCheck size={15} /> إنهاء المحادثة</button>}
        </p>
      </section>
    </div>
  );
}
