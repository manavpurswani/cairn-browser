import { useEffect } from "react";
import { OverlayRoot } from "./components/Overlay";
import { Sidebar } from "./components/Sidebar";
import { StartPage } from "./components/StartPage";
import { Settings } from "./components/Settings";
import { Onboarding } from "./components/Onboarding";
import { act, hostOf, StateContext, useApp, useCairnState, useThemeVars, useT } from "./use-cairn";
import { RotateCw } from "lucide-react";

export function App() {
  const state = useCairnState();
  useThemeVars(state);
  const overlay = window.cairn.surface === "overlay";
  useEffect(() => {
    document.body.classList.toggle("overlay", overlay);
  }, [overlay]);
  if (!state) return null;
  return <StateContext.Provider value={state}>{overlay ? <OverlayRoot /> : <Chrome />}</StateContext.Provider>;
}

/** The window behind the pages: sidebar, and the frame the active page sits in. */
function Chrome() {
  const { view, setup, activeTabId, platform, live, paneRects } = useApp();
  const activePane = paneRects.find((p) => p.id === activeTabId);
  if (view === "onboarding") return <Onboarding />;
  const right = setup.layout.sidebar === "right";
  const compact = setup.layout.compact;
  const topStrip = platform === "darwin" && right && !compact;
  return (
    <div className={`relative flex h-full ${right ? "flex-row-reverse" : ""}`}>
      {compact ? (
        <div className={`drag absolute top-0 bottom-0 z-10 w-2 ${right ? "right-0" : "left-0"}`} onMouseEnter={() => void act({ type: "peekSidebar" })} />
      ) : (
        <Sidebar />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {topStrip && <div className="drag h-8 shrink-0" />}
        <main className={`relative min-h-0 flex-1 overflow-hidden rounded-c bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.08)] ring-1 ring-line ${topStrip ? "mt-0" : "mt-2"} mb-2 ${compact ? "mx-2" : right ? "ml-2" : "mr-2"}`}>
          {view === "settings" ? <Settings /> : !activeTabId ? <StartPage /> : live[activeTabId]?.crashed ? <Crashed /> : <div className="h-full bg-surface" />}
        </main>
      </div>
      {/* Split view: a ring in the gap around the pane you're working in. */}
      {activePane && (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-[calc(var(--r)+3px)] ring-2 ring-accent"
          style={{ left: activePane.rect.x - 3, top: activePane.rect.y - 3, width: activePane.rect.width + 6, height: activePane.rect.height + 6 }}
        />
      )}
    </div>
  );
}

/** Shown in place of a page whose process died. */
function Crashed() {
  const { activeTabId, live } = useApp();
  const t = useT();
  const tab = activeTabId ? live[activeTabId] : undefined;
  return (
    <div className="grid h-full place-items-center bg-surface p-8 text-center">
      <div className="max-w-sm">
        <p className="font-display text-[22px] font-semibold tracking-[-0.01em]">{t("crash.title")}</p>
        <p className="mt-2 text-[14px] text-ink-2">{t("crash.body", { site: tab ? hostOf(tab.url) : "" })}</p>
        <button type="button" onClick={() => void act({ type: "nav", op: "reload" })} className="press mt-5 inline-flex h-9 items-center gap-2 rounded-[10px] bg-accent px-4 text-[13px] font-semibold text-on-accent">
          <RotateCw size={14} aria-hidden /> {t("crash.reload")}
        </button>
      </div>
    </div>
  );
}
