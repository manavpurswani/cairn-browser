/** Cairn's mark: three stacked stones, the top one in the accent. */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <ellipse cx="20" cy="31" rx="14" ry="6" fill="var(--ink)" opacity="0.85" />
      <ellipse cx="20" cy="21.5" rx="10" ry="5" fill="var(--ink)" opacity="0.6" />
      <ellipse cx="20" cy="13" rx="6.5" ry="4" fill="var(--accent)" />
    </svg>
  );
}
