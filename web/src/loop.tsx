import { useInView, useReducedMotion } from "framer-motion";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** One page-wide pause switch for every looping demo (WCAG 2.2.2). */
export const PausedContext = createContext<{ paused: boolean; toggle: () => void }>({ paused: false, toggle: () => undefined });

/**
 * Steps through a demo's frames while it's on screen. Durations are how long each step holds.
 * Paused or off screen: holds where it is. Reduced motion: shows the last (finished) step.
 */
export function useLoop(durations: number[]): { ref: RefObject<HTMLDivElement | null>; step: number; still: boolean } {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = useReducedMotion();
  const { paused } = useContext(PausedContext);
  const [step, setStep] = useState(0);
  const still = Boolean(reduced);
  useEffect(() => {
    if (still || paused || !inView) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % durations.length), durations[step]);
    return () => clearTimeout(t);
  }, [step, still, paused, inView, durations]);
  return { ref, step: still ? durations.length - 1 : step, still };
}

/** Types `text` out over the course of a step: returns how much is visible. */
export function useTyped(text: string, active: boolean, still: boolean, perChar = 55): string {
  const [n, setN] = useState(still ? text.length : 0);
  useEffect(() => {
    if (still) return setN(text.length);
    if (!active) return setN(0);
    setN(0);
    let i = 0;
    const t = setInterval(() => {
      i++;
      setN(i);
      if (i >= text.length) clearInterval(t);
    }, perChar);
    return () => clearInterval(t);
  }, [active, still, text, perChar]);
  return text.slice(0, n);
}
