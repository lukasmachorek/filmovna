import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Nastavení iOS › Přístupnost › Pohyb › Omezit pohyb. */
export function useOmezitPohyb() {
  const [value, setValue] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => alive && setValue(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setValue);
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return value;
}

/** Hledání bez ohledu na velikost písmen a diakritiku. */
export const bezDiakritiky = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const shoda = (q, ...texts) => {
  const needle = bezDiakritiky(q).trim();
  return !needle || texts.some(t => bezDiakritiky(t).includes(needle));
};
