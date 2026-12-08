import { useReducedMotion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "lenis/dist/lenis.css";
import { ReactLenis, useLenis } from "lenis/react";
import type { MouseEvent } from "react";

gsap.registerPlugin(ScrollTrigger);

/** Lenis drives its own frame loop; ScrollTrigger just re-reads the position on every Lenis scroll. */
function SyncScrollTrigger() {
  useLenis(() => ScrollTrigger.update());
  return null;
}

/** Smooth wheel scrolling for the page. With reduced motion it isn't mounted at all: plain native scrolling. */
export function SmoothScroll() {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <ReactLenis root options={{ lerp: 0.12, allowNestedScroll: true }}>
      <SyncScrollTrigger />
    </ReactLenis>
  );
}

/** For in-page links: glide to the section when Lenis is running, otherwise let the browser jump. */
export function useSectionLink() {
  const lenis = useLenis();
  return (e: MouseEvent<HTMLAnchorElement>) => {
    const hash = e.currentTarget.hash;
    if (!lenis || !hash) return;
    e.preventDefault();
    lenis.scrollTo(hash);
    history.pushState(null, "", hash);
  };
}
