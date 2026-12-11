// =========================================================
// صوت التنبيه للطلبات والنداءات والموافقات. المتصفح يسمح به بعد أول لمسة للصفحة فقط.
// الاختيار (مفعّل/متوقف) محفوظ لكل جهاز بالمفتاح pv-sound، نفس تطبيق PrimeView.
// =========================================================
import { useEffect, useState } from 'react';

const KEY = 'pv-sound';
let ctx: AudioContext | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const audioReady = () => !!ctx && ctx.state === 'running';
export function unlockAudio() {
  try {
    const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const C = W.AudioContext || W.webkitAudioContext;
    if (!ctx && C) ctx = new C();
    ctx?.resume?.().then(emit, emit);
  } catch { /* لا صوت */ }
  setTimeout(emit, 150);
}
export function toggleSound() {
  if (soundOn() && !audioReady()) { unlockAudio(); return; }
  try { localStorage.setItem(KEY, soundOn() ? 'off' : 'on'); } catch { /* تجاهل */ }
  if (soundOn()) unlockAudio();
  emit();
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { if (soundOn() && !audioReady()) unlockAudio(); }, true);
}
/** حالة الصوت للأزرار: off = متوقف، wait = يحتاج لمسة، on = يعمل */
export function useSound(): 'off' | 'wait' | 'on' {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return !soundOn() ? 'off' : audioReady() ? 'on' : 'wait';
}
export function beep(times = 3) {
  if (!soundOn() || !audioReady() || !ctx) return;
  const now = ctx.currentTime;
  for (let i = 0; i < times; i++) {
    [880, 1320].forEach((f, j) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t = now + i * 0.45 + j * 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(g).connect(ctx!.destination);
      o.start(t); o.stop(t + 0.16);
    });
  }
}
