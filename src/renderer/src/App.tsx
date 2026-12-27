import { useEffect } from "react";
import { OverlayRoot } from "./components/Overlay";
import { NotesPanel } from "./components/Notes";
import { Sidebar } from "./components/Sidebar";
import { StartPage } from "./components/StartPage";
import { Settings } from "./components/Settings";
import { Onboarding } from "./components/Onboarding";
import { act, hostOf, StateContext, useApp, useCairnState, useThemeVars, useT } from "./use-cairn";
import { RotateCw } from "lucide-react";

export function App() {
  const state = useCairnState();
  useThemeVars(state);
  const surface = window.cairn.surface;
  // The overlay and the notebook float over the page: their windows are see-through.
  useEffect(() => {
    document.body.classList.toggle("overlay", surface !== "chrome");
  }, [surface]);
  if (!state) return null;
  return <StateContext.Provider value={state}>{surface === "overlay" ? <OverlayRoot /> : surface === "notes" ? <NotesPanel /> : <Chrome />}</StateContext.Provider>;
}

/** The window behind the pages: sidebar, and the frame the active page sits in. */
function Chrome() {
  const { view, setup, activeTabId, live, paneRects, narrow } = useApp();
  const activePane = paneRects.find((p) => p.id === activeTabId);
  if (view === "onboarding") return <Onboarding />;
  const right = setup.layout.sidebar === "right";
  const compact = setup.layout.compact;
  return (
    <div className={`relative flex h-full ${right ? "flex-row-reverse" : ""}`}>
      {compact ? (
        <div className={`drag absolute top-0 bottom-0 z-10 w-2 ${right ? "right-0" : "left-0"}`} onMouseEnter={() => void act({ type: "peekSidebar" })} />
      ) : (
        <Sidebar rail={narrow} />
      )}
      {/* The page fills the rest of the window, flush against the sidebar's edge. */}
      <main className={`relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface ${compact ? (right ? "mr-2" : "ml-2") : ""}`}>
        {view === "settings" ? <Settings /> : !activeTabId ? <StartPage /> : live[activeTabId]?.crashed ? <Crashed /> : <div className="h-full bg-surface" />}
      </main>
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
