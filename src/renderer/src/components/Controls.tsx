import { m } from "framer-motion";
import { SPRING } from "../motion";
import type { ReactNode } from "react";

export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-[10px] bg-hover p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`press h-7 rounded-[8px] px-3 text-[12.5px] ${o.value === value ? "bg-surface font-semibold shadow-[0_1px_2px_rgb(0_0_0/0.1)]" : "text-ink-2 hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-6 w-10 shrink-0 rounded-full disabled:opacity-50 ${checked ? "bg-accent" : "bg-line"}`}>
      <m.span initial={false} animate={{ x: checked ? 16 : 0 }} transition={SPRING} className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow" />
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-6 border-b border-line py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-[12px] text-ink-3">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Button({ children, onClick, primary, disabled, "aria-label": label }: { children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; "aria-label"?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`press h-9 rounded-[10px] px-4 text-[13px] font-semibold disabled:opacity-40 ${primary ? "bg-accent text-on-accent" : "bg-hover hover:bg-active"}`}
    >
      {children}
    </button>
  );
}
