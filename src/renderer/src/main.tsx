import { createRoot } from "react-dom/client";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { App } from "./App";
import "./index.css";

// domMax: layout animations (the space switcher's sliding highlight, tab rows making room).
// reducedMotion "user": with the system's Reduce Motion on, movement becomes a plain fade.
createRoot(document.getElementById("root") as HTMLElement).render(
  <LazyMotion features={domMax} strict>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </LazyMotion>,
);
