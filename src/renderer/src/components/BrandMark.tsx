import { useId } from "react";

/**
 * Cairn's mark: three stones stacked into a C. The heaviest sits at the base, the
 * capstone on top takes the accent. Gaps are cut with masks so the mark sits on any
 * background.
 */
const STONES = [
  { d: "M179.3 337.6 A122 122 0 0 0 357.8 340.7", w: 92, ...{ fill: "var(--ink)", opacity: 0.5 } },
  { d: "M191.6 162.5 A122 122 0 0 0 191.6 349.5", w: 80, ...{ fill: "var(--ink)", opacity: 0.9 } },
  { d: "M351.6 165.3 A122 122 0 0 0 182.2 171.3", w: 66, ...{ fill: "var(--accent)", opacity: 1 } },
];

export function BrandMark({ size = 40 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="91 97 330 330" aria-hidden>
      <defs>
        {STONES.map((_, k) => (
          <mask key={k} id={`${id}m${k}`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
            <rect width="512" height="512" fill="#fff" />
            {STONES.slice(k + 1).map((s, j) => (
              <path key={j} d={s.d} fill="none" stroke="#000" strokeWidth={s.w + 28} strokeLinecap="round" />
            ))}
          </mask>
        ))}
      </defs>
      {STONES.map((s, k) => (
        <path key={k} d={s.d} fill="none" stroke={s.fill} strokeOpacity={s.opacity} strokeWidth={s.w} strokeLinecap="round" mask={`url(#${id}m${k})`} />
      ))}
    </svg>
  );
}
