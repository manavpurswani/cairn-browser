import type { CairnBridge } from "../../shared/state";

declare global {
  interface Window {
    cairn: CairnBridge;
  }
}

export {};
