import { useState } from "react";
import { siteName, useApp } from "../use-cairn";

/** The site's icon, or its first letter on the space's tint when it has none (or it fails to load). */
export function Favicon({ src, url, size = 16 }: { src?: string; url: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const flip = useApp().darkIcons.includes(src ?? "");
  const letter = (siteName(url)[0] ?? "·").toUpperCase();
  if (!src || failed === src) {
    return (
      <span aria-hidden className="grid shrink-0 place-items-center rounded-[4px] bg-tint-ground font-semibold text-tint-ink" style={{ width: size, height: size, fontSize: size * 0.6 }}>
        {letter}
      </span>
    );
  }
  return <img alt="" src={src} width={size} height={size} draggable={false} className={`${flip ? "favicon-dark " : ""}shrink-0 rounded-[3px] object-contain`} onError={() => setFailed(src)} />;
}
