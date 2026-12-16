// الشاشة الرئيسية لمشروع خاص (مثل ديلي دوز): زر يفتح المشروع على صفحة دور الموظف
import { useState, type CSSProperties } from 'react';
import { ExternalLink, Users } from 'lucide-react';
import { Link } from 'react-router';
import { mediaUrl } from '../lib/media';
import { openExternal, type External } from '../lib/external';
import { useToast } from './toast';

export function ExternalHome({ name, logo, color, ext, boss = false, locked = false }: {
  name: string; logo: string | null; color: string; ext: External; boss?: boolean; locked?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try { await openExternal(ext); } catch (e) { toast((e as Error).message, true); setBusy(false); }
  }
  return (
    <section className="card ext-home">
      <span className="biz-mark ext-mark" style={{ '--biz': color } as CSSProperties}>{logo ? <img src={mediaUrl(logo)} alt="" /> : [...name.trim()][0]}</span>
      <h2>{name}</h2>
      <p className="muted">أدوات عملك في {name} تُفتح بحسابك هذا، دون رمز أو كلمة مرور أخرى.</p>
      <button className="btn btn-primary" type="button" disabled={busy || locked} onClick={open}><ExternalLink size={18} /> {busy ? 'جارٍ الفتح…' : `فتح ${name}`}</button>
      {boss && <Link className="btn btn-ghost" to="/team"><Users size={16} /> الفريق والدوام</Link>}
    </section>
  );
}
