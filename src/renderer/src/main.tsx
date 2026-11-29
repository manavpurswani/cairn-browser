import { createRoot } from "react-dom/client";
import { LazyMotion, domAnimation } from "framer-motion";
import { App } from "./App";
import "./index.css";

createRoot(document.getElementById("root") as HTMLElement).render(
  <LazyMotion features={domAnimation} strict>
    <App />
  </LazyMotion>,
);
