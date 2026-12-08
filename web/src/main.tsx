import { LazyMotion, domMax } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SmoothScroll } from "./smooth-scroll";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LazyMotion features={domMax} strict>
      <SmoothScroll />
      <App />
    </LazyMotion>
  </StrictMode>,
);
