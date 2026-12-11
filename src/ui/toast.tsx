// التنبيهات القصيرة: اثنان على الشاشة كحد أقصى
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

interface Toast { id: number; text: string; bad: boolean; out?: boolean }
const Ctx = createContext<(text: string, bad?: boolean) => void>(() => {});
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, bad = false) => {
    const id = ++seq;
    setList((l) => [...l.slice(-1), { id, text, bad }]);
    const life = bad ? 6000 : 3500;
    // نُعلِّم التنبيه بالخروج قبل حذفه بقليل ليختفي بنعومة
    setTimeout(() => setList((l) => l.map((t) => (t.id === id ? { ...t, out: true } : t))), life - 220);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), life);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {list.map((t) => <div key={t.id} className={`toast${t.bad ? ' is-bad' : ''}${t.out ? ' is-out' : ''}`} role={t.bad ? 'alert' : 'status'}>{t.text}</div>)}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
