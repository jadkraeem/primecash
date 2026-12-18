// =========================================================
// التقريب للأعلى بخطوة المحل (5 أو 10) — نفس حساب القاعدة (pv_0095 + pv_0097).
// القاعدة هي المعتمدة؛ هذا للمعاينة في نوافذ الدفع وتعديل الطلب.
// =========================================================
import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { roundStep, setRoundStep } from './format';

/** خصم النسبة بحيث يصير الإجمالي بعده مقرَّباً للأعلى (ولا يتجاوز المبلغ قبل الخصم) */
export const cutUp = (base: number, pct: number, step: number) =>
  pct > 0 ? base - Math.min(base, Math.ceil(Number(((base - Math.round((base * pct) / 100)) / step).toFixed(6))) * step) : 0;

/** خطوة تقريب المحل (تُقرأ من القاعدة مرة لكل شاشة) */
export function useRoundStep(cafe: string): number {
  const [step, setStep] = useState(roundStep());
  useEffect(() => {
    let alive = true;
    sb.rpc('price_round_step', { p_cafe: cafe }).then(({ data, error }) => {
      if (!alive || error || !data) return;
      setRoundStep(data); setStep(roundStep());
    });
    return () => { alive = false; };
  }, [cafe]);
  return step;
}
