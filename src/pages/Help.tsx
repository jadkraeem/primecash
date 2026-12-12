// =========================================================
// «المساعدة»: تعليمات كل أداة حسب دور الشخص مع بحث، و«المساعد الذكي» لمن لديه الوحدة ai.
// المساعد على Cloudflare Workers AI (مجلد worker/): يتحقق من الجلسة والاشتراك والحد اليومي، ويقرأ الأرقام بصلاحيات الشخص نفسه.
// /help?t=<أداة> يفتح تعليماتها مباشرة.
// =========================================================
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Search, Send, Sparkles } from 'lucide-react';
import { ASSISTANT_URL } from '../lib/config';
import { sb } from '../lib/supabase';
import { fmtNum } from '../lib/format';
import { HELP, helpFor } from '../lib/help-content';
import { toolsFor } from '../lib/tools';
import { useBusiness } from '../session/session';
import { PageHead, Seg } from '../ui/kit';

/** **غامق** فقط، والباقي نص عادي */
function Rich({ text }: { text: string }): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((s, i) => <Fragment key={i}>{i % 2 ? <b>{s}</b> : s}</Fragment>);
}

export default function Help() {
  const { business } = useBusiness();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'guide' | 'ai'>('guide');
  return (
    <div>
      <PageHead title="المساعدة" sub="تعليمات كل أداة حسب دورك." />
      {business.modules.ai && <div className="filters"><Seg label="نوع المساعدة" value={tab} onChange={setTab} options={[['guide', 'التعليمات'], ['ai', 'المساعد الذكي']]} /></div>}
      {tab === 'ai' ? <Chat tool={params.get('t') || 'home'} /> : <Guide first={params.get('t') || 'home'} />}
    </div>
  );
}

function Guide({ first }: { first: string }) {
  const { business, profile } = useBusiness();
  const tools = useMemo(() => toolsFor(business, profile).filter((t) => HELP[t.id]), [business, profile]);
  const ids = useMemo(() => ['home', ...tools.map((t) => t.id)], [tools]);
  const [cur, setCur] = useState(ids.includes(first) ? first : 'home');
  const [q, setQ] = useState('');
  const word = q.trim();
  const label = (id: string) => (id === 'home' ? HELP.home.title : tools.find((t) => t.id === id)!.label(profile));
  const sets = (word ? ids : [cur]).map((id) => {
    const h = helpFor(id, business.role, profile.kind)!;
    return { id, h, items: h.items.filter((i) => !word || `${i.q} ${i.steps.join(' ')}`.includes(word)) };
  }).filter((s) => s.items.length);
  return (
    <>
      <div className="filters"><label className="search"><Search size={16} /><input className="input" type="search" placeholder="ابحث في التعليمات" aria-label="ابحث في التعليمات" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
      {!word && <div className="chips help-tabs">{ids.map((id) => <button key={id} type="button" className={`chip${id === cur ? ' is-on' : ''}`} aria-pressed={id === cur} onClick={() => setCur(id)}>{label(id)}</button>)}</div>}
      {!sets.length && <p className="empty">لم نجد نتائج. جرّب كلمة أخرى.</p>}
      {sets.map(({ id, h, items }) => (
        <section key={id} className="help-set">
          {word ? <h3>{label(id)}</h3> : <p className="muted">{h.intro}</p>}
          {items.map((i, n) => (
            <details key={`${id}-${i.q}`} className="more help-item" open={!word && n === 0}>
              <summary>{i.q}</summary>
              <ol>{i.steps.map((s) => <li key={s}><Rich text={s} /></li>)}</ol>
            </details>
          ))}
        </section>
      ))}
    </>
  );
}

interface Msg { role: 'user' | 'assistant'; text: string; err?: boolean }
function Chat({ tool }: { tool: string }) {
  const { business } = useBusiness();
  const KEY = `pv-ai-${business.id}`;
  const [list, setList] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; } });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
    try { sessionStorage.setItem(KEY, JSON.stringify(list.slice(-30))); } catch { /* نكمل دون حفظ */ }
  }, [list, busy, KEY]);

  async function ask(e?: FormEvent) {
    e?.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...list, { role: 'user', text: q }];
    setList(next); setText(''); setBusy(true);
    let reply: Msg;
    try {
      const { data: { session } } = await sb.auth.getSession();
      const res = await fetch(ASSISTANT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token || ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ cafe: business.id, tool, messages: next.filter((m) => !m.err).slice(-12).map(({ role, text: t }) => ({ role, text: t })) }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.reply) throw new Error(out?.error || 'المساعد غير متاح الآن. حاول بعد قليل.');
      reply = { role: 'assistant', text: String(out.reply).replace(/[\p{Extended_Pictographic}️‍]/gu, '') };
      if (typeof out.left === 'number') setLeft(out.left);
    } catch (ex) {
      const m = (ex as Error).message;
      reply = { role: 'assistant', err: true, text: /[؀-ۿ]/.test(m) ? m : 'تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.' };
    }
    setList((l) => [...l, reply]); setBusy(false);
  }

  return (
    <section className="card chat">
      <div ref={box} className="chat-list" aria-live="polite">
        {!list.length && <div className="state"><span className="state-ico"><Sparkles size={24} /></span><h3>اسأل المساعد</h3><p>عن استعمال البرنامج («كيف أغلق الوردية؟») أو عن أرقام نشاطك («كم بعنا اليوم؟»). يجيبك حسب صلاحياتك، ولا ينفّذ أي عملية.</p></div>}
        {list.map((m, i) => <div key={i} className={`msg ${m.role === 'user' ? 'is-me' : ''}${m.err ? ' is-bad' : ''}`}><Rich text={m.text} /></div>)}
        {busy && <div className="msg muted">جارٍ التفكير…</div>}
      </div>
      <form className="chat-form" onSubmit={ask}>
        <textarea className="input textarea" rows={2} maxLength={1500} placeholder="اكتب سؤالك" aria-label="سؤالك للمساعد" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(); } }} />
        <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()}><Send size={16} /> إرسال</button>
      </form>
      <p className="muted small chat-foot">{left !== null && <span>بقي لك اليوم {fmtNum(left)} سؤال</span>}{list.length > 0 && !busy && <button className="link-btn" type="button" onClick={() => setList([])}>محادثة جديدة</button>}</p>
    </section>
  );
}
