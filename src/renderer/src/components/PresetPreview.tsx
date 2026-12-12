import type { Setup } from "../../../shared/setup";

/**
 * A small drawing of what a preset actually configures: which side the
 * sidebar sits on, whether it hides, favorites as a grid or list, corners,
 * density and light or dark. Built from the preset's own values.
 */
export function PresetPreview({ setup, small = false }: { setup: Setup; small?: boolean }) {
  const { layout, theme } = setup;
  const dark = theme.mode === "dark";
  const r = { square: 2, soft: 5, round: 8 }[theme.radius];
  const ink = dark ? "rgba(241,236,228," : "rgba(31,29,26,";
  const ground = dark ? "#1e2228" : "#f8f9fa";
  const chrome = `color-mix(in oklab, ${theme.accent} ${dark ? 18 : 14}%, ${dark ? "#15181c" : "#eef0f2"})`;
  const rows = theme.density === "compact" ? 6 : 4;
  const sidebar = (
    <div className="flex w-[38%] flex-col gap-[5px] p-[6px]" style={{ background: chrome }}>
      {layout.favorites === "grid" && (
        <div className="grid grid-cols-3 gap-[3px]">
          {[0, 1, 2].map((i) => <div key={i} className="h-[10px]" style={{ borderRadius: r / 2, background: `${ink}0.12)` }} />)}
        </div>
      )}
      {layout.favorites === "list" && [0, 1].map((i) => <div key={i} className="h-[5px] w-3/4" style={{ borderRadius: 2, background: `${ink}0.18)` }} />)}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-[5px]" style={{ borderRadius: 2, width: `${85 - i * 9}%`, background: i === 0 ? theme.accent : `${ink}0.18)` }} />
      ))}
    </div>
  );
  return (
    <div className={`flex ${small ? "h-[52px]" : "h-[84px]"} overflow-hidden ring-1 ring-line`} style={{ borderRadius: r + 3, background: chrome, flexDirection: layout.sidebar === "right" ? "row-reverse" : "row" }} aria-hidden>
      {layout.compact ? <div className="w-[4px]" style={{ background: `${ink}0.2)` }} /> : sidebar}
      <div className="m-[5px] flex-1 p-[6px]" style={{ background: ground, borderRadius: r }}>
        <div className="h-[6px] w-1/2" style={{ borderRadius: 2, background: `${ink}0.22)`, fontFamily: theme.font }} />
        <div className="mt-[5px] h-[4px] w-4/5" style={{ borderRadius: 2, background: `${ink}0.12)` }} />
        <div className="mt-[3px] h-[4px] w-3/5" style={{ borderRadius: 2, background: `${ink}0.12)` }} />
      </div>
    </div>
  );
}
