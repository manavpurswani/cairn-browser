/**
 * Cairn's motion, in one place. Everything moves with transform and opacity only, settles in
 * under 300 ms, and eases out. MotionConfig (main.tsx) turns movement into plain fades when the
 * system asks for reduced motion. Keyboard actions don't animate at all.
 */
import type { Transition } from "framer-motion";

/** Things arriving or leaving: quick, with a soft landing and no bounce. */
export const SPRING: Transition = { type: "spring", stiffness: 520, damping: 42, mass: 0.8 };
/** Larger surfaces (a space's whole list, the command bar): a touch slower. */
export const SPRING_SOFT: Transition = { type: "spring", stiffness: 380, damping: 36, mass: 0.9 };
/** Ease-out for fades and things leaving. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const FADE: Transition = { duration: 0.18, ease: EASE_OUT };
/** A page snapshot sliding away (swipes, space switches). */
export const SLIDE: Transition = { duration: 0.26, ease: [0.32, 0.72, 0, 1] };

/** Popovers and menus: grow from where they open, shrink back when they close. */
export const POP = {
  initial: { opacity: 0, scale: 0.96, y: -4 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: -2, transition: { duration: 0.12, ease: EASE_OUT } },
  transition: SPRING,
};
