import { createContext, useContext, useEffect, useState } from "react";
import type { AppState } from "../../shared/state";
import { translate } from "../../shared/i18n";
import type { MessageKey } from "../../shared/i18n";

export function useCairnState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    let alive = true;
    void window.cairn.getState().then((s) => alive && s && setState(s));
    const off = window.cairn.onState((s) => setState(s));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}

export const StateContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(StateContext);
  if (!state) throw new Error("useApp outside StateContext");
  return state;
}

export function useT(): (key: MessageKey, vars?: Record<string, string | number>) => string {
  const { prefs } = useApp();
  return (key, vars) => translate(prefs.lang, key, vars);
}

export const act = (...args: Parameters<typeof window.cairn.act>) => window.cairn.act(...args);

/** Applies the Setup's theme and the current space's tint as CSS variables. */
export function useThemeVars(state: AppState | null): void {
  useEffect(() => {
    if (!state) return;
    const root = document.documentElement;
    const space = state.library.spaces.find((s) => s.id === state.library.activeSpaceId) ?? state.library.spaces[0];
    const { theme } = state.setup;
    root.style.setProperty("--accent", theme.accent);
    root.style.setProperty("--tint", space?.tint ?? theme.accent);
    root.style.setProperty("--r", { square: "4px", soft: "10px", round: "16px" }[theme.radius]);
    root.style.setProperty("--row", { compact: "28px", comfortable: "32px", large: "40px" }[theme.density]);
    root.style.setProperty("--ui-size", theme.density === "large" ? "15px" : "13px");
    root.dataset.contrast = theme.contrast;
    root.style.setProperty(
      "--ui-font",
      {
        system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
        rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif',
        mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
      }[theme.font],
    );
    root.style.setProperty("--on-accent", inkOn(theme.accent));
    root.lang = state.prefs.lang;
    root.dataset.theme = state.dark ? "dark" : "light";
  }, [state]);
}

export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2] > 0.45 ? "#1a1d21" : "#ffffff";
}

/** The name a site goes by: "wikipedia" for en.wikipedia.org, "bbc" for www.bbc.co.uk. */
export function siteName(url: string): string {
  const labels = hostOf(url).split(".");
  if (labels.length < 2) return labels[0] ?? "";
  const second = labels[labels.length - 2];
  return labels.length > 2 && second.length <= 3 && labels[labels.length - 1].length === 2 ? labels[labels.length - 3] : second;
}

export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") || u.protocol.replace(":", "");
  } catch {
    return url;
  }
}
