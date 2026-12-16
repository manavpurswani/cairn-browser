import type { Setup } from "../../../shared/setup";

/**
 * A small drawing of what a preset actually configures: which side the
 * sidebar sits on, whether it hides, favorites as a dock or list, corners,
 * density and light or dark. Built from the preset's own values.
 */
export function PresetPreview({ setup, small = false }: { setup: Setup; small?: boolean }) {
  const { layout, theme } = setup;
  const dark = theme.mode === "dark";
  const r = { square: 2, soft: 5, round: 8 }[theme.radius];
  const ink = dark ? "rgba(241,236,228," : "rgba(31,29,26,";
  const ground = dark ? "#1e2228" : "#f8f9fa";
  const chrome = dark ? "#181716" : "#efedea";
  const rail = dark ? "#121110" : "#e6e4e1";
  const rows = theme.density === "compact" ? 6 : 4;
  const right = layout.sidebar === "right";
  // The sidebar as it is: a rail of space squares on the outer edge, the list beside it, and
  // favorites as a dock along the bottom (or a list at the top).
  const sidebar = (
    <div className="flex w-[42%]" style={{ background: chrome, flexDirection: right ? "row-reverse" : "row", [right ? "borderLeft" : "borderRight"]: `1px solid ${ink}0.12)` }}>
      <div className="flex w-[12px] flex-col items-center gap-[3px] pt-[6px]" style={{ background: rail }}>
        {[theme.accent, `${ink}0.2)`, `${ink}0.2)`].map((c, i) => <div key={i} className="size-[6px]" style={{ borderRadius: 2, background: c }} />)}
      </div>
      <div className="flex flex-1 flex-col gap-[5px] p-[6px]">
        {layout.favorites === "list" && [0, 1].map((i) => <div key={i} className="h-[5px] w-3/4" style={{ borderRadius: 2, background: `${ink}0.18)` }} />)}
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="h-[5px]" style={{ borderRadius: 2, width: `${85 - i * 9}%`, background: i === 0 ? theme.accent : `${ink}0.18)` }} />
        ))}
        {layout.favorites === "grid" && (
          <div className="mt-auto flex gap-[3px]">
            {[0, 1, 2].map((i) => <div key={i} className="size-[7px]" style={{ borderRadius: r / 2, background: `${ink}0.14)` }} />)}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <div className={`flex ${small ? "h-[52px]" : "h-[84px]"} overflow-hidden ring-1 ring-line`} style={{ borderRadius: r + 3, background: chrome, flexDirection: right ? "row-reverse" : "row" }} aria-hidden>
      {layout.compact ? <div className="w-[4px]" style={{ background: `${ink}0.2)` }} /> : sidebar}
      <div className="flex-1 p-[6px]" style={{ background: ground }}>
        <div className="h-[6px] w-1/2" style={{ borderRadius: 2, background: `${ink}0.22)`, fontFamily: theme.font }} />
        <div className="mt-[5px] h-[4px] w-4/5" style={{ borderRadius: 2, background: `${ink}0.12)` }} />
        <div className="mt-[3px] h-[4px] w-3/5" style={{ borderRadius: 2, background: `${ink}0.12)` }} />
      </div>
    </div>
  );
}
