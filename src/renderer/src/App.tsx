import { useEffect } from "react";
import { OverlayRoot } from "./components/Overlay";
import { Sidebar } from "./components/Sidebar";
import { StartPage } from "./components/StartPage";
import { Settings } from "./components/Settings";
import { Onboarding } from "./components/Onboarding";
import { act, StateContext, useApp, useCairnState, useThemeVars } from "./use-cairn";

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
  const { view, setup, activeTabId, platform } = useApp();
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
          {view === "settings" ? <Settings /> : !activeTabId ? <StartPage /> : <div className="h-full bg-surface" />}
        </main>
      </div>
    </div>
  );
}
